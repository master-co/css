import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createComposedAdapter, renderNextBuildOutputs } from '../src/adapter'
import type { NextAdapter } from 'next'
import { defaultBuildManifest } from '@master/css-internal/project'
import { MasterCSSServerRenderer } from '@master/css-server'
import {
  MASTER_CSS_HYDRATION_MANIFEST_ATTR,
  MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID
} from '@master/css-schema/hydration-manifest'

type BuildCompleteContext = Parameters<NonNullable<NextAdapter['onBuildComplete']>>[0]

let fixtureDir: string | undefined

function createFixtureDir() {
  fixtureDir = mkdtempSync(join(tmpdir(), 'master-css-next-'))
  return fixtureDir
}

function createBuildContext(
  projectDir: string,
  htmlFile: string,
  options: { id?: string, output?: 'export', pathname?: string } = {}
): BuildCompleteContext {
  const distDir = join(projectDir, '.next')
  const id = options.id ?? 'index'
  const pathname = options.pathname ?? '/'
  return {
    projectDir,
    repoRoot: projectDir,
    distDir,
    nextVersion: '16.2.4',
    buildId: 'test-build',
    routing: {
      beforeMiddleware: [],
      beforeFiles: [],
      afterFiles: [],
      dynamicRoutes: [],
      onMatch: [],
      fallback: [],
      shouldNormalizeNextData: false,
      rsc: {}
    },
    config: options.output ? { output: options.output } : {},
    outputs: {
      pages: [],
      middleware: undefined,
      appPages: [],
      pagesApi: [],
      appRoutes: [],
      staticFiles: [
        {
          id,
          type: 'STATIC_FILE',
          filePath: htmlFile,
          pathname,
          immutableHash: undefined
        },
        {
          id: 'asset',
          type: 'STATIC_FILE',
          filePath: join(distDir, 'app.js'),
          pathname: '/app.js',
          immutableHash: undefined
        }
      ],
      prerenders: [
        {
          id: 'fallback',
          type: 'PRERENDER',
          parentOutputId: id,
          groupId: 0,
          pathname: '/',
          fallback: {
            filePath: htmlFile,
            postponedState: undefined
          },
          config: {}
        }
      ]
    }
  } as unknown as BuildCompleteContext
}

function countHydrationManifestScripts(html: string) {
  return html.match(new RegExp(`id="${MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID}"`, 'g'))?.length ?? 0
}

