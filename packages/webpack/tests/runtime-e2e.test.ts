import { createServer, type Server } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join, normalize, relative } from 'node:path'
import { chromium, type Browser } from '@playwright/test'
import { describe, expect, it } from 'vitest'
import MiniCssExtractPlugin from 'mini-css-extract-plugin'
import webpack from 'webpack'
import MasterCSSWebpackPlugin from '../dist/index.js'

const require = createRequire(import.meta.url)

function createFixture(root: string) {
  const baseCSS = readFileSync(require.resolve('@master/css/base.css'), 'utf-8')
  writeFileSync(join(root, 'entry.js'), 'console.log("webpack runtime fixture")\n')
  writeFileSync(join(root, 'app.css'), "@import \"@master/css\";\n@import \"@master/css\";\n")
  return {
    html: '<!doctype html><html><head><link rel="stylesheet" href="./global.css"></head><body><main id="probe" class="box (display:block)">Probe</main></body></html>',
    css: [
      baseCSS,
      '',
      '@layer components {',
      '    .box { display: flex; }',
      '}',
      ''
    ].join('\n')
  }
}

class EmitFixtureAssetsPlugin {
  constructor(private html: string, private css: string) {}

  apply(compiler: webpack.Compiler) {
    compiler.hooks.thisCompilation.tap('EmitFixtureAssetsPlugin', (compilation) => {
      compilation.hooks.processAssets.tap({
        name: 'EmitFixtureAssetsPlugin',
        stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONS
      }, () => {
        compilation.emitAsset('index.html', new compiler.webpack.sources.RawSource(this.html))
        compilation.emitAsset('global.css', new compiler.webpack.sources.RawSource(this.css))
      })
    })
  }
}

function runWebpack(config: webpack.Configuration) {
  return new Promise<void>((resolve, reject) => {
    // Test published exports without inheriting the monorepo's source aliases.
    webpack({ ...config, resolve: { ...config.resolve, tsconfig: false } }, (error, stats) => {
      if (error) {
        reject(error)
        return
      }
      if (stats?.hasErrors()) {
        reject(new Error(stats.toString({ all: false, errors: true })))
        return
      }
      resolve()
    })
  })
}

function getContentType(pathname: string) {
  switch (extname(pathname)) {
    case '.css':
      return 'text/css; charset=utf-8'
    case '.html':
      return 'text/html; charset=utf-8'
    case '.js':
      return 'text/javascript; charset=utf-8'
    case '.json':
      return 'application/json; charset=utf-8'
    default:
      return 'application/octet-stream'
  }
}

function serveDirectory(root: string) {
  const server = createServer(async (request, response) => {
    const requestURL = new URL(request.url || '/', 'http://127.0.0.1')
    const pathname = requestURL.pathname === '/' ? '/index.html' : requestURL.pathname
    const filePath = normalize(join(root, pathname))
    if (relative(root, filePath).startsWith('..')) {
      response.statusCode = 403
      response.end()
      return
    }
    try {
      response.setHeader('Content-Type', getContentType(filePath))
      response.end(await readFile(filePath))
    } catch {
      response.statusCode = 404
      response.end()
    }
  })

  return new Promise<{ server: Server, url: string }>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        reject(new Error('Unable to start test server.'))
        return
      }
      resolve({
        server,
        url: `http://127.0.0.1:${address.port}`
      })
    })
  })
}

