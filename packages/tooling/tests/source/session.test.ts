import { expect, test } from 'vitest'
import defaultManifest from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { createToolingSession } from '../../src'
import { createTestToolingSession } from '../helpers/create-tooling-session'

test('extracts built-in source formats through the native Rust session', () => {
  const extractor = createTestToolingSession()

  expect(extractor.binding).toBe('native')
  expect(extractor.extractSource({
    files: [{
      source: 'index.html',
      content: '<div class="(display:block) fg-red"></div>',
      kind: 'html'
    }]
  }).files[0].candidates).toEqual(["(display:block)", 'fg-red'])
  expect(extractor.extractSource({
    files: [{
      source: 'index.tsx',
      content: '<div className="text:center" />',
      kind: 'oxc'
    }]
  }).files[0].candidates).toContain('text:center')

  expect(extractor.extractSource({
    files: [
      { source: 'index.html', content: '<div class="(display:grid)"></div>' },
      { source: 'index.ts', content: 'const value = "(display:flex)"' }
    ]
  }).files.map(({ candidates }) => candidates)).toEqual([["(display:grid)"], ["(display:flex)"]])

  extractor.dispose()
  expect(() => extractor.extractSource({ files: [] })).toThrow('disposed')
})

test('extracts static classes from JavaScript and TypeScript syntax with Oxc', () => {
  const extractor = createTestToolingSession()
  try {
    expect(extractor.extractSource({
      files: [{
        source: 'component.tsx',
        kind: 'oxc',
        content: "\n          const classes = '(display:block) (margin-inline:auto)'\n          const active = clsx('fg-red', { '(padding:1rem)': ok })\n          element.classList.add('(display:flex)')\n          export function App() {\n            return <div className=\"(display:none) (margin:0.5rem)\" />\n          }\n        "
      }]
    }).files[0].candidates).toEqual([
      "(display:block)",
      "(margin-inline:auto)",
      'fg-red',
      "(padding:1rem)",
      "(display:flex)",
      "(display:none)",
      "(margin:0.5rem)"
    ])
  } finally {
    extractor.dispose()
  }
})

test('extracts classes after valueless attributes with original UTF-16 ranges', () => {
  const extractor = createTestToolingSession()
  try {
    const content = '中文<div class hidden></div><p class="block"></p>'
    const result = extractor.extractSource({ files: [{ source: 'page.html', content }] }).files[0]
    expect(result.diagnostics).toEqual([])
    expect(result.candidates).toEqual(['block'])
    expect(result.occurrences[0].range).toEqual({ start: content.indexOf('block'), end: content.indexOf('block') + 5 })
  } finally {
    extractor.dispose()
  }
})

test.each(['native', 'wasm'] as const)('reads lone surrogates and rejects unknown kinds alike (%s)', async (binding) => {
  const session = await createToolingSession({ manifest: defaultManifest as unknown as MasterCSSManifest, binding })
  try {
    const content = '<p class="block \ud83d flex">\\ud83d 😀</p>'
    const [file] = session.extractSource({ files: [{ source: 'a.html', content }] }).files
    expect(file.diagnostics).toEqual([])
    expect(file.candidates).toEqual(['block', '\ufffd', 'flex'])
    expect(file.occurrences.map(({ range }) => content.slice(range.start, range.end))).toEqual(['block', '\ud83d', 'flex'])
    expect(() => session.extractSource({ files: [{ source: 'a', content: '', kind: 'nope' as 'auto' }] }))
      .toThrow(expect.objectContaining({ code: 'InvalidArg', message: expect.stringContaining('unknown variant `nope`, expected one of `auto`') }))
  } finally {
    session.dispose()
  }
})
