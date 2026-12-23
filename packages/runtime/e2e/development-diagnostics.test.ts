import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Rolldown } from 'tsdown'
import init, { compileProgram, getRuntimeLoaderURL } from './init'

const entry = fileURLToPath(new URL('../dist/index.js', import.meta.url))

/** Bundles the published entry the way an application does. */
async function bundleEntry(mode: 'production' | 'development') {
  const bundle = await Rolldown.rolldown({
    input: entry,
    platform: 'browser',
    external: [/^@master\//],
    transform: { define: { 'process.env.NODE_ENV': JSON.stringify(mode) } },
    logLevel: 'silent'
  })
  try {
    return (await bundle.generate({ format: 'esm' })).output[0].code
  } finally {
    await bundle.close()
  }
}

test('the published entry leaves development diagnostics to the application build', async () => {
  // A build that resolves the condition itself ships the diagnostics to every production page.
  expect(readFileSync(entry, 'utf8')).toContain('process.env.NODE_ENV')
  expect(await bundleEntry('development')).toContain('Class count mismatch')
  const production = await bundleEntry('production')
  expect(production).not.toContain('Class count mismatch')
  expect(production).not.toContain('rendering is adopted')
})

for (const kind of ['document', 'shadow'] as const) {
  test(`class count diagnostics accept a consistent ${kind} root`, async ({ page }) => {
    await init(page)
    const errors: string[] = []
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    const result = await page.evaluate(async ({ kind, moduleURL, program }) => {
      const { default: debugRuntimeMutation } = await import(moduleURL)
      // The host's own classes belong to the outer document, not to the shadow root.
      document.documentElement.className = 'flex'
      const host = document.createElement('section')
      host.className = 'grid'
      document.body.append(host)
      const root = kind === 'shadow' ? host.attachShadow({ mode: 'open' }) : document
      const runtime = kind === 'shadow'
        ? await globalThis.MasterCSSRuntime.start({ root, program })
        : globalThis.__MASTER_CSS_RUNTIME_TEST__
      runtime.observe()
      let records: MutationRecord[] = []
      new MutationObserver((next) => { records = next }).observe(root, { childList: true, subtree: true })
      ;(kind === 'shadow' ? root as ShadowRoot : document.body).append(document.createElement('i'))
      await new Promise(resolve => setTimeout(resolve))
      debugRuntimeMutation(records, new Map(), root, runtime.snapshot())
      // A real mismatch is still reported, whatever the record target is.
      debugRuntimeMutation(records, new Map(), root, { ...runtime.snapshot(), usageCounts: { missing: 1 } })
      return { records: records.length, usage: runtime.snapshot().usageCounts }
    }, {
      kind,
      moduleURL: new URL('/src/debuggers/class-count.ts', await getRuntimeLoaderURL()).href,
      program: compileProgram()
    })
    expect(result).toEqual({ records: 1, usage: kind === 'shadow' ? {} : { flex: 1, grid: 1 } })
    expect(errors.filter(error => error.includes('(received undefined)') && kind === 'shadow')).toEqual([])
    expect(errors.filter(error => error.includes('`missing` (expected 0) (received 1)'))).toHaveLength(1)
  })
}
