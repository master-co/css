import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { articleContent } from './content-export'
import { journalDescription, journalSetup, journalTitle } from './journal'
import { test } from 'node:test'
import { createToolingSessionSync } from '@master/css-tooling/node'
import { fixMasterCSSContent, lintMasterCSSContent, resolveMasterCSSLintRules } from '@master/css-tooling/lint'
import preset from '@master/internal-site/css/preset-manifest.ts'
import { configuredExampleCSS, configuredMarkupClasses } from '@master/internal-site/css/configured-example.ts'
import { defaultLocale, locales } from '@master/internal-site/common/locales.js'
import { headingAnchors, readLocalizedDocument } from '@master/internal-site/build/localization.ts'
import { releaseFigure, releaseFigures } from './illustrations'
import { anatomyClass, componentMarkup, componentSource, lintBefore, lintAfter, lintMessage, releaseTheme, themeMarkup, themeSource, syntaxClasses, conditionsSource, conditionsMarkup, reuseSource, reuseMarkup } from './examples'
import { benchmarkSnapshot } from './benchmarks'
import { highlightingSource, highlightingTitle, highlightingDescription } from './highlighting'
import { paletteTitle, paletteRows } from './palette'
import { journalAssets, journalMarkup, journalSource } from './journal'
import metadata from './metadata'

test('release examples compile against the public preset and their stated CSS', () => {
  const theme = configuredExampleCSS(themeSource, configuredMarkupClasses(themeMarkup))
  assert.match(theme, /padding:var\(--spacing-story\)/)
  assert.match(theme, /color:var\(--color-brand\)/)
  assert.match(theme, /--spacing-story:1\.5rem/)
  const component = configuredExampleCSS(componentSource, configuredMarkupClasses(componentMarkup))
  const journal = configuredExampleCSS(journalSource, configuredMarkupClasses(journalMarkup))
  assert.match(journal, /@media\s*\(width >= 38rem\)/)
  assert.match(journal, /padding:var\(--spacing-story\)/)
  assert.match(component, /@layer components/)
  assert.match(component, /@layer utilities/)
  assert.match(component, /padding-inline:\s*1rem/)
  assert.match(component, /padding-inline:var\(--spacing-lg\)/)
  assert.match(component, /--spacing-lg:1\.5rem/) // The layer figure measures this preset value.
  const anatomy = configuredExampleCSS('', [anatomyClass])
  assert.match(anatomy, /@media \(width >= 52\.125rem\)/)
  assert.match(anatomy, /color:var\(--color-blue-70\)/)
})

test('the illustrated conflict and safe replacement come from real tooling', () => {
  const lintSession = createToolingSessionSync({ manifest: preset })
  const options = { content: lintBefore, filePath: 'journal.html', rules: resolveMasterCSSLintRules(undefined), lintSession }
  try {
    const diagnostics = lintMasterCSSContent(options).diagnostics
    assert.ok(diagnostics.some(item => item.message === lintMessage))
    assert.equal(fixMasterCSSContent(options), lintAfter)
  } finally { lintSession.dispose() }
})

test('release syntax, named conditions and mixin wrappers produce the stated CSS', () => {
  const syntax = configuredExampleCSS('', syntaxClasses)
  assert.match(syntax, /margin:calc\(0 \* 1px\)/)
  assert.match(syntax, /padding:calc\(16 \* 1px\)/)
  assert.match(syntax, /flex-grow:1/)
  assert.match(syntax, /@starting-style/)
  assert.match(syntax, /color-mix\(in oklab,var\(--color-blue-60\) 50%,transparent\)/)
  const conditions = configuredExampleCSS(conditionsSource, configuredMarkupClasses(conditionsMarkup))
  assert.match(conditions, /@container story \(width >= 28rem\)/)
  assert.match(conditions, /@media \(width >= 60rem\)/)
  assert.doesNotMatch(conditions, /@custom-(media|container)/)
  const reuse = configuredExampleCSS(reuseSource, configuredMarkupClasses(reuseMarkup))
  assert.match(reuse, /\.story-action\{display:inline-flex;align-items:center;gap:var\(--spacing-xs\)\}/)
  assert.match(reuse, /:is\(:hover, :focus-visible\)\{text-decoration-line:underline\}/)
  assert.doesNotMatch(reuse, /(?<!\\)@(?:mixin|apply|contents)/)
})