function readMasterStyle(html: string) {
  return html.match(/<style\b(?=[^>]*\bid=(["'])master-css\1)[^>]*>([\s\S]*?)<\/style>/)?.[2] ?? ''
}

function readHydrationManifestSource(html: string) {
  return html.match(new RegExp(`${MASTER_CSS_HYDRATION_MANIFEST_ATTR}="([^"]+)"`))?.[1]
}

function toPosixPath(path: string) {
  return path.replaceAll('\\', '/')
}

afterEach(() => {
  vi.restoreAllMocks()
  if (fixtureDir) {
    rmSync(fixtureDir, { recursive: true, force: true })
    fixtureDir = undefined
  }
})

describe('renderNextBuildOutputs', () => {
  it('disposes the build renderer after materializing its output', async () => {
    const projectDir = createFixtureDir()
    const htmlFile = join(projectDir, '.next/server/app/index.html')
    mkdirSync(join(projectDir, '.next/server/app'), { recursive: true })
    writeFileSync(htmlFile, '<!doctype html><html><head></head><body><h1 class="fg-red">Hello</h1></body></html>')
    const dispose = vi.spyOn(MasterCSSServerRenderer.prototype, 'dispose')

    await renderNextBuildOutputs(createBuildContext(projectDir, htmlFile))

    expect(dispose).toHaveBeenCalledOnce()
  })

  it('shares one build renderer without leaking rules between HTML outputs', async () => {
    const projectDir = createFixtureDir()
    const distDir = join(projectDir, '.next')
    const firstFile = join(distDir, 'server/app/first.html')
    const secondFile = join(distDir, 'server/app/second.html')
    mkdirSync(join(distDir, 'server/app'), { recursive: true })
    writeFileSync(firstFile, '<!doctype html><html><head></head><body><h1 class="fg-red">First</h1></body></html>')
    writeFileSync(secondFile, '<!doctype html><html><head></head><body><h1 class="fg-blue">Second</h1></body></html>')
    const context = createBuildContext(projectDir, firstFile)
    context.outputs.staticFiles.push({
      id: 'second',
      type: context.outputs.staticFiles[0].type,
      filePath: secondFile,
      pathname: '/second',
      immutableHash: undefined
    })
    const dispose = vi.spyOn(MasterCSSServerRenderer.prototype, 'dispose')
    const renderHTML = MasterCSSServerRenderer.prototype.renderHTML
    let renderedPages = 0
    vi.spyOn(MasterCSSServerRenderer.prototype, 'renderHTML').mockImplementation(function (this: MasterCSSServerRenderer, ...args) {
      if (renderedPages++) {
        const firstHTML = readFileSync(firstFile, 'utf-8')
        expect(readMasterStyle(firstHTML)).toContain('.fg-red')
        const asset = readHydrationManifestSource(firstHTML)
        expect(asset).toBeDefined()
        expect(existsSync(join(distDir, asset!.replace('/_next/', '')))).toBe(true)
      }
      return renderHTML.apply(this, args)
    })

    await renderNextBuildOutputs(context, { mode: 'progressive' })

    const firstHTML = readFileSync(firstFile, 'utf-8')
    const secondHTML = readFileSync(secondFile, 'utf-8')
    expect(readMasterStyle(firstHTML)).toContain('.fg-red')
    expect(readMasterStyle(firstHTML)).not.toContain('.fg-blue')
    expect(readMasterStyle(secondHTML)).toContain('.fg-blue')
    expect(readMasterStyle(secondHTML)).not.toContain('.fg-red')
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('disposes the build renderer when an output fails', async () => {
    const projectDir = createFixtureDir()
    const missingFile = join(projectDir, '.next/server/app/missing.html')
    const dispose = vi.spyOn(MasterCSSServerRenderer.prototype, 'dispose')

    await expect(renderNextBuildOutputs(
      createBuildContext(projectDir, missingFile)
    )).rejects.toThrow()

    expect(dispose).toHaveBeenCalledOnce()
  })

  it('renders Master CSS into static HTML outputs once', async () => {
    const projectDir = createFixtureDir()
    const distDir = join(projectDir, '.next')
    const htmlFile = join(distDir, 'server/app/index.html')
    mkdirSync(join(distDir, 'server/app'), { recursive: true })
    writeFileSync(htmlFile, '<!doctype html><html><head></head><body><h1 class="(font-size:40px) fg-red">Hello</h1></body></html>')

    const outputs = await renderNextBuildOutputs(
      createBuildContext(projectDir, htmlFile),
      { mode: 'progressive', buildReport: true }
    )
    const html = readFileSync(htmlFile, 'utf-8')

    expect(outputs).toHaveLength(1)
    expect(outputs[0].classes).toEqual(['(font-size:40px)', 'fg-red'])
    expect(outputs[0].rendered).toBe(true)
    expect(outputs[0].hydrationManifestBytes).toBeGreaterThan(0)
    const hydrationManifestFile = outputs[0].hydrationManifestFile
    if (!hydrationManifestFile) throw new Error('Expected a Next hydration manifest file.')
    expect(toPosixPath(hydrationManifestFile)).toMatch(/\.next\/static\/master-css\/hydration\/master-css-hydration\.[0-9a-f]{8}\.json$/)
    expect(html).toContain('<style id="master-css"')
    expect(readHydrationManifestSource(html)).toMatch(/^\/_next\/static\/master-css\/hydration\/master-css-hydration\.[0-9a-f]{8}\.json$/)
    expect(html).not.toContain(`id="${MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID}"`)
    expect(countHydrationManifestScripts(html)).toBe(0)
    expect(html).toContain('.\\(font-size\\:40px\\)')
    expect(html).toContain('.fg-red')
    expect(existsSync(join(distDir, 'master-css-build-report.json'))).toBe(true)
    expect(existsSync(hydrationManifestFile)).toBe(true)
    const hydrationManifest = JSON.parse(readFileSync(hydrationManifestFile, 'utf-8'))
    expect(hydrationManifest.version).toBe(5)
    expect(hydrationManifest.classNames).toEqual(expect.arrayContaining(['(font-size:40px)', 'fg-red']))
    // Rule metadata stays with the engine; the manifest only names rendered classes.
    expect(hydrationManifest.rules).toBeUndefined()
  })

  it('pre-renders CSS without publishing hydration resources', async () => {
    const projectDir = createFixtureDir()
    const htmlFile = join(projectDir, '.next/server/app/index.html')
    mkdirSync(dirname(htmlFile), { recursive: true })
    writeFileSync(htmlFile, '<html><head></head><body class="fg-red"></body></html>')
    const [output] = await renderNextBuildOutputs(createBuildContext(projectDir, htmlFile), { mode: 'prerender' })
    expect(output.cssBytes).toBeGreaterThan(0)
    expect(output.hydrationManifestBytes).toBe(0)
    expect(output.hydrationManifestFile).toBeUndefined()
    expect(readFileSync(htmlFile, 'utf8')).not.toContain(MASTER_CSS_HYDRATION_MANIFEST_ATTR)
    expect(existsSync(join(projectDir, '.next/static/master-css/hydration'))).toBe(false)
  })

  it.each(['prerender', 'progressive'] as const)('keeps class-derived CSS inside style#master-css in %s mode', async (mode) => {
    const projectDir = createFixtureDir()
    const htmlFile = join(projectDir, '.next/server/app/index.html')
    mkdirSync(dirname(htmlFile), { recursive: true })
    writeFileSync(htmlFile, '<html><head></head><body><div class="(content:&#x27;&lt;/style&gt;&lt;script&gt;alert(1)&lt;/script&gt;&#x27;)"></div></body></html>')
    const [output] = await renderNextBuildOutputs(createBuildContext(projectDir, htmlFile), { mode })
    const html = readFileSync(htmlFile, 'utf8')
    expect(output.cssBytes).toBeGreaterThan(0)
    // Only the style element itself may close the raw-text context.
    expect(html.match(/<\/style/gi)).toHaveLength(1)
    expect(readMasterStyle(html)).toContain(`content:'\\3c /style>\\3c script>alert(1)\\3c /script>'`)
  })

  it('does not duplicate globals already emitted by project CSS entries', async () => {
    const projectDir = createFixtureDir()
    const htmlFile = join(projectDir, '.next/server/app/index.html')
    const entryFile = join(projectDir, 'app/globals.css')
    mkdirSync(join(projectDir, '.next/server/app'), { recursive: true })
    mkdirSync(join(projectDir, 'app'), { recursive: true })
    writeFileSync(entryFile, `@import url("@master/css");
@theme { --color-primary: #123456; }

.host { color: var(--color-primary); }`)
    writeFileSync(htmlFile, '<!doctype html><html><head></head><body><h1 class="fg-primary">Hello</h1></body></html>')

    await renderNextBuildOutputs(createBuildContext(projectDir, htmlFile))

    const style = readMasterStyle(readFileSync(htmlFile, 'utf-8'))
    expect(style).toContain('.fg-primary{color:var(--color-primary)}')
    expect(style).not.toContain('--color-primary:')
  })

  // Next resolves `assetPrefix` to the base path unless it is set, and links assets under it alone.
  it.each([
    { config: {}, prefix: '', outputPrefix: '' },
    { config: { basePath: '/docs', assetPrefix: '/docs' }, prefix: '/docs', outputPrefix: '/docs' },
    { config: { basePath: '', assetPrefix: 'https://cdn.example.com/' }, prefix: 'https://cdn.example.com', outputPrefix: '' },
    { config: { basePath: '/docs', assetPrefix: 'https://cdn.example.com' }, prefix: 'https://cdn.example.com', outputPrefix: '/docs' },
    { config: { basePath: '/docs', assetPrefix: '/docs', deploymentId: 'abc' }, prefix: '/docs', outputPrefix: '/docs', query: '?dpl=abc' }
  ])('addresses assets the way Next links them with $config', async ({ config, prefix, outputPrefix, query = '' }) => {
    const projectDir = createFixtureDir()
    const htmlFile = join(projectDir, '.next/server/app/index.html')
    const cssFile = join(projectDir, '.next/static/chunks/app.css')
    for (const file of [htmlFile, cssFile]) mkdirSync(dirname(file), { recursive: true })
    writeFileSync(cssFile, '@layer theme.tokens{:root,:host{--color-red-60:red}}')
    writeFileSync(htmlFile, `<!doctype html><html><head><link rel="stylesheet" href="${prefix}/_next/static/chunks/app.css${query}"></head><body><h1 class="fg-red-60">Hello</h1></body></html>`)
    const context = createBuildContext(projectDir, htmlFile)
    Object.assign(context.config, config)
    context.outputs.staticFiles.push({ ...context.outputs.staticFiles[1], id: 'css', filePath: cssFile, pathname: `${outputPrefix}/_next/static/chunks/app.css` })

    const [output] = await renderNextBuildOutputs(context, { mode: 'progressive' })

    const html = readFileSync(htmlFile, 'utf-8')
    expect(readHydrationManifestSource(html)).toBe(`${prefix}/_next/static/master-css/hydration/${basename(output.hydrationManifestFile!)}`)
    expect(readMasterStyle(html)).toContain('.fg-red-60{')
    expect(readMasterStyle(html)).not.toContain('--color-red-60:')
  })

  it('writes static export hydration manifests into the default export root', async () => {
    const projectDir = createFixtureDir()
    const exportDir = join(projectDir, 'out')
    const htmlFile = join(exportDir, 'guides/getting-started.html')
    mkdirSync(join(exportDir, 'guides'), { recursive: true })
    writeFileSync(htmlFile, '<!doctype html><html><head></head><body><h1 class="fg-red">Hello</h1></body></html>')

    const outputs = await renderNextBuildOutputs(
      createBuildContext(projectDir, htmlFile, {
        id: '/guides/getting-started.html',
        output: 'export',
        pathname: '/guides/getting-started'
      }), { mode: 'progressive' }
    )
    const html = readFileSync(htmlFile, 'utf-8')
    const hydrationManifestFile = outputs[0].hydrationManifestFile
    if (!hydrationManifestFile) throw new Error('Expected a static export hydration manifest file.')

    expect(toPosixPath(hydrationManifestFile)).toMatch(/\/out\/_next\/static\/master-css\/hydration\/master-css-hydration\.[0-9a-f]{8}\.json$/)
    expect(existsSync(hydrationManifestFile)).toBe(true)
    expect(existsSync(join(projectDir, '.next/static/master-css/hydration'))).toBe(false)
    expect(readHydrationManifestSource(html)).toBe(`/_next/static/master-css/hydration/${basename(hydrationManifestFile)}`)
  })

  it('derives a custom static export root from nested output metadata', async () => {
    const projectDir = createFixtureDir()
    const exportDir = join(projectDir, 'custom-export')
    const htmlFile = join(exportDir, 'nested/index.html')
    mkdirSync(join(exportDir, 'nested'), { recursive: true })
    writeFileSync(htmlFile, '<!doctype html><html><head></head><body><h1 class="fg-red">Hello</h1></body></html>')

    const outputs = await renderNextBuildOutputs(
      createBuildContext(projectDir, htmlFile, {
        id: '/nested/index.html',
        output: 'export',
        pathname: '/nested/'
      }), { mode: 'progressive' }
    )
    const hydrationManifestFile = outputs[0].hydrationManifestFile
    if (!hydrationManifestFile) throw new Error('Expected a custom export hydration manifest file.')

    expect(toPosixPath(hydrationManifestFile)).toContain('/custom-export/_next/static/master-css/hydration/')
    expect(existsSync(hydrationManifestFile)).toBe(true)
  })

  it('fails when static export output metadata cannot identify the export root', async () => {
    const projectDir = createFixtureDir()
    const htmlFile = join(projectDir, 'out/index.html')
    mkdirSync(join(projectDir, 'out'), { recursive: true })
    writeFileSync(htmlFile, '<!doctype html><html><head></head><body><h1 class="fg-red">Hello</h1></body></html>')

    await expect(renderNextBuildOutputs(
      createBuildContext(projectDir, htmlFile, {
        id: '/nested/index.html',
        output: 'export'
      }), { mode: 'progressive' }
    )).rejects.toThrow('Cannot resolve the static export root')
  })

  it('does not write empty Master CSS for non-Master classes', async () => {
    const projectDir = createFixtureDir()
    const distDir = join(projectDir, '.next')
    const htmlFile = join(distDir, 'server/pages/404.html')
    const sourceHTML = '<!doctype html><html><head></head><body><h1 class="next-error-h1">404</h1></body></html>'
    mkdirSync(join(distDir, 'server/pages'), { recursive: true })
    writeFileSync(htmlFile, sourceHTML)

    const outputs = await renderNextBuildOutputs(createBuildContext(projectDir, htmlFile))
    const html = readFileSync(htmlFile, 'utf-8')

    expect(outputs[0].classes).toEqual(['next-error-h1'])
    expect(outputs[0].cssBytes).toBe(0)
    expect(outputs[0].hydrationManifestBytes).toBe(0)
    expect(outputs[0].hydrationManifestFile).toBeUndefined()
    expect(outputs[0].rendered).toBe(false)
    expect(html).not.toContain(MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID)
    expect(html).toBe(sourceHTML)
  })

  it('does not inline native-only managed CSS entry output', async () => {
    const projectDir = createFixtureDir()
    const distDir = join(projectDir, '.next')
    const htmlFile = join(distDir, 'server/app/index.html')
    const sourceHTML = '<!doctype html><html><head></head><body><button class="btn native-used root-native">Button</button></body></html>'
    mkdirSync(join(distDir, 'server/app'), { recursive: true })
    mkdirSync(join(projectDir, 'src'), { recursive: true })
    writeFileSync(join(projectDir, 'src/styles.scss'), [
      '$accent: #123;',
      '',
      '.native-used {',
      '    color: $accent;',
      '}',
      '',
      '.native-unused {',
      '    color: #456;',
      '}',
      '',
      '@layer components {',
      '    .btn {',
      '        display: inline-flex;',
      '    }',
      '}'
    ].join('\n'))
    writeFileSync(join(projectDir, 'app.css'), "@import url(\"@master/css\");\n\n.root-native {\n    color: #789;\n}\n\n.root-unused {\n    color: #abc;\n}\n\n@layer components {\n    .btn {\n        display: grid;\n    }\n}")
    writeFileSync(htmlFile, sourceHTML)

    const outputs = await renderNextBuildOutputs(createBuildContext(projectDir, htmlFile))
    const html = readFileSync(htmlFile, 'utf-8')

    expect(outputs[0].rendered).toBe(false)
    expect(outputs[0].cssBytes).toBe(0)
    expect(html).toBe(sourceHTML)
    expect(html).not.toContain('<style id="master-css">')
    expect(html).not.toContain('data-master-css')
    expect(html).not.toContain(MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID)
  })

  it('keeps only generated CSS in style#master-css when native CSS is also present', async () => {
    const projectDir = createFixtureDir()
    const distDir = join(projectDir, '.next')
    const htmlFile = join(distDir, 'server/app/index.html')
    mkdirSync(join(distDir, 'server/app'), { recursive: true })
    writeFileSync(join(projectDir, 'app.css'), "@import url(\"@master/css\");\n\n.root-native {\n    color: #789;\n}")
    writeFileSync(htmlFile, '<!doctype html><html><head></head><body><h1 class="root-native fg-red">Hello</h1></body></html>')

    const outputs = await renderNextBuildOutputs(createBuildContext(projectDir, htmlFile), { mode: 'progressive' })
    const html = readFileSync(htmlFile, 'utf-8')
    const masterStyle = readMasterStyle(html)

    expect(outputs[0].rendered).toBe(true)
    expect(masterStyle).toContain('.fg-red')
    expect(masterStyle).not.toContain('.root-native')
    expect(html).toContain(`${MASTER_CSS_HYDRATION_MANIFEST_ATTR}="/_next/static/master-css/hydration/`)
    expect(html).not.toContain(`id="${MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID}"`)
    expect(html).not.toContain('"className":"root-native"')
  })
})

describe('createComposedAdapter', () => {
  it('runs the Master CSS adapter before the external adapter by default', async () => {
    const calls: string[] = []
    const adapter = createComposedAdapter(
      {
        name: 'master',
        async onBuildComplete() {
          calls.push('master')
        }
      },
      async () => ({
        default: {
          name: 'external',
          async onBuildComplete() {
            calls.push('external')
          }
        }
      })
    )

    await adapter.onBuildComplete?.({} as BuildCompleteContext)

    expect(calls).toEqual(['master', 'external'])
  })

  it('can run the external adapter before the Master CSS adapter', async () => {
    const calls: string[] = []
    const adapter = createComposedAdapter(
      {
        name: 'master',
        async onBuildComplete() {
          calls.push('master')
        }
      },
      {
        name: 'external',
        async onBuildComplete() {
          calls.push('external')
        }
      },
      { order: 'external-first' }
    )

    await adapter.onBuildComplete?.({} as BuildCompleteContext)

    expect(calls).toEqual(['external', 'master'])
  })
})

it('passes the Next config through the modifyConfig hook of both adapters in order', async () => {
  const context = { phase: 'phase-production-build', nextVersion: '16.4.3', projectDir: '/project' } as Parameters<NonNullable<NextAdapter['modifyConfig']>>[1]
  const append = (name: string): NextAdapter => ({
    name,
    modifyConfig(config, received) {
      expect(received).toBe(context)
      return { ...config, distDir: config.distDir + name }
    }
  })
  const modify = (adapter: NextAdapter) => adapter.modifyConfig?.({ distDir: '' } as Parameters<NonNullable<NextAdapter['modifyConfig']>>[0], context)
  expect(await modify(createComposedAdapter({ name: 'master' }, append('external')))).toEqual({ distDir: 'external' })
  expect(await modify(createComposedAdapter(append('m'), async () => ({ default: append('e') })))).toEqual({ distDir: 'me' })
  expect(await modify(createComposedAdapter(append('m'), append('e'), { order: 'external-first' }))).toEqual({ distDir: 'em' })
})

it('pre-renders on-demand keyframes into the page CSS and leaves linked assets untouched', async () => {
  const { compileRenderedStylesheet } = await import('@master/css-compiler/stylesheet')
  const projectDir = createFixtureDir()
  const entry = join(projectDir, 'app.css')
  const source = '@import "@master/css";@prune native;@theme{--animate-probe:probe 1ms both}@layer motion{@keyframes probe{to{opacity:.3}}}'
  writeFileSync(entry, source)
  const compiled = await compileRenderedStylesheet(entry, source, { classes: [], projectDir, baseManifest: defaultBuildManifest })
  const htmlFile = join(projectDir, '.next/server/app/index.html')
  mkdirSync(dirname(htmlFile), { recursive: true })
  const cssFile = join(projectDir, '.next/static/app.css')
  mkdirSync(dirname(cssFile), { recursive: true })
  writeFileSync(cssFile, compiled.nativeCSS)
  const input = '<html><head><link rel="stylesheet" href="/_next/static/app.css"></head><body class="animate-probe"></body></html>'
  writeFileSync(htmlFile, input)
  const context = createBuildContext(projectDir, htmlFile)
  context.outputs.staticFiles.push({ id: 'css', type: 'STATIC_FILE' as BuildCompleteContext['outputs']['staticFiles'][number]['type'], pathname: '/_next/static/app.css', filePath: cssFile, immutableHash: undefined })
  const staticFiles = context.outputs.staticFiles.length
  await renderNextBuildOutputs(context, { mode: 'progressive' })
  const html = readFileSync(htmlFile, 'utf8')
  expect(readMasterStyle(html)).toContain('@layer motion{@keyframes probe{to{opacity:.3}}}')
  expect(html).toContain('<link rel="stylesheet" href="/_next/static/app.css">')
  expect(readFileSync(cssFile, 'utf8')).toBe(compiled.nativeCSS)
  expect(existsSync(cssFile + '.master-css.json')).toBe(false)
  expect(context.outputs.staticFiles).toHaveLength(staticFiles)
})
