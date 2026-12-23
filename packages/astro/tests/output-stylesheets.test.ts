import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it } from 'vitest'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import masterCSS from '../src/core'
import { createMasterCSSMiddleware } from '../src/server'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

async function renderPrerenderedPage({ href, clientDir = '', base = '/', assetsPrefix, viteConfig }: {
  href: string
  clientDir?: string
  base?: string
  assetsPrefix?: string | Record<string, string>
  viteConfig?: (client: string) => { target: string, vite: unknown }
}) {
  const outDir = mkdtempSync(join(tmpdir(), 'master-css-astro-stylesheets-'))
  roots.push(outDir)
  const client = join(outDir, clientDir)
  mkdirSync(join(client, '_astro'), { recursive: true })
  writeFileSync(join(client, '_astro/index.css'), '@layer theme.tokens{:root,:host{--color-red-60:red}}')
  const { hooks } = masterCSS({ mode: 'prerender' })
  await hooks['astro:config:done']?.({
    config: { base, outDir: pathToFileURL(`${outDir}/`), build: { assetsPrefix, client: pathToFileURL(`${join(outDir, 'client')}/`) } },
    buildOutput: 'static'
  } as never)
  await hooks['astro:build:start']?.({} as never)
  if (viteConfig) await hooks['astro:build:setup']?.(viteConfig(client) as never)
  try {
    const response = await createMasterCSSMiddleware(defaultManifestJSON as unknown as MasterCSSManifest)({ isPrerendered: true } as never, async () => new Response(
      `<html><head><link rel="stylesheet" href="${href}"></head><body class="fg-red-60"></body></html>`,
      { headers: { 'content-type': 'text/html' } }
    ))
    return await (response as Response).text()
  } finally {
    await hooks['astro:build:done']?.({ dir: pathToFileURL(`${outDir}/`) } as never)
  }
}

it.each([
  ['the default output', { href: '/_astro/index.css' }],
  ['a base', { href: '/docs/_astro/index.css', base: '/docs' }],
  ['build.assetsPrefix', { href: 'https://cdn.example.com/_astro/index.css', assetsPrefix: 'https://cdn.example.com' }],
  ['a per-extension assetsPrefix', { href: 'https://css.example.com/_astro/index.css', assetsPrefix: { css: 'https://css.example.com', fallback: 'https://cdn.example.com' } }],
  ['a public file beside assetsPrefix', { href: '/_astro/index.css', assetsPrefix: 'https://cdn.example.com' }],
  ['a client directory that the adapter preserves', {
    href: '/_astro/index.css',
    clientDir: 'client',
    viteConfig: (client: string) => ({ target: 'server', vite: { environments: { client: { build: { outDir: client } } } } })
  }],
  ['a client directory of a separate client build', {
    href: '/_astro/index.css',
    clientDir: 'client',
    viteConfig: (client: string) => ({ target: 'client', vite: { build: { outDir: client } } })
  }]
])('matches the stylesheets that prerendered pages link from %s', async (_label, options) => {
  const html = await renderPrerenderedPage(options)
  expect(html).toContain('.fg-red-60{color:var(--color-red-60)}')
  expect(html).not.toContain('--color-red-60:')
})
