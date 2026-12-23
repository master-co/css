import { readFile } from 'node:fs/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { createWasmEngineSession, createWasmRenderSession, loadWasmEngine } from '../src/node'

afterEach(() => vi.unstubAllGlobals())

it('keys explicit modules by their initialization input', async () => {
  const module = {
    default: vi.fn(async () => ({}))
  }
  const input = new Uint8Array([1])

  await loadWasmEngine({ module, input })
  await loadWasmEngine({ module, input })
  expect(module.default).toHaveBeenCalledTimes(1)
  await expect(loadWasmEngine({
    module,
    input: new Uint8Array([2])
  })).rejects.toMatchObject({
    code: 'WASM_INPUT_CONFLICT',
    domain: 'binding'
  })
})

it('initializes an engine module once for concurrent callers', async () => {
  let finish = () => {}
  const module = {
    default: vi.fn(() => new Promise<object>((resolve) => {
      finish = () => resolve({})
    }))
  }
  const input = new Uint8Array([1])
  const same = [loadWasmEngine({ module, input }), loadWasmEngine({ module, input: input.slice() })]
  const other = loadWasmEngine({ module, input: new Uint8Array([2]) })
  await vi.waitFor(() => expect(module.default).toHaveBeenCalled())
  finish()
  expect(await Promise.all(same)).toEqual([module, module])
  await expect(other).rejects.toMatchObject({ code: 'WASM_INPUT_CONFLICT' })
  expect(module.default).toHaveBeenCalledTimes(1)
})

it('initializes an engine module again after a failed attempt', async () => {
  const module = {
    default: vi.fn(async (input: { module_or_path: unknown }) => {
      if (input.module_or_path === bad) throw new TypeError('bad module')
      return {}
    })
  }
  const bad = new Uint8Array([1])
  const failed = loadWasmEngine({ module, input: bad })
  const other = loadWasmEngine({ module, input: new Uint8Array([2]) })
  await expect(failed).rejects.toMatchObject({ code: 'WASM_LOAD_FAILED' })
  expect(await other).toBe(module)
})

it('compares an engine module\'s inputs by their kind', async () => {
  const bytes = (...values: number[]) => new Uint8Array(values)
  const url = 'https://example.test/a.wasm'
  for (const [first, equal, different] of [
    [bytes(1, 2).buffer, bytes(1, 2).buffer, bytes(1, 3).buffer],
    [bytes(0, 1, 2).subarray(1), new DataView(bytes(1, 2).buffer), bytes(0, 1, 2)],
    [new URL(url), url, new URL('b.wasm', url)],
    [new Request(url), new Request(url), new Request(`${url}?b`)]
  ]) {
    const module = { default: vi.fn(async () => ({})) }
    await loadWasmEngine({ module, input: first })
    await loadWasmEngine({ module, input: equal })
    await expect(loadWasmEngine({ module, input: different })).rejects.toMatchObject({ code: 'WASM_INPUT_CONFLICT' })
  }
})

it('normalizes Wasm initialization failures', async () => {
  const cause = new TypeError('fetch failed')
  await expect(loadWasmEngine({
    module: {
      default: vi.fn(async () => {
        throw cause
      })
    },
    input: new Uint8Array([1])
  })).rejects.toMatchObject({
    code: 'WASM_LOAD_FAILED',
    domain: 'binding',
    cause
  })
})

it('loads the packaged Wasm artifact in Node without fetch support for file URLs', async () => {
  const session = await createWasmEngineSession(JSON.stringify({
  "version": 6 as const,
  "languageVersion": 18 as const,
  "mixins": [
    {
      "name": "--block",
      "body": [
        {
          "type": "declaration" as const,
          "property": "display",
          "value": [
            {
              "type": "text" as const,
              "value": "block"
            }
          ]
        }
      ]
    }
  ]
, utilities: [{"name":"block","body":[{"type":"declaration" as const,"property":"display","value":[{"type":"text" as const,"value":"block"}]}],"kind":"static" as const}] }))

  expect(session.inspect('block')).toMatchObject({ matchStatus: 'matched', className: 'block' })
  expect(session.snapshot().text).toBe('')
  const transition = session.ensureClassRules(['block'])
  expect(transition.mutations).toHaveLength(1)
  expect(session.snapshot().text).toBe('@layer utilities{.block{display:block}}')
  session.dispose()

  const nativeDeclarationSession = await createWasmEngineSession(JSON.stringify({
  "theme": [
    {
      "type": "rule" as const,
      "prelude": ":root,:host",
      "children": [
        {
          "type": "declaration" as const,
          "name": "stripe",
          "value": "linear-gradient(red,blue)"
        }
      ]
    }
  ],
  "version": 6 as const,
  "languageVersion": 18 as const,
  "variables": {
    "": [
      {
        "name": "stripe",
        "key": "stripe",
        "type": "string" as const,
        "values": [
          {
            "path": [
              ":root,:host"
            ],
            "value": "linear-gradient(red,blue)"
          }
        ]
      }
    ]
  }
}))
  nativeDeclarationSession.ensureClassRules(["(background:var(--stripe))"])
  expect(nativeDeclarationSession.snapshot().text).toBe(
    '@layer theme.tokens{:root,:host{--stripe:linear-gradient(red,blue)}}'
    + "@layer utilities{.\\(background\\:var\\(--stripe\\)\\){background:var(--stripe)}}"
  )
  nativeDeclarationSession.dispose()
})

