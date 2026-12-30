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
import lintSnapshot from '../../benchmarks/release-2-3/snapshot.json' with { type: 'json' }
import snapshot from '../../benchmarks/release-2-4/snapshot.json' with { type: 'json' }
import viteSnapshot from '../../benchmarks/vite-modes/snapshot.json' with { type: 'json' }
import { dataFigures as lintFigures } from '../content/blog/master-css-v2-3/figures'
import { notice as drawnNotice, rules as drawnRules } from '../content/blog/master-css-v2-4/illustrations'
import { badgeClasses } from '../content/blog/nextjs-progressive-rendering/illustrations'
import { dataFigures as viteFigures } from '../content/blog/vite-css-generation/figures'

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
  for (const tone of ['blue', 'neutral'] as const) {
    const html = renderToStaticMarkup(createElement(Badge, { tone }))
    assert.equal(html, namedFence(source, `${tone}.html`).trim())
    // The figure lists the same classes.
    assert.deepEqual(configuredMarkupClasses(html), badgeClasses(tone))
    const css = configuredExampleCSS('', configuredMarkupClasses(html))
    assert.ok(css.includes(`color:var(--color-text-${tone})`), css)
    assert.match(css, /background-color:color-mix\(in [^,]+,var\(--color-(blue|neutral)\) 10%,transparent\)/)
  }
})

/** Figures write these colors as values: a token that only an article reads would join the theme of every page. */
test('the drawn buttons and badges have the colors their classes give them', () => {
  const values = (css: string) => css.match(/oklch\([^)]+\)/g)?.map(value => value.replaceAll(/\b0(?=\.)/g, '')) ?? []
  const generated = new Set(values(configuredExampleCSS('', ['bg-blue', 'bg-neutral', 'fg-text-blue', 'fg-text-neutral'])))
  for (const file of ['vite-css-generation/components/BlogData.astro', 'nextjs-progressive-rendering/components/BlogIllustration.astro']) {
    const drawn = values(readFileSync(new URL(`../content/blog/${file}`, import.meta.url), 'utf8'))
    assert.ok(drawn.length, file)
    assert.deepEqual(drawn.filter(value => !generated.has(value)), [], file)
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
  const size = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`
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

test('the 2.4 page delivers the notice\'s other classes and an observer for the one the build never saw', () => {
  const source = article('master-css-v2-4')
  const notice = fences(source).find(fence => fence.language === 'html')!.text
  const [classNames] = notice.match(/(?<=class=")[^"]+/)!
  const known = classNames.split(' ').filter(name => name !== drawnNotice.missing)
  assert.equal(known.join(' '), drawnNotice.known)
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
    const drawn = compact(drawnRules.delivered + drawnRules.added).match(/[^}]+\}/g)!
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

test('the 2.2 figures draw what the compiler and the build do', () => {
  const source = article('master-css-v2-2')
  const lists = fences(source).find(fence => fence.text.includes('@custom-container'))!.text
  const css = configuredExampleCSS(lists, [])
  assert.match(css, /@container card \(width >= 40rem\), style\(--layout: wide\)/)
  const { root, remove } = project({
    'index.html': '<div class="card"></div>',
    'master.css': `@import '@master/css';\n@theme static { --color-light: white; --color-dark: black; }\n@theme { --color-unused: orange; }\n.card { --mode: dark; color: var(ident("--color-" var(--mode))); }`
  })
  try {
    const built = spawnSync(process.execPath, [fileURLToPath(new URL('packages/cli/dist/bin/index.js', repository)), 'generate', 'index.html', '--output', 'out.css'], { cwd: root, encoding: 'utf8', timeout: 60000 })
    assert.equal(built.status, 0, built.stderr)
    const output = readFileSync(join(root, 'out.css'), 'utf8')
    for (const token of ['--color-dark:black', '--color-light:white', 'var(ident("--color-" var(--mode)))']) assert.ok(output.includes(token), token)
    assert.ok(!output.includes('--color-unused'))
  } finally { remove() }
})

test('every edition counts the lint answers and the Vite downloads its snapshots recorded', () => {
  assert.equal(lintSnapshot.names, lintSnapshot.generated + lintSnapshot.suggested + lintSnapshot.unanswered.length)
  const { modes } = viteSnapshot
  assert.deepEqual(Object.entries(modes).filter(([, { select, selected }]) => select && selected).map(([mode]) => mode), ['static', 'progressive', 'runtime'])
  assert.ok(!modes.prerender.select && !modes.prerender.selected)
  const size = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`
  const statements = [
    { slug: 'master-css-v2-3', alt: `${lintFigures.answers.title} ${lintFigures.answers.alt}`, facts: [lintSnapshot.names, lintSnapshot.generated, lintSnapshot.suggested, lintSnapshot.unanswered.length].map(String) },
    { slug: 'vite-css-generation', alt: viteFigures.coverage.alt, facts: [size(modes.progressive.scripts), size(modes.runtime.scripts)] }
  ]
  for (const { slug, alt, facts } of statements) {
    for (const fact of facts) assert.ok(alt.includes(fact), `${slug}: ${fact}`)
    for (const edition of ['tw', 'ja', 'ko', 'cn']) {
      const [figures] = readFileSync(new URL(`../content/blog/${slug}/content.${edition}.mdx`, import.meta.url), 'utf8').match(/^---\n[\s\S]*?\n---\n/)!
      for (const fact of facts) assert.ok(figures.includes(fact), `${slug} ${edition}: ${fact}`)
    }
  }
})
