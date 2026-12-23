import { expect, test } from 'vitest'
import { createMasterCSSCompilerWasmProvider } from '../src/provider-node'

// The module initializes once per process, so this has to be the first test here.
test('keeps sessions that start together independent', async () => {
  const manifest = JSON.stringify({ version: 6, languageVersion: 18 })
  const sessions = await Promise.all([1, 2, 3].map(async (width) => {
    const provider = await createMasterCSSCompilerWasmProvider() as {
      createRenderSession(manifestJSON: string): Promise<{
        ensureClasses(classNames: string[]): void
        snapshot(): { snapshot: { text: string } }
        dispose(): void
      }>
    }
    const session = await provider.createRenderSession(manifest)
    session.ensureClasses([`(outline-offset:${width}px)`])
    return session
  }))

  expect(sessions.map((session) => session.snapshot().snapshot.text.match(/outline-offset:[^}]+/g)))
    .toEqual([['outline-offset:1px'], ['outline-offset:2px'], ['outline-offset:3px']])
  for (const session of sessions) session.dispose()
})

test('loads an explicit compiler artifact file URL in Node', async () => {
  const provider = await createMasterCSSCompilerWasmProvider({
    input: new URL(
      '../artifacts/mastercss_binding_wasm_compiler_bg.wasm',
      import.meta.url
    )
  }) as {
    createSession(): Promise<{
      inspectCSS(source: string): unknown
    }>
  }
  const compiler = await provider.createSession()

  expect(compiler.inspectCSS('@import "@master/css";')).toMatchObject({
    hasMasterEntry: true
  })
})