it('passes emitted globals to the Wasm-owned session', async () => {
  vi.stubGlobal('CSS', { supports: () => true })
  const input = new Uint8Array(await readFile(new URL(
    '../artifacts/mastercss_binding_wasm_engine_bg.wasm',
    import.meta.url
  )))
  const session = await createWasmEngineSession(JSON.stringify({
  "theme": [
    {
      "type": "rule" as const,
      "prelude": ":root,:host",
      "children": [
        {
          "type": "declaration" as const,
          "name": "color-red-60",
          "value": "#d00"
        }
      ]
    }
  ],
  "version": 6 as const,
  "languageVersion": 18 as const,
  "mixins": [{ name: "--fg", parameters: [{ name: "--color" }], body: [{ type: "declaration", property: "color", value: [{ type: "function", name: "var", value: [{ type: "text", value: "--color" }] }] }] }],
  "variables": {
    "color": [
      {
        "key": "red-60",
        "values": [
          {
            "path": [
              ":root,:host"
            ],
            "value": "#d00"
          }
        ]
      }
    ]
  }
, utilities: [{"name":"fg","parameters":[{"name":"--color"}],"body":[{"type":"declaration" as const,"property":"color","value":[{"type":"function" as const,"name":"var","value":[{"type":"text" as const,"value":"--color"}]}]}],"kind":"function" as const},{"name":"fg","parameters":[{"name":"--color"}],"body":[{"type":"declaration" as const,"property":"color","value":[{"type":"function" as const,"name":"var","value":[{"type":"text" as const,"value":"--color"}]}]}],"kind":"token" as const}] }), {
    emittedGlobals: { variables: { 'color-red-60': 1 } }
  }, { input })

  session.ensureClassRules(['fg-red-60'])
  expect(session.snapshot().text).toBe(
    '@layer utilities{.fg-red-60{color:var(--color-red-60)}}'
  )
  session.dispose()
})

it('registers emitted globals after the Wasm-owned session starts', async () => {
  vi.stubGlobal('CSS', { supports: () => true })
  const input = new Uint8Array(await readFile(new URL(
    '../artifacts/mastercss_binding_wasm_engine_bg.wasm',
    import.meta.url
  )))
  const session = await createWasmEngineSession(JSON.stringify({
  "theme": [
    {
      "type": "rule" as const,
      "prelude": ":root,:host",
      "children": [
        {
          "type": "declaration" as const,
          "name": "color-red-60",
          "value": "#d00"
        }
      ]
    }
  ],
  "version": 6 as const,
  "languageVersion": 18 as const,
  "mixins": [{ name: "--fg", parameters: [{ name: "--color" }], body: [{ type: "declaration", property: "color", value: [{ type: "function", name: "var", value: [{ type: "text", value: "--color" }] }] }] }],
  "variables": {
    "color": [
      {
        "key": "red-60",
        "values": [
          {
            "path": [
              ":root,:host"
            ],
            "value": "#d00"
          }
        ]
      }
    ]
  }
, utilities: [{"name":"fg","parameters":[{"name":"--color"}],"body":[{"type":"declaration" as const,"property":"color","value":[{"type":"function" as const,"name":"var","value":[{"type":"text" as const,"value":"--color"}]}]}],"kind":"function" as const},{"name":"fg","parameters":[{"name":"--color"}],"body":[{"type":"declaration" as const,"property":"color","value":[{"type":"function" as const,"name":"var","value":[{"type":"text" as const,"value":"--color"}]}]}],"kind":"token" as const}] }), {}, { input })

  session.ensureClassRules(['fg-red-60'])
  expect(session.snapshot().text).toContain('--color-red-60:#d00')
  expect(session.registerEmittedGlobals({ variables: { 'color-red-60': 1 } }).mutations.length)
    .toBeGreaterThan(0)
  expect(session.snapshot().text).toBe(
    '@layer utilities{.fg-red-60{color:var(--color-red-60)}}'
  )
  session.dispose()
  expect(() => session.registerEmittedGlobals({ variables: {} })).toThrow('disposed')
})

it('preserves native declarations independently of browser CSS.supports', async () => {
  vi.stubGlobal('CSS', {
    supports: (property: string, value: string) => property === 'display' && value === 'block'
  })
  const input = new Uint8Array(await readFile(new URL(
    '../artifacts/mastercss_binding_wasm_engine_bg.wasm',
    import.meta.url
  )))
  const session = await createWasmEngineSession(
    JSON.stringify({
  "version": 6 as const,
  "languageVersion": 18 as const
}),
    {},
    { input }
  )

  const transition = session.ensureClassRules(['(display:block)', '(made-up:nope)'])
  expect(transition.mutations).toHaveLength(2)
  expect(session.snapshot().text).toBe(
    '@layer utilities{.\\(display\\:block\\){display:block}.\\(made-up\\:nope\\){made-up:nope}}'
  )
  session.dispose()

  const renderSession = await createWasmRenderSession(
    JSON.stringify({
  "version": 6 as const,
  "languageVersion": 18 as const
}),
    {},
    { input }
  )

  expect(renderSession.nativeDeclarationCandidates(['(accent-color:transparent)'])).toHaveLength(1)
  renderSession.ensureClassRules(['(accent-color:transparent)'])
  const snapshot = renderSession.snapshot() as { snapshot: { text: string } }
  expect(snapshot.snapshot.text).toBe(
    '@layer utilities{.\\(accent-color\\:transparent\\){accent-color:transparent}}'
  )
  renderSession.dispose()
})
