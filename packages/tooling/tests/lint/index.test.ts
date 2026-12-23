import { beforeAll, describe, expect, it } from 'vitest'
import { fileURLToPath } from 'node:url'
import {
  defaultCanonicalClassNameOptions,
  defaultClassLintSettings,
  defaultMasterCSSLintRules,
  fixMasterCSSContent,
  formatClassSuggestions,
  lintMasterCSSContent,
  separateUnrecognizedClasses
} from '../../src/lint'
import { createTestToolingSession } from '../helpers/create-tooling-session'
import { createPresetManifest } from './helpers/create-preset-manifest'

beforeAll(() => {
  process.env.MASTER_CSS_NATIVE_BINDING_PATH = fileURLToPath(
    new URL('../../../binding/artifacts/mastercss.node', import.meta.url)
  )
})

describe('Rust lint session', () => {
  it('publishes frozen default settings', () => {
    expect(Object.isFrozen(defaultClassLintSettings)).toBe(true)
    expect(Object.isFrozen(defaultClassLintSettings.classAttributes)).toBe(true)
    expect(Object.isFrozen(defaultCanonicalClassNameOptions)).toBe(true)
    expect(Object.isFrozen(defaultMasterCSSLintRules)).toBe(true)
  })

  it('owns sort, conflict, validation, and edit policy', () => {
    const lint = createTestToolingSession(createPresetManifest())
    try {
      const result = lint.analyzeLintClassList('fg-red block fg-blue unknown', [
        'fg-red', "(display:block)", 'fg-blue', 'unknown'
      ], { disallowUnknownClass: true })
      expect(result.diagnostics.map(({ ruleId }) => ruleId)).toEqual(expect.arrayContaining([
        'sort-classes',
        'no-conflicting-classes',
        'no-invalid-classes'
      ]))
      expect(result.diagnostics.find(({ ruleId }) => ruleId === 'sort-classes')?.fix?.text)
        .not.toBe('fg-red block fg-blue unknown')
      expect(Object.isFrozen(result)).toBe(true)
      expect(Object.isFrozen(result.diagnostics)).toBe(true)
      expect(Object.isFrozen(result.diagnostics[0].range)).toBe(true)
    } finally {
      lint.dispose()
    }
  })

  it('ignores token, static, invalid, unknown, and component classes', () => {
    const lint = createTestToolingSession(createPresetManifest({
      mixins: [
  {
    "name": "--btn",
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
    , utilities: [{"name":"btn","body":[{"type":"declaration" as const,"property":"display","value":[{"type":"text" as const,"value":"block"}]}],"kind":"static" as const}] }))
    try {
      expect(lint.rawValueCandidates([
        'font-md',
        'm-md',
        "(margin:var(--spacing-md)|var(--spacing-lg))",
        'fg-red-60',
        "(text-align:center)",
        '(font:16px)',
        'unknown-class',
        'btn'
      ])).toEqual([])
    } finally {
      lint.dispose()
    }
  })

  it('does not recommend unknown token spellings', () => {
    const lint = createTestToolingSession(createPresetManifest())
    try {
      expect(lint.canonicalClassNames([
        '(text-align:center):hover@sm',
        '(font-size:16px)',
        'margin-md'
      ])).toEqual([])
    } finally {
      lint.dispose()
    }
  })

  it('keeps full native declarations without alias recommendations', () => {
    const lint = createTestToolingSession(createPresetManifest())
    try {
      expect(lint.canonicalClassNames([
        '(position:relative)',
        '(display:none)',
        '(visibility:hidden)',
        '(height:100vh)',
        '(width:100vw)',
        '(aspect-ratio:1/1)'
      ])).toEqual([])
    } finally {
      lint.dispose()
    }
  })

  it('lints and fixes source files without a TypeScript engine', () => {
    const lintSession = createTestToolingSession(createPresetManifest())
    const options = {
      content: '<div class="fg-red (display:block) fg-blue"></div>',
      filePath: '/workspace/index.html',
      lintSession
    }
    try {
      const result = lintMasterCSSContent(options)
      expect(result.diagnostics.some(({ ruleId }) => ruleId === 'no-conflicting-classes')).toBe(true)
      expect(fixMasterCSSContent(options)).not.toBe(options.content)
    } finally {
      lintSession.dispose()
    }
  })
})

it('does not autofix entity-decoded MDX class lists using decoded offsets', () => {
  const session = createTestToolingSession(createPresetManifest())
  try {
    const content = "<div className=\"(padding:2px)&#32;flex\" />"
    const options = { content, filePath: 'page.mdx', lintSession: session }
    expect(fixMasterCSSContent(options)).toBe(content)
    const diagnostics = lintMasterCSSContent(options).diagnostics
    expect(diagnostics.every(item => !item.fixes?.length)).toBe(true)
    expect(diagnostics.every(item => item.range.end <= content.length)).toBe(true)
  } finally { session.dispose() }
})

describe('classes that style nothing', () => {
  const lintClasses = (content: string, filePath = '/workspace/index.html') => {
    const lintSession = createTestToolingSession(createPresetManifest())
    try {
      return lintMasterCSSContent({
        content, filePath, lintSession, ruleOptions: { 'no-invalid-classes': { disallowUnknownClass: true } }
      })
    } finally { lintSession.dispose() }
  }

  it('suggests only spellings whose CSS values are valid', () => {
    const suggestions = Object.fromEntries(lintClasses('<p class="w(50%) p(red) hover:p(red) flex:col"></p>').diagnostics
      .flatMap(({ data }) => data?.className ? [[data.className, data.suggestions]] : []))
    expect(suggestions).toMatchObject({ 'w(50%)': ['(width:50%)'], 'flex:col': ['flex-col'] })
    // `p(red):hover` generates a rule, but browsers drop its declaration.
    expect(suggestions['hover:p(red)']).toBeUndefined()
    // `border:0 1 0 0 solid slate-10` generates, and CSS grammar cannot confirm it.
    const [border] = lintClasses('<p class="b:0|1|0|0|solid|slate-10"></p>').diagnostics
    expect(border.data?.suggestions).toBeUndefined()
    // The browser resolves these, so the grammar cannot confirm them either.
    const [padding] = lintClasses('<p class="pt:env(safe-area-inset-top)"></p>').diagnostics
    expect(padding.data?.suggestions).toEqual(['(padding-top:env(safe-area-inset-top))'])
  })

  it('groups unknown names apart from diagnostics, those with a known spelling first', () => {
    const first = lintClasses('<style>.local{color:red}</style>\n<p class="js-hook local project md:flex (padding:red)"></p>')
    const second = lintClasses('<p class="md:flex local bg-foo"></p>', '/workspace/other.html')
    const { files, unrecognizedClasses } = separateUnrecognizedClasses([first, second], {
      nativeClassNames: ['project'],
      sources: [{ filePath: first.filePath, content: '<style>.local{color:red}</style>' }]
    })
    expect(files.map(({ diagnostics }) => diagnostics.map(({ code }) => code))).toEqual([['invalid-class-order', 'invalid-class'], ['invalid-class-order']])
    expect(unrecognizedClasses).toEqual([
      {
        className: 'md:flex', suggestions: ['flex@md'], count: 2,
        locations: [{ filePath: '/workspace/index.html', line: 2, column: 33 }, { filePath: '/workspace/other.html', line: 1, column: 11 }]
      },
      { className: 'js-hook', suggestions: [], count: 1, locations: [expect.anything()] },
      // The style element of another file does not reach this one.
      { className: 'local', suggestions: [], count: 1, locations: [expect.objectContaining({ filePath: '/workspace/other.html' })] },
      { className: 'bg-foo', reason: expect.stringContaining('foo'), suggestions: [], count: 1, locations: [expect.anything()] }
    ])
    const many = separateUnrecognizedClasses([lintClasses('<p class="nope"></p>'.repeat(8))]).unrecognizedClasses
    expect(many).toEqual([expect.objectContaining({ className: 'nope', count: 8 })])
    expect(many[0].locations).toHaveLength(5)
  })

  it('formats suggestions as a sentence and nothing without them', () => {
    expect(formatClassSuggestions(['p-md', 'p(16)'])).toBe('Use "p-md" or "p(16)".')
    expect(formatClassSuggestions([])).toBe('')
    expect(formatClassSuggestions(undefined)).toBe('')
  })
})
