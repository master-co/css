import { describe, expect, test } from 'vitest'
import {
  addMasterCSSServerHook,
  addMasterCSSStylesheetImport,
  addMasterCSSVitePlugin,
  addStylesheetImportToLayout
} from '../src/transforms'

describe('@master/css-svelte-addon transforms', () => {
  test('adds the Master CSS Svelte Vite plugin idempotently', () => {
    const input = `
import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [sveltekit()]
})
`
    const once = addMasterCSSVitePlugin(input)
    const twice = addMasterCSSVitePlugin(once)

    expect(twice).toBe(once)
    expect(once).toContain(`import masterCSS from '@master/css-svelte/vite';`)
    expect(once).toContain('plugins: [sveltekit(), masterCSS()]')
  })

  test('adds the Master CSS stylesheet import idempotently', () => {
    const once = addMasterCSSStylesheetImport('body { margin: 0; }')
    const twice = addMasterCSSStylesheetImport(once)

    expect(twice).toBe(once)
    expect(once).toContain("@import '@master/css';")
    expect(once).toContain('body {')
  })

  test.each([
    `import masterCSS from '@master/css-svelte/vite'\nexport default defineConfig({ plugins: [sveltekit(), masterCSS({ mode: 'progressive' })] })\n`,
    `import { createMasterCSSVitePlugin as styles } from '@master/css-svelte/vite'\nexport default defineConfig({ plugins: [styles({ mode: 'runtime' }), sveltekit()] })\n`
  ])('keeps a configured Vite plugin: %s', input => {
    const output = addMasterCSSVitePlugin(input)

    expect(output.match(/(?:masterCSS|styles)\(/g)).toHaveLength(1)
    expect(output).toContain('mode:')
  })

  test.each(['@import "@master/css";\n', "@import url('@master/css') layer(app);\n", '@import url(@master/css);\n.a { color: red; }\n'])('keeps an equivalent stylesheet import: %s', input => {
    expect(addMasterCSSStylesheetImport(input)).toBe(input)
  })

  test('adds the entry import beside an import of another stylesheet', () => {
    expect(addMasterCSSStylesheetImport('@import "@master/css/base.css";\n')).toContain("@import '@master/css';")
  })

  test('imports the stylesheet from an empty SvelteKit layout and preserves child rendering', () => {
    const output = addStylesheetImportToLayout('', 'ts', './layout.css', '5.56.3')

    expect(output).toContain(`<script lang="ts">`)
    expect(output).toContain(`import './layout.css';`)
    expect(output).toMatch(/children|<slot/)
  })

  test('creates a server hook when none exists', () => {
    const output = addMasterCSSServerHook('', 'ts')

    expect(output).toContain(`import { handle as masterCSSSvelteHandle } from '@master/css-svelte/hooks.server';`)
    expect(output).toContain(`import type { Handle } from '@sveltejs/kit/hooks';`)
    expect(output).toContain('const masterCSSHandle: Handle = masterCSSSvelteHandle;')
    expect(output).toContain('export const handle')
  })

  test('composes an existing server handle with Master CSS first', () => {
    const input = `
import type { Handle } from '@sveltejs/kit/hooks'

export const handle: Handle = async ({ event, resolve }) => {
  return resolve(event, {
    transformPageChunk: ({ html }) => html.replace('before', 'after')
  })
}
`
    const output = addMasterCSSServerHook(input, 'ts')

    expect(output).toMatch(/import \{[^}]*\bsequence\b[^}]*\} from '@sveltejs\/kit\/hooks';/)
    expect(output).toContain('sequence(masterCSSHandle, originalHandle)')
  })

  test('prepends Master CSS to an existing sequence idempotently', () => {
    const input = `
import { sequence, type Handle } from '@sveltejs/kit/hooks'

const first: Handle = async ({ event, resolve }) => resolve(event)
const second: Handle = async ({ event, resolve }) => resolve(event)
export const handle = sequence(first, second)
`
    const once = addMasterCSSServerHook(input, 'ts')
    const twice = addMasterCSSServerHook(once, 'ts')

    expect(twice).toBe(once)
    expect(once).toContain('sequence(masterCSSHandle, first, second)')
    expect(once.match(/masterCSSHandle/g)?.length).toBeGreaterThan(1)
  })
})
