import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformWithOxc } from 'vite'
import { configuredExampleCSS, configuredMarkupClasses } from '@master/internal-site/css/configured-example.ts'
import { illustrations as backfill } from '../content/blog/master-css-v2-4/illustrations'
import snapshot from '../../benchmarks/release-2-4/snapshot.json' with { type: 'json' }
import { illustrations as classNames } from '../content/blog/master-css-v2-3/illustrations'
import { illustrations as computedNames } from '../content/blog/master-css-v2-2/illustrations'
import backfillDrawing from '../assets/images/blog/source/v2-4-backfill.ts'
import { sceneHeight, sceneWidth, type Theme } from '@master/internal-site/demo/illustration-materials.ts'

const repository = new URL('../../', import.meta.url)
const article = (slug: string) => readFileSync(new URL(`../content/blog/${slug}/content.mdx`, import.meta.url), 'utf8')
const fences = (source: string) => [...source.matchAll(/^```(\w+)([^\n]*)\n([\s\S]*?)^```$/gm)]
  .map(([, language, meta, text]) => ({ language, name: meta.trim().replace(/^name=/, ''), text }))

function namedFence(source: string, name: string) {
  const fence = fences(source).find(fence => fence.name === name)
  assert.ok(fence, `Missing article example: ${name}`)
  return fence.text
}

