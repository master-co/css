import { expect, test } from 'vitest'
import { createMasterCSSToolingWasmProvider } from '../src/provider-node'

// The module initializes once per process, so this has to be the first test here.
test('keeps sessions that start together independent', async () => {
  const manifest = JSON.stringify({ version: 6, languageVersion: 18 })
  const sessions = await Promise.all([1, 2, 3].map(async (width) => {
    const provider = await createMasterCSSToolingWasmProvider() as {
      createScannerSession(manifestJSON: string): Promise<{
        ensureClasses(classNames: string[]): unknown
        state(): { engine: { text: string } }
        dispose(): void
      }>
    }
    const session = await provider.createScannerSession(manifest)
    session.ensureClasses([`(outline-offset:${width}px)`])
    return session
  }))

  expect(sessions.map((session) => session.state().engine.text.match(/outline-offset:[^}]+/g)))
    .toEqual([['outline-offset:1px'], ['outline-offset:2px'], ['outline-offset:3px']])
  for (const session of sessions) session.dispose()
})

test('loads an explicit tooling artifact file URL in Node', async () => {
  const provider = await createMasterCSSToolingWasmProvider({
    input: new URL(
      '../artifacts/mastercss_binding_wasm_tooling_bg.wasm',
      import.meta.url
    )
  }) as {
    extractOxcClasses(source: string, content: string): readonly string[]
  }

  expect(provider.extractOxcClasses(
    'component.tsx',
    "const classes = \"(display:block) (margin-inline:auto)\""
  )).toEqual(["(display:block)", "(margin-inline:auto)"])
})
