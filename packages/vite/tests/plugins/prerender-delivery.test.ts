import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, type InlineConfig } from 'vite'
import { afterEach, expect, test } from 'vitest'
import masterCSS from '../../src/core'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

async function buildPages(mode: 'prerender' | 'progressive', config: InlineConfig = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'master-css-prerender-delivery-')))
  roots.push(root)
  mkdirSync(join(root, 'nested'))
  const page = (className: string) => `<!doctype html><html><head><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/local.css"></head><body><p class="${className}"></p></body></html>`
  writeFileSync(join(root, 'index.html'), page('fg-brand block'))
  writeFileSync(join(root, 'nested/index.html'), page('fg-brand underline'))
  writeFileSync(join(root, 'style.css'), '@import "@master/css";@theme{--color-brand:#123456}')
  // Only this linked stylesheet delivers the token, so a page knows it from the built asset.
  writeFileSync(join(root, 'local.css'), '.native{color:var(--color-brand)}')
  const result = await build({
    root, configFile: false, logLevel: 'silent', ...config, plugins: [masterCSS({ mode }), config.plugins],
    build: { write: false, rollupOptions: { input: [join(root, 'index.html'), join(root, 'nested/index.html')] } }
  })
  if (Array.isArray(result) || 'on' in result) throw new Error('Expected one output')
  const pages = result.output.flatMap(item => item.type === 'asset' && item.fileName.endsWith('.html') ? String(item.source) : [])
  expect(pages).toHaveLength(2)
  return { pages, fileNames: result.output.map(item => item.fileName) }
}

test.each(['prerender', 'progressive'] as const)('renders %s HTML of a Svelte application without SvelteKit', async mode => {
  const { pages } = await buildPages(mode, { plugins: [{ name: 'vite-plugin-svelte' }] })
  for (const html of pages) expect(html).toContain('.fg-brand{color:var(--color-brand)}')
})

test.each(['prerender', 'progressive'] as const)('leaves %s HTML to SvelteKit', async mode => {
  const { pages } = await buildPages(mode, { plugins: [{ name: 'vite-plugin-svelte' }, { name: 'vite-plugin-sveltekit-guard' }] })
  for (const html of pages) expect(html).not.toContain('id="master-css"')
})

test.each(['prerender', 'progressive'] as const)('does not repeat tokens of a stylesheet that renderBuiltUrl moves in %s', async mode => {
  const { pages } = await buildPages(mode, { experimental: { renderBuiltUrl: file => `https://cdn.example.test/${file}` } })
  for (const html of pages) {
    expect(html).toContain('href="https://cdn.example.test/assets/')
    expect(html).toContain('.fg-brand{color:var(--color-brand)}')
    expect(html).not.toContain('--color-brand:')
  }
})

test('emits only the hydration manifests that pages reference', async () => {
  const { pages, fileNames } = await buildPages('progressive')
  const referenced = pages.map(html => /data-master-css-hydration-manifest="\/([^"]+)"/.exec(html)?.[1])
  expect(new Set(referenced).size).toBe(2)
  expect(fileNames.filter(file => file.includes('master-css-hydration')).sort()).toEqual([...referenced].sort())
})