test('the MCP server gives the replies the figure draws', async () => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'master-release-')))
  await mkdir(path.join(root, 'node_modules/@master'), { recursive: true })
  await symlink(fileURLToPath(new URL('../../../../packages/css', import.meta.url)), path.join(root, 'node_modules/@master/css'), 'dir')
  await writeFile(path.join(root, 'package.json'), '{ "type": "module", "dependencies": { "@master/css": "*" } }')
  await writeFile(path.join(root, 'master.css'), `@import '@master/css';\n${themeSource}`)
  await writeFile(path.join(root, 'journal.html'), lintBefore)
  const server = spawn(process.execPath, [fileURLToPath(new URL('../../../../packages/mcp/dist/bin/index.js', import.meta.url)), '--root', root], { cwd: root, stdio: ['pipe', 'pipe', 'ignore'] })
  try {
    const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]()
    let id = 0
    const request = async (method: string, params: Record<string, unknown>) => {
      server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params })}\n`)
      for (;;) {
        const { value, done } = await lines.next()
        assert.ok(!done, 'The server stopped')
        const message = JSON.parse(value)
        if (message.id === id) return message.result
      }
    }
    await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'release-figure', version: '0.0.0' } })
    server.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
    const reply = async (tool: string, args: Record<string, unknown>) =>
      JSON.parse((await request('tools/call', { name: `mastercss_${tool}`, arguments: args })).content[0].text).result.data
    const [token] = (await reply('manifest_query', { query: 'brand', kind: 'token', namespace: 'color' })).results.tokens
    assert.equal(`--${token.name}: ${token.values[0].value}`, `--color-brand: light-dark(${releaseTheme.light}, ${releaseTheme.dark})`)
    assert.match(JSON.stringify(await reply('inspect_class', { className: 'p-story' })), /padding:\s*var\(--spacing-story\)/)
    const [change] = (await reply('preview_fixes', { patterns: ['journal.html'] })).preview.changes
    assert.ok(change.diff.includes(`+${lintAfter}`), change.diff)
  } finally {
    server.kill()
    await rm(root, { recursive: true, force: true })
  }
})

test('the article retains its original photographs', async () => {
  for (const asset of journalAssets) {
    const source = asset.href.startsWith('/fonts/')
      ? new URL(import.meta.resolve(`@master/internal-site/assets${asset.href}`))
      : new URL(`../../../public${asset.href}`, import.meta.url)
    await readFile(source)
  }
})

test('the release exports all figures and executable examples without MDX residue', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const { markdown, searchMarkdown } = await articleContent(root)
  for (const figure of Object.values(releaseFigures)) {
    assert.ok(markdown.includes(figure.title), figure.title)
    assert.ok(searchMarkdown.includes(figure.description[0]), figure.title)
  }
  assert.ok(markdown.includes(themeMarkup))
  assert.ok(markdown.includes(componentMarkup))
  assert.ok(markdown.includes(conditionsMarkup))
  assert.ok(markdown.includes(reuseMarkup))
  assert.ok(markdown.includes(highlightingSource))
  assert.ok(markdown.includes(highlightingTitle))
  assert.ok(searchMarkdown.includes(highlightingDescription))
  assert.ok(markdown.includes(benchmarkSnapshot.source))
  assert.ok(markdown.includes(paletteTitle))
  for (const row of paletteRows) for (const swatch of row.swatches) {
    assert.ok(markdown.includes(swatch.token))
    assert.ok(markdown.includes(swatch.value))
  }
  for (const page of benchmarkSnapshot.pages) {
    assert.ok(markdown.includes(`[${page.name}](${page.url})`))
    assert.ok(markdown.includes(`${(page.brotliBytes / 1000).toFixed(1)} kB`))
  }
  assert.ok(markdown.includes(journalMarkup))
  assert.ok(searchMarkdown.includes(journalDescription))
  assert.ok(markdown.includes(journalTitle))
  assert.ok(markdown.includes(journalSetup))
  for (const asset of journalAssets) {
    assert.ok(markdown.includes(`[${asset.label}](${asset.href})`))
    assert.ok(`${journalSource}\n${journalMarkup}`.includes(asset.href))
    await readFile(asset.href.startsWith('/fonts/') ? new URL(import.meta.resolve('@master/internal-site/assets' + asset.href)) : new URL(`../../../public${asset.href}`, import.meta.url))
  }
  assert.doesNotMatch(markdown, /<Release(?:Example|Illustration|Journal|Benchmarks|Highlight|Palette)|Lorem ipsum/)
})

test('release translations preserve article anchors and examples and export localized explanations', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const sourceFile = fileURLToPath(new URL('./content.mdx', import.meta.url))
  const source = await readLocalizedDocument({ sourceFile, locale: defaultLocale, metadata })
  const original = await articleContent(root)
  const examples = (markdown: string) => [...markdown.matchAll(/^```[^\n]*\n([\s\S]*?)^```$/gm)].map(match => match[1])
  const anchors = (markdown: string) => [...markdown.matchAll(/^<a id="([^"]+)"><\/a>$/gm)].map(match => match[1])
  for (const locale of locales.filter(locale => locale !== defaultLocale)) {
    const translation = await readLocalizedDocument({ sourceFile, locale, metadata })
    const { markdown, searchMarkdown } = await articleContent(root, locale)
    assert.notEqual(translation.metadata.description, source.metadata.description, locale)
    assert.notEqual(translation.metadata.cover.alt, source.metadata.cover.alt, locale)
    assert.deepEqual(headingAnchors(translation.content), headingAnchors(source.content), locale)
    assert.deepEqual(anchors(markdown), anchors(original.markdown), locale)
    assert.deepEqual(examples(markdown), examples(original.markdown), locale)
    const { frontmatter } = translation
    for (const name of Object.keys(releaseFigures)) {
      const figure = releaseFigure(name, frontmatter, locale)
      assert.ok(markdown.includes(figure.title), `${locale}:${name}`)
      for (const description of figure.description) assert.ok(searchMarkdown.includes(description), `${locale}:${name}`)
    }
    const { journal, highlight, palette, benchmark, theme } = frontmatter.demos.release
    for (const demo of [journal, highlight, palette, benchmark, theme]) {
      assert.ok(markdown.includes(demo.title), `${locale}:${demo.title}`)
    }
    assert.match(markdown, /\/benchmarks#page-css-size/)
  }
})