/** A project of its own with the workspace packages, outside the repository's configuration. */
function project(files: Record<string, string>) {
  // The CLI prints real paths, and macOS links its temporary directory.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'master-blog-')))
  const write = (name: string, text: string) => {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  for (const [name, text] of Object.entries(files)) write(name, text)
  mkdirSync(join(root, 'node_modules/@master'), { recursive: true })
  for (const name of ['@master/css', '@master/css-vite', '@master/css-runtime', 'vite']) {
    symlinkSync(fileURLToPath(new URL(`node_modules/${name}`, repository)), join(root, 'node_modules', name), 'dir')
  }
  return { root, write, remove: () => rmSync(root, { recursive: true, force: true }) }
}

test('the Next.js badge renders both displayed variants with valid foreground and background CSS', async () => {
  const source = article('nextjs-progressive-rendering')
  const { code } = await transformWithOxc(namedFence(source, 'Badge.tsx'), 'Badge.tsx', { jsx: { runtime: 'classic' } })
  const Badge = new Function('React', `${code.replace('export function', 'return function')}`)({ createElement })
  for (const tone of ['blue', 'neutral']) {
    const html = renderToStaticMarkup(createElement(Badge, { tone }))
    assert.equal(html, namedFence(source, `${tone}.html`).trim())
    const css = configuredExampleCSS('', configuredMarkupClasses(html))
    assert.ok(css.includes(`color:var(--color-text-${tone})`), css)
    assert.match(css, /background-color:color-mix\(in [^,]+,var\(--color-(blue|neutral)\) 10%,transparent\)/)
  }
})

test('the Vite app gets static rules from its source and prerender rules from emitted HTML', () => {
  const source = article('vite-css-generation')
  const { root, write, remove } = project({
    'package.json': JSON.stringify({ type: 'module', devDependencies: { vite: '*' } }),
    'src/main.js': namedFence(source, 'src/main.js'),
    // The article assumes the linked integration guide's loaded preset entry.
    'src/style.css': "@import '@master/css';"
  })
  try {
    const emptyHTML = namedFence(source, 'index.html')
    for (const [mode, populated] of [['static', false], ['prerender', false], ['prerender', true]] as const) {
      write('index.html', populated
        ? emptyHTML.replace('<div id="app"></div>', '<div id="app"><button class="bg-blue">Select</button></div>')
        : emptyHTML)
      write('vite.config.js', `import masterCSS from '@master/css-vite'; export default { plugins: [masterCSS({ mode: '${mode}' })] }`)
      const built = spawnSync(process.execPath, [fileURLToPath(new URL('node_modules/vite/bin/vite.js', repository)), 'build'], { cwd: root, encoding: 'utf8', timeout: 60000 })
      assert.equal(built.status, 0, built.stderr || built.stdout)
      const html = readFileSync(join(root, 'dist/index.html'), 'utf8')
      if (populated) assert.match(html, /<style[^>]*id="master-css"/)
      else assert.match(html, /<div id="app"><\/div>/)
      const visited = new Set<string>()
      const readCSS = (file: string): string => {
        if (visited.has(file)) return ''
        visited.add(file)
        const text = readFileSync(file, 'utf8')
        return text + [...text.matchAll(/@import\s+["']([^"']+)["']/g)].map(match => readCSS(resolve(dirname(file), match[1]))).join('\n')
      }
      const css = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(match => readCSS(join(root, 'dist', match[1]))).join('\n')
        + [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n')
      for (const tone of ['blue', 'neutral']) {
        assert.equal(css.includes(`.bg-${tone}{`), mode === 'static' || (populated && tone === 'blue'), `${mode}: ${tone} coverage`)
      }
      assert.ok(!readdirSync(join(root, 'dist/assets')).some(name => /\.wasm$|master-css-program|master-css-manifest/.test(name)))
    }
  } finally { remove() }
})

test('every edition of the 2.4 article states the numbers its snapshot recorded', () => {
  const { payload, stream, rules, webkit } = snapshot
  const size = (bytes: number) => `${(bytes / 1000).toFixed(1)} KB`
  const time = (value: number) => `${value.toLocaleString('en-US')} ms`
  const { whole, stream: streamed } = stream.chromium
  const delays = ['section-0', 'section-1', 'section-2'].map((part, index) => streamed[part as 'section-0'].median - [300, 700, 1200][index])
  assert.ok(Math.max(...delays) <= streamed.header.median)
  // Both WebKit paints round to the one number the article gives.
  assert.deepEqual([...new Set([stream.webkit.whole, stream.webkit.stream].map(paint => Math.round(paint.first.median / 10) * 10))], [1210])
  // WebKit takes the same time for both forms: their medians differ by less than a twentieth.
  assert.ok(Math.abs(webkit.topLevel.median - webkit.nested.median) < webkit.nested.median / 20)
  const facts = [
    size(payload.backfill), size(payload.backfillAfterMissingClass), size(payload.runtime), size(payload.standalone),
    time(whole.header.median), time(streamed.header.median), '1,210 ms',
    `${rules.nested.at(-1)!.median.toFixed(1)} ms`, `${rules.topLevel.at(-1)!.median.toFixed(1)} ms`, rules.sizes.at(-1)!.toLocaleString('en-US')
  ]
  for (const edition of ['', '.tw', '.ja', '.ko', '.cn']) {
    const text = readFileSync(new URL(`../content/blog/master-css-v2-4/content${edition}.mdx`, import.meta.url), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '')
    for (const fact of facts) assert.ok(text.includes(fact), `content${edition}.mdx: ${fact}`)
  }
})

/** The words of a drawing, and apart from them the CSS it writes out. */
const drawnText = (html: string) => {
  const decode = (value: string) => value.replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[name]!)
  const rule = /<span class="code" data-rule[^>]*>(.*?)<\/span><\/span>/gs
  return {
    labels: [...html.replace(rule, '').matchAll(/<span [^>]*data-label[^>]*>(.*?)<\/span>/gs)].map(match => decode(match[1])),
    css: [...html.matchAll(rule)].map(match => decode(match[1])).join('')
  }
}

test('the 2.4 page delivers the notice\'s other classes and an observer for the one the build never saw', () => {
  const source = article('master-css-v2-4')
  const notice = fences(source).find(fence => fence.language === 'html')!.text
  const [classNames] = notice.match(/(?<=class=")[^"]+/)!
  const known = classNames.split(' ').filter(name => name !== backfill.backfill.labels.missing)
  assert.equal(known.join(' '), backfill.backfill.labels.known)
  const { root, remove } = project({
    'package.json': JSON.stringify({ type: 'module', devDependencies: { vite: '*' } }),
    'index.html': `<body class="${known.join(' ')}"><script type="module" src="/main.js"></script>`,
    'main.js': "import './style.css'",
    'style.css': "@import '@master/css';",
    'vite.config.js': `import masterCSS from '@master/css-vite'; export default { plugins: [${namedFence(source, 'vite.config.ts').trim()}] }`
  })
  try {
    const built = spawnSync(process.execPath, [fileURLToPath(new URL('node_modules/vite/bin/vite.js', repository)), 'build'], { cwd: root, encoding: 'utf8', timeout: 60000 })
    assert.equal(built.status, 0, built.stderr || built.stdout)
    const files = readdirSync(join(root, 'dist/assets'))
    const css = files.filter(name => name.endsWith('.css')).map(name => readFileSync(join(root, 'dist/assets', name), 'utf8')).join('')
    for (const name of known) assert.ok(css.includes(`.${name}{`), name)
    // The figure writes out one rule of each class, the missing one last.
    const compact = (value: string) => value.replace(/\s+/g, '').replaceAll(';}', '}')
    const compiled = compact(configuredExampleCSS('', configuredMarkupClasses(notice)))
    const drawn = compact(drawnText(backfillDrawing.render('light').html).css).match(/[^}]+\}/g)!
    assert.equal(drawn.length, known.length + 1)
    for (const rule of drawn) assert.ok(compiled.includes(rule), rule)
    assert.ok(!compact(css).includes(drawn.at(-1)!))
    assert.ok(files.filter(name => name.endsWith('.js')).length > 1, 'The engine and the program are separate files.')
  } finally { remove() }
  for (const [, file] of source.matchAll(/css-(?:preset|runtime)@2\.4\.0\/([^"]+)/g)) {
    assert.ok(['preset', 'runtime'].some(name => existsSync(new URL(`packages/${name}/${file}`, repository))), file)
  }
})

test('the 2.3 lint report is what the command prints', () => {
  const source = article('master-css-v2-3')
  const { root, remove } = project({ 'index.html': namedFence(source, 'index.html'), 'master.css': "@import '@master/css';" })
  try {
    const lint = spawnSync(process.execPath, [fileURLToPath(new URL('packages/cli/dist/bin/index.js', repository)), 'lint', 'index.html', '--format', 'stylish'], { cwd: root, encoding: 'utf8', timeout: 60000 })
    assert.equal(lint.status, 1)
    const report = fences(source).find(fence => fence.language === 'txt')!.text.trim()
    const printed = (lint.stdout + lint.stderr).replaceAll(join(root, '/'), '').split('\n').filter(line => line && !line.startsWith('Checked ')).join('\n')
    assert.equal(printed.trimEnd(), report)
  } finally { remove() }
})

test('the release figures keep their labels and size in both themes', async () => {
  for (const [name, figure] of [['v2-4-backfill', backfill.backfill], ['v2-3-class-names', classNames['class-names']], ['v2-2-computed-names', computedNames['computed-names']]] as const) {
    const scene = (await import(`../assets/images/blog/source/${name}.ts`)).default as { id: string, render(theme: Theme): { html: string } }
    assert.equal(scene.id, name)
    for (const theme of ['light', 'dark'] as const) {
      const labels = drawnText(scene.render(theme).html).labels.filter(label => label !== '}')
      assert.deepEqual(labels.sort(), Object.values(figure.labels).flat().sort())
      const png = readFileSync(new URL(`../assets/images/blog/${name}-${theme}.png`, import.meta.url))
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [sceneWidth * 2, sceneHeight * 2])
    }
  }
})
