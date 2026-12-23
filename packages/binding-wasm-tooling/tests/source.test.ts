import { readFile } from 'node:fs/promises'
import { expect, test, vi } from 'vitest'
import { initToolingWasm } from '../src'

test('keys explicit tooling modules by their initialization input', async () => {
  const module = {
    default: vi.fn(async () => ({}))
  }
  const input = new Uint8Array([1])

  await initToolingWasm({ module, input })
  await initToolingWasm({ module, input })
  expect(module.default).toHaveBeenCalledTimes(1)
  await expect(initToolingWasm({
    module,
    input: new Uint8Array([2])
  })).rejects.toMatchObject({
    code: 'WASM_INPUT_CONFLICT',
    domain: 'binding'
  })
})

test('initializes a tooling module once for concurrent callers', async () => {
  let finish = () => {}
  const module = {
    default: vi.fn(() => new Promise<object>((resolve) => {
      finish = () => resolve({})
    }))
  }
  const input = new Uint8Array([1])
  const same = [initToolingWasm({ module, input }), initToolingWasm({ module, input: input.slice() })]
  const other = initToolingWasm({ module, input: new Uint8Array([2]) })
  await vi.waitFor(() => expect(module.default).toHaveBeenCalled())
  finish()
  expect(await Promise.all(same)).toEqual([module, module])
  await expect(other).rejects.toMatchObject({ code: 'WASM_INPUT_CONFLICT' })
  expect(module.default).toHaveBeenCalledTimes(1)
})

test('initializes a tooling module again after a failed attempt', async () => {
  const module = {
    default: vi.fn(async (input: { module_or_path: unknown }) => {
      if (input.module_or_path === bad) throw new TypeError('bad module')
      return {}
    })
  }
  const bad = new Uint8Array([1])
  const failed = initToolingWasm({ module, input: bad })
  const other = initToolingWasm({ module, input: new Uint8Array([2]) })
  await expect(failed).rejects.toMatchObject({ code: 'WASM_LOAD_FAILED' })
  expect(await other).toBe(module)
})

test('compares a tooling module\'s inputs by their kind', async () => {
  const bytes = (...values: number[]) => new Uint8Array(values)
  const url = 'https://example.test/a.wasm'
  for (const [first, equal, different] of [
    [bytes(1, 2).buffer, bytes(1, 2).buffer, bytes(1, 3).buffer],
    [bytes(0, 1, 2).subarray(1), new DataView(bytes(1, 2).buffer), bytes(0, 1, 2)],
    [new URL(url), url, new URL('b.wasm', url)],
    [new Request(url), new Request(url), new Request(`${url}?b`)]
  ]) {
    const module = { default: vi.fn(async () => ({})) }
    await initToolingWasm({ module, input: first })
    await initToolingWasm({ module, input: equal })
    await expect(initToolingWasm({ module, input: different })).rejects.toMatchObject({ code: 'WASM_INPUT_CONFLICT' })
  }
})