describe('Webpack runtime mode', () => {
  it('injects runtime assets and preserves utility layer precedence over global CSS', async () => {
    const root = mkdtempSync(join(tmpdir(), 'master-css-webpack-runtime-'))
    const dist = join(root, 'dist')
    const fixture = createFixture(root)
    let browser: Browser | undefined
    let server: Server | undefined

    try {
      await runWebpack({
        mode: 'production',
        context: root,
        entry: './entry.js',
        output: {
          path: dist,
          filename: '[name].js',
          chunkFilename: '[name].js',
          publicPath: './'
        },
        plugins: [
          new MasterCSSWebpackPlugin({ mode: 'runtime' }, root),
          new EmitFixtureAssetsPlugin(fixture.html, fixture.css)
        ]
      })

      const served = await serveDirectory(dist)
      server = served.server
      browser = await chromium.launch()
      const page = await browser.newPage()
      const requests: string[] = []
      page.on('request', request => requests.push(new URL(request.url()).pathname))
      await page.goto(served.url)
      await page.waitForSelector('#probe')
      await page.waitForFunction(() => getComputedStyle(document.getElementById('probe')!).display === 'block')
      expect(await page.locator('script[defer][src="./master-css-runtime.js"]').count()).toBe(1)
      expect(await page.locator('link[rel="preload"][as="script"][href="./master-css-runtime.js"]').count()).toBe(1)

      const programPreload = page.locator('link[rel="preload"][as="fetch"][href^="./master-css-program."]')
      expect(await programPreload.count()).toBe(1)
      expect(await programPreload.getAttribute('crossorigin')).toBe('')
      // The runtime's fetch reuses the preloaded response, and no manifest ships to the browser.
      const programPath = new URL(await programPreload.getAttribute('href') ?? '', served.url).pathname
      expect(requests.filter(pathname => pathname.includes('master-css-program'))).toEqual([programPath])
      expect(requests.filter(pathname => pathname.includes('master-css-manifest'))).toEqual([])

      const state = await page.evaluate(() => {
        const globalCSS = document.head.querySelector('link[rel="stylesheet"]')
        const runtimeStyle = document.getElementById('master-css')
        const runtimeScript = document.body.querySelector('script[src$="master-css-runtime.js"]')
        const headChildren = Array.from(document.head.children)
        return {
          display: getComputedStyle(document.getElementById('probe')!).display,
          hasRuntimePreload: Boolean(document.head.querySelector('link[rel="preload"][as="script"][href$="master-css-runtime.js"]')),
          hasManifestPreload: Boolean(document.head.querySelector('link[href*="master-css-manifest."]')),
          runtimeStyleAfterGlobalCSS: Boolean(globalCSS && runtimeStyle && headChildren.indexOf(globalCSS) < headChildren.indexOf(runtimeStyle)),
          runtimeScriptIsLastBodyElement: document.body.lastElementChild === runtimeScript
        }
      })

      expect(state).toEqual({
        display: 'block',
        hasRuntimePreload: true,
        hasManifestPreload: false,
        runtimeStyleAfterGlobalCSS: true,
        runtimeScriptIsLastBodyElement: true
      })
    } finally {
      await browser?.close()
      await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve())
      rmSync(root, { recursive: true, force: true })
    }
  }, 180000)
})

describe('Webpack progressive mode', () => {
  it('loads the runtime program only once a class lacks pre-rendered CSS', async () => {
    const root = mkdtempSync(join(tmpdir(), 'master-css-webpack-progressive-'))
    const dist = join(root, 'dist')
    let browser: Browser | undefined
    let server: Server | undefined
    try {
      writeFileSync(join(root, 'entry.js'), 'console.log("webpack progressive fixture")\n')
      writeFileSync(join(root, 'app.css'), '@import "@master/css";\n@utility probe-grid { display: grid; }\n')
      const hydrationManifest = { version: 5, languageVersion: 18, classNames: ['(display:block)'], resourceOrder: { variables: [], keyframes: [] } }
      const html = [
        '<!doctype html><html><head>',
        '<style id="master-css">@layer utilities{.\\(display\\:block\\){display:block}}</style>',
        `<script id="master-css-hydration-manifest" type="application/json">${JSON.stringify(hydrationManifest)}</script>`,
        '</head><body><main id="probe" class="(display:block)">Probe</main></body></html>'
      ].join('')
      await runWebpack({
        mode: 'production',
        context: root,
        entry: './entry.js',
        output: { path: dist, filename: '[name].js', chunkFilename: '[name].[contenthash:8].js', publicPath: './' },
        plugins: [
          new MasterCSSWebpackPlugin({ mode: 'progressive' }, root),
          new EmitFixtureAssetsPlugin(html, '')
        ]
      })

      const served = await serveDirectory(dist)
      server = served.server
      browser = await chromium.launch()
      const page = await browser.newPage()
      const requests: string[] = []
      const errors: string[] = []
      page.on('request', request => requests.push(new URL(request.url()).pathname))
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(served.url)
      await page.waitForFunction(() => (globalThis as any).masterCSSRuntime?.snapshot().observing)
      expect(await page.evaluate(() => (globalThis as any).masterCSSRuntime.snapshot().engine)).toBe('deferred')
      expect(await page.locator('link[href*="master-css-program"]').count()).toBe(0)
      // Every class is pre-rendered, so neither the program nor the engine Wasm loads.
      expect(requests.filter(pathname => /\.wasm$|master-css-program/.test(pathname))).toEqual([])

      await page.locator('#probe').evaluate(element => element.setAttribute('class', 'probe-grid'))
      await expect.poll(() => page.locator('#probe').evaluate(element => getComputedStyle(element).display), { timeout: 10000 }).toBe('grid')
      expect(await page.evaluate(() => (globalThis as any).masterCSSRuntime.snapshot().engine)).toBe('ready')
      expect(requests.filter(pathname => /^\/master-css-program\.[a-f0-9]{8}\.bin$/.test(pathname))).toHaveLength(1)
      expect(errors).toEqual([])
    } finally {
      await browser?.close()
      await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve())
      rmSync(root, { recursive: true, force: true })
    }
  }, 180000)
})

