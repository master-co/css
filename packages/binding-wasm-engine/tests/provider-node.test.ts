import { expect, test } from 'vitest'
import { createMasterCSSEngineWasmProvider } from '../src/provider-node'

// The module initializes once per process, so this has to be the first test here.
test('keeps sessions that start together independent', async () => {
  const manifest = JSON.stringify({ version: 6, languageVersion: 18 })
  const sessions = await Promise.all([1, 2, 3].map(async (width) => {
    const provider = await createMasterCSSEngineWasmProvider() as {
      createEngineSession(manifestJSON: string): Promise<{
        ensureClassRules(classNames: string[]): unknown
        snapshot(): { text: string }
        dispose(): void
      }>
    }
    const session = await provider.createEngineSession(manifest)
    session.ensureClassRules([`(outline-offset:${width}px)`])
    return session
  }))

  expect(sessions.map((session) => session.snapshot().text.match(/outline-offset:[^}]+/g)))
    .toEqual([['outline-offset:1px'], ['outline-offset:2px'], ['outline-offset:3px']])
  for (const session of sessions) session.dispose()
})

test('loads an explicit engine artifact file URL in Node', async () => {
  const provider = await createMasterCSSEngineWasmProvider({
    input: new URL(
      '../artifacts/mastercss_binding_wasm_engine_bg.wasm',
      import.meta.url
    )
  }) as {
    createEngineSession(manifestJSON: string): Promise<{
      inspect(className: string): unknown
      dispose(): void
    }>
  }
  const engine = await provider.createEngineSession(JSON.stringify({
  "version": 6 as const,
  "languageVersion": 18 as const
}))

  expect(engine.inspect("(display:block)")).toMatchObject({
    className: "(display:block)"
  })
  engine.dispose()
})