test('normalizes tooling Wasm initialization failures', async () => {
  const cause = new TypeError('fetch failed')
  await expect(initToolingWasm({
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

test('loads the isolated source tooling Wasm surface', async () => {
  const input = new Uint8Array(await readFile(new URL(
    '../artifacts/mastercss_binding_wasm_tooling_bg.wasm',
    import.meta.url
  )))
  const tooling = await initToolingWasm({ input })
  expect(tooling.extractOxcClasses(
    'component.tsx',
    "const classes = \"block (margin-inline:auto)\"; import value from \"ignored\""
  )).toEqual(['block', "(margin-inline:auto)"])
  expect(tooling.extractHTMLClasses(
    'index.html',
    "<main class=\"(display:grid)\"><script>const classes = \"fg-red\"</script></main>"
  )).toEqual(["(display:grid)", 'fg-red'])

  const scanner = new tooling.ToolingScannerSession(JSON.stringify({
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
  expect(scanner.scan('component.tsx', 'const classes = "block unknown"')).toMatchObject({
    changed: true,
    validClasses: ['block'],
    invalidClasses: ['unknown']
  })
  expect(scanner.state()).toMatchObject({
    latentClasses: ['block', 'unknown'],
    cachedSources: 1
  })
  scanner.dispose()
  scanner.free()

  const validator = new tooling.ToolingValidatorSession(JSON.stringify({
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
  expect(validator.generateClasses(['block', 'unknown'])).toMatchObject({
    version: 4 as const,
    classes: [
      { className: 'block', matchStatus: 'matched', rules: [{ text: '.block{display:block}' }] },
      { className: 'unknown', matchStatus: 'unmatched', rules: [] }
    ]
  })
  validator.dispose()
  validator.free()

  const lint = new tooling.ToolingLintSession(JSON.stringify({
  "theme": [
    {
      "type": "rule" as const,
      "prelude": ":root,:host",
      "children": [
        {
          "type": "declaration" as const,
          "name": "spacing-md",
          "value": "1rem"
        }
      ]
    }
  ],
  "version": 6 as const,
  "languageVersion": 18 as const,
  "variables": {
    "spacing": [
      {
        "key": "md",
        "type": "number" as const,
        "values": [
          {
            "path": [
              ":root,:host"
            ],
            "value": "1rem"
          }
        ]
      }
    ]
  },
  "mixins": [
    { name: "--m", parameters: [{ name: "--spacing" }], body: [{ type: "declaration" as const, property: "margin", value: [{ type: "function" as const, name: "var", value: [{ type: "text" as const, value: "--spacing" }] }] }] },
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
    },
    {
      "name": "--mx",
      "parameters": [
        {
          "name": "--value"
        }
      ],
      "body": [
        {
          "type": "declaration" as const,
          "property": "margin-inline",
          "value": [
            {
              "type": "function" as const,
              "name": "var",
              "value": [
                {
                  "type": "text" as const,
                  "value": "--value"
                }
              ]
            }
          ]
        }
      ]
    }
  ]
, utilities: [{"name":"m","parameters":[{"name":"--spacing"}],"body":[{"type":"declaration" as const,"property":"margin","value":[{"type":"function" as const,"name":"var","value":[{"type":"text" as const,"value":"--spacing"}]}]}],"kind":"function" as const},{"name":"m","parameters":[{"name":"--spacing"}],"body":[{"type":"declaration" as const,"property":"margin","value":[{"type":"function" as const,"name":"var","value":[{"type":"text" as const,"value":"--spacing"}]}]}],"kind":"token" as const},{"name":"block","body":[{"type":"declaration" as const,"property":"display","value":[{"type":"text" as const,"value":"block"}]}],"kind":"static" as const},{"name":"mx","parameters":[{"name":"--value"}],"body":[{"type":"declaration" as const,"property":"margin-inline","value":[{"type":"function" as const,"name":"var","value":[{"type":"text" as const,"value":"--value"}]}]}],"kind":"function" as const},{"name":"mx","parameters":[{"name":"--value"}],"body":[{"type":"declaration" as const,"property":"margin-inline","value":[{"type":"function" as const,"name":"var","value":[{"type":"text" as const,"value":"--value"}]}]}],"kind":"token" as const}] }))
  expect(lint.analyze(['block', "(margin:2px)", "(margin:3px)", 'unknown'], undefined, [])).toEqual({
    version: 4 as const,
    sortedClassNames: ['block', "(margin:2px)", "(margin:3px)", 'unknown'],
    conflicts: [{ className: "(margin:2px)", conflicts: ["(margin:3px)"] }],
    partialConflicts: []
  })
  expect(lint.analyze(["(margin-inline:2px)", "(margin-inline-start:3px)"], undefined, [])).toEqual({
    version: 4 as const,
    sortedClassNames: ["(margin-inline-start:3px)", "(margin-inline:2px)"],
    conflicts: [],
    partialConflicts: [{ className: "(margin-inline-start:3px)", conflict: "(margin-inline:2px)" }]
  })
  expect(lint.canonicalClassNames(['margin-md'], [true], undefined)).toEqual({
    version: 4 as const,
    suggestions: []
  })
  expect(lint.canonicalClassGroups(['mxs-md', 'mxe-md'], undefined, undefined)).toEqual({
    version: 4 as const,
    suggestions: []
  })
  expect(lint.rawValueCandidates(["(margin:var(--spacing-md)|17px)"], undefined, [])).toEqual({
    version: 4 as const,
    candidates: [
      { className: "(margin:var(--spacing-md)|17px)", key: 'margin', segments: ['17px'], properties: ['margin'] }
    ]
  })
  // Partial conflicts are diagnostic only; authored values are never decomposed.
  const partial = lint.analyzeClassList("(margin-inline:2px)  (margin-inline-start:3px)", ["(margin-inline:2px)", "(margin-inline-start:3px)"], undefined, []) as { version: number, diagnostics: { code: string }[] }
  expect(partial.version).toBe(4)
  expect(partial.diagnostics.filter(item => item.code === 'partially-conflicting-class')).toEqual([expect.objectContaining({
    code: 'partially-conflicting-class',
    message: 'Class "(margin-inline:2px)" overrides declarations from "(margin-inline-start:3px)" in generated CSS.'
  })])
  expect(partial.diagnostics.find(item => item.code === 'partially-conflicting-class')).not.toHaveProperty('fix')
  const policy = lint.analyzeClassListPolicy(JSON.stringify({
    version: 4 as const,
    classList: 'block unknown',
    classNames: ['block', 'unknown'],
    validationErrors: [
      ['Invalid value for `display` property'],
      []
    ],
    disallowUnknownClass: true
  })) as { diagnostics: unknown[] }
  expect(policy.diagnostics).toEqual([
    expect.objectContaining({
      ruleId: 'no-invalid-classes',
      code: 'invalid-class',
      range: { start: 0, end: 5 }
    }),
    expect.objectContaining({
      ruleId: 'no-invalid-classes',
      code: 'unknown-class',
      range: { start: 6, end: 13 }
    })
  ])
  const rawPolicy = lint.analyzeClassListPolicy(JSON.stringify({
    version: 4 as const,
    classList: "😀 (margin:var(--spacing-md)|17px)",
    classNames: ['😀', "(margin:var(--spacing-md)|17px)"],
    rawValuePolicy: {
      allowedPatterns: []
    }
  })) as { diagnostics: unknown[] }
  expect(rawPolicy.diagnostics).toContainEqual({
    ruleId: 'no-unapproved-raw-values',
    code: 'unapproved-raw-value',
    message: "Raw value \"17px\" is not approved for class \"(margin:var(--spacing-md)|17px)\". Use a token or allow the value explicitly.",
    range: { start: 3, end: 34 },
    data: {
      className: "(margin:var(--spacing-md)|17px)",
      value: '17px',
      key: 'margin',
      properties: ['margin'],
      policy: { rule: 'no-unapproved-raw-values', requireProperties: [] },
      tokenFamilies: [{ utility: 'm', prefix: 'm', namespace: 'spacing', argument: 'value', properties: ['margin'] }]
    }
  })
  lint.dispose()
  lint.free()

  const language = new tooling.ToolingLanguageSession(JSON.stringify({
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
  expect(language.classifyClassNames(['block:hover', 'unknown'], [])).toMatchObject({
    version: 8 as const,
    classes: [
      { className: 'block:hover', kind: 'semantic', stateToken: ':hover' },
      { className: 'unknown', kind: 'unknown' }
    ]
  })
  expect(language.inspectClassName('block:hover', [])).toMatchObject({
    version: 8 as const,
    className: 'block:hover',
    kind: 'semantic',
    text: '@layer utilities{.block\\:hover:hover{display:block}}'
  })
  expect(language.completionIndex()).toMatchObject({
    version: 8 as const,
    classEntries: expect.arrayContaining([
      expect.objectContaining({ label: 'block', kind: 'value' }),
      expect.objectContaining({ label: "(color:", kind: 'property', triggerSuggest: true })
    ])
  })
  expect(language.colorPresentation('rgba(0|0|0/.5)')).toEqual({
    version: 8 as const,
    colorToken: 'rgba(0|0|0/.5)',
    editable: true,
    sourceFormat: { syntax: 'rgb' as const }
  })
  expect(language.colorTokens([{ className: '(color:#123)', start: 2 }])).toEqual({
    version: 8 as const,
    tokens: [{
      range: { start: 9, end: 13 },
      expression: { kind: 'literal', value: '#123' }
    }]
  })
  language.dispose()
  language.free()

  expect(tooling.createInspectionReport({
    version: 5 as const,
    cwd: '/project',
    patterns: ['index.html'],
    files: [],
    classes: ['missing'],
    scanner: {},
    stylesheets: {},
    css: { text: '😀' }
  })).toMatchObject({
    version: 5 as const,
    // UTF-8 bytes, not UTF-16 code units: '😀' is four bytes, which is the
    // contract mastercss-diagnostics tests as reports_utf8_css_bytes.
    css: { bytes: 4, included: false },
    missingCSS: {
      missing: [{ className: 'missing', reason: 'not-detected' }]
    },
    summary: { errors: 1, missingCSS: 1 }
  })
})