it('inserts on-demand keyframes into the runtime stylesheet on first use', async () => {
  const root = mkdtempSync(join(tmpdir(), 'master-webpack-on-demand-'))
  const dist = join(root, 'dist')
  let browser: Browser | undefined
  let server: Server | undefined
  try {
    writeFileSync(join(root, 'entry.js'), 'import "./app.css"')
    writeFileSync(join(root, 'app.css'), '@import "@master/css";@prune native;@theme{--animate-probe:probe 1ms both}@layer motion{@keyframes probe{to{opacity:.3}}}')
    const plugin = new MasterCSSWebpackPlugin({ mode: 'runtime' }, root)
    await runWebpack({
      mode: 'production', context: root, entry: './entry.js', experiments: { css: true },
      output: { path: dist, filename: 'main.js', cssFilename: 'main.css', publicPath: '/' },
      plugins: [plugin, new EmitFixtureAssetsPlugin('<html><head><link rel="stylesheet" href="/main.css"></head><body><div id="probe"></div></body></html>', '')]
    })
    expect(existsSync(join(dist, 'main.css.master-css.json'))).toBe(false)
    expect(readFileSync(join(dist, 'main.css'), 'utf8')).not.toMatch(/master-css-(keyframe|slot)|@keyframes probe/)
    const served = await serveDirectory(dist)
    server = served.server
    browser = await chromium.launch()
    const page = await browser.newPage()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(served.url)
    await page.waitForFunction(() => Boolean((globalThis as any).masterCSSRuntime))
    const runtimeCSS = () => page.locator('#master-css').evaluate(element => [...(element as HTMLStyleElement).sheet!.cssRules].map(rule => rule.cssText).join(''))
    await page.locator('#probe').evaluate(element => element.setAttribute('class', 'animate-probe'))
    await expect.poll(() => page.locator('#probe').evaluate(element => getComputedStyle(element).opacity), { timeout: 10000 }).toBe('0.3')
    expect(await runtimeCSS()).toMatch(/@layer motion \{\s*@keyframes probe/)
    await page.locator('#probe').evaluate(element => element.removeAttribute('class'))
    await expect.poll(() => page.locator('#probe').evaluate(element => getComputedStyle(element).opacity)).toBe('1')
    await expect.poll(runtimeCSS).not.toContain('@keyframes')
    expect(errors).toEqual([])
  } finally {
    await browser?.close()
    await new Promise<void>(resolve => server?.close(() => resolve()) ?? resolve())
    rmSync(root, { recursive: true, force: true })
  }
}, 180000)

describe('Webpack static mode with backfill', () => {
  it('generates classes the stylesheet lacks and loads the runtime program only then', async () => {
    const root = mkdtempSync(join(tmpdir(), 'master-css-webpack-backfill-'))
    const dist = join(root, 'dist')
    let browser: Browser | undefined
    let server: Server | undefined
    try {
      writeFileSync(join(root, 'app.css'), '@import "@master/css";\n@theme { --color-probe: #123456; }\n')
      // Nothing but a script puts the second class name together.
      writeFileSync(join(root, 'entry.js'), [
        'import "./app.css"',
        'const element = document.getElementById("probe")',
        'element.classList.add("(top:3px)")',
        'globalThis.paint = name => element.classList.add(["bg", name].join("-"))',
        ''
      ].join('\n'))
      await runWebpack({
        mode: 'production',
        context: root,
        entry: './entry.js',
        output: { path: dist, filename: '[name].js', chunkFilename: '[name].[contenthash:8].js', publicPath: './' },
        module: { rules: [{ test: /\.css$/, use: [MiniCssExtractPlugin.loader, { loader: require.resolve('css-loader'), options: { url: false } }] }] },
        plugins: [
          new MiniCssExtractPlugin({ filename: 'app.css' }),
          new MasterCSSWebpackPlugin({ backfill: true }, root),
          new EmitFixtureAssetsPlugin('<!doctype html><html><head><link rel="stylesheet" href="./app.css"></head><body><main id="probe" class="swiper-slide">Probe</main><script src="./main.js"></script></body></html>', '')
        ]
      })
      const css = readFileSync(join(dist, 'app.css'), 'utf8')
      expect(css).toContain('top:3px')
      // The names of utilities that the runtime entry holds are no usage.
      expect(css).not.toMatch(/\.(?:flex|hidden|truncate)\b/)

      const served = await serveDirectory(dist)
      server = served.server
      browser = await chromium.launch()
      const page = await browser.newPage()
      const requests: string[] = []
      const errors: string[] = []
      page.on('request', request => requests.push(new URL(request.url()).pathname))
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(served.url, { waitUntil: 'networkidle' })
      expect(await page.locator('script[src="./master-css-runtime.js"]').count()).toBe(1)
      expect(await page.locator('#probe').evaluate(element => getComputedStyle(element).top)).toBe('3px')
      expect(requests.filter(pathname => pathname.includes('master-css-program'))).toEqual([])
      await page.evaluate(() => (globalThis as any).paint('probe'))
      await page.waitForFunction(() => getComputedStyle(document.getElementById('probe')!).backgroundColor === 'rgb(18, 52, 86)')
      expect(requests.filter(pathname => pathname.includes('master-css-program'))).toHaveLength(1)
      expect(errors).toEqual([])
    } finally {
      await browser?.close()
      await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve())
      rmSync(root, { recursive: true, force: true })
    }
  }, 180000)
})
