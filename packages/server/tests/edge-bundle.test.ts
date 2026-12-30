import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { compileRuntimeProgram } from '@master/css/node'
import defaultManifest from '@master/css-preset/default-manifest.json' with { type: 'json' }
import { Rolldown } from 'tsdown'
import { expect, test } from 'vitest'

test('the edge entry bundles into one script that runs without Node.js or WebAssembly', async () => {
  const entry = join(import.meta.dirname, '../dist/edge.js')
  const bundle = await Rolldown.rolldown({
    input: entry,
    platform: 'neutral',
    resolve: { conditionNames: ['workerd', 'worker', 'browser', 'import'], mainFields: ['browser', 'module', 'main'] },
    logLevel: 'silent'
  })
  const { output } = await bundle.generate({ format: 'iife', name: 'edge', codeSplitting: false })
  await bundle.close()
  expect(output).toHaveLength(1)
  expect(output[0].imports).toEqual([])
  expect(output[0].dynamicImports).toEqual([])

  const context = vm.createContext({ atob, clearTimeout, ReadableStream, setTimeout, TextDecoder, TextEncoder, TransformStream, WebAssembly: undefined })
  vm.runInContext(`${output[0].code};globalThis.edge = edge`, context)
  const page = '<html><head></head><body><p class="fg-red-60 (top:3px)">a</p></body></html>'
  const stream = context.edge.createHTMLTransformStream({ program: await compileRuntimeProgram(defaultManifest as never) })
  const html = await new Response(new Response(page).body!.pipeThrough(stream)).text()
  expect(html).toContain('.\\(top\\:3px\\){top:3px}')
  expect(html).toContain('--color-red-60:')
  expect(readFileSync(entry, 'utf8')).not.toContain('node:')
})
