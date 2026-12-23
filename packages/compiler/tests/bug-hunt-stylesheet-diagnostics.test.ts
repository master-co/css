import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, test } from 'vitest'
import { MasterCSSError, type MasterCSSDiagnostic } from '@master/css-schema'
import { MasterCSSScanner } from '@master/css-tooling/scanner/node'
import { createCompiler } from '../src/index'
import { compileManifestFileSync } from '../src/node'
import { compileRenderedStylesheet, compileStylesheet, createStylesheetCollection, transformStylesheet } from '../src/stylesheet/index-public'

const baseManifest = {
  mixins: [
  {
    "name": "--all",
    "body": [
      {
        "type": "condition" as const,
        "condition": "@media all",
        "body": [
          {
            "type": "contents" as const,
            "fallback": []
          }
        ]
      }
    ]
  }
],
  "version": 6 as const,
  "languageVersion": 18 as const
, utilities: [{"name":"all","body":[{"type":"condition" as const,"condition":"@media all","body":[{"type":"contents" as const,"fallback":[]}]}],"kind":"static" as const}] }
const inputs = [
  { source: '/*😀*/.image{background:url(a.png)}\r\n.x{@contents;}', token: '@contents' as const, code: 'CSS_DIRECTIVE_ERROR' },
  { source: '.a{background:image-set("a.png" 1x,url(b.png) 2x)}\n/*😀*/.b{background:url(b.png)}.x{@contents;}', token: '@contents' as const, code: 'CSS_DIRECTIVE_ERROR' },
  { source: '/*\u{1F600}*/.a{background:image-set(\r\n"a.png" 1x,\r\nurl(b.png) 2x)}\n.x{@contents;}', token: '@contents' as const, code: 'CSS_DIRECTIVE_ERROR' }
]
function rangeFor(source: string, token: string) {
  const start = source.indexOf(token)
  const position = (offset: number) => {
    const lines = source.slice(0, offset).split(/\r\n?|\n/)
    return { line: lines.length - 1, character: lines.at(-1)!.length }
  }
  return { start: position(start), end: position(start + token.length) }
}
function failure(run: () => unknown): MasterCSSError {
  try { run() } catch (error) {
    expect(error).toBeInstanceOf(MasterCSSError)
    return error as MasterCSSError
  }
  throw new Error('Expected compiler diagnostic')
}
for (const binding of ['native', 'wasm'] as const) {
  for (const { source, token, code } of inputs) test(`BH-0004 ${binding} original graph diagnostic: ${source}`, async () => {
    using compiler = await createCompiler({ binding })
    const request = {
      graph: { entry: 'entry.css', files: { 'entry.css': "@import './child.css';", 'child.css': source }, edges: [{ from: 'entry.css', specifier: './child.css', resolved: 'child.css' }] },
      urls: { 'entry.css': '/out/entry.css', 'child.css': '/out/child.css' }, baseManifest
    }
    for (const resourceURLs of [undefined, { 'child.css': { 'a.png': '/output/a-much-longer-resource-name.png', 'b.png': '/b' } }]) {
      const error = failure(() => compiler.compileStylesheets({ ...request, resourceURLs }))
      expect(error.code).toBe(code)
      expect(error.diagnostics[0]).toMatchObject({ source: 'child.css', range: rangeFor(source, token) })
    }
  })
}

test('collection reports removed directives using the original owner', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'master-css-graph-diagnostic-'))
  const child = join(cwd, 'child.css'), entry = join(cwd, 'entry.css')
  const source = '/*😀*/.x{@contents;}'
  writeFileSync(entry, '@import "./child.css";@import \"@master/css\";')
  writeFileSync(child, source)
  const scanner = new MasterCSSScanner({ manifest: baseManifest, verbose: 0 }, cwd)
  const collection = createStylesheetCollection()
  try {
    await scanner.init()
    await expect(collection.register(scanner, entry, '@import "./child.css";@import \"@master/css\";', { baseManifest, projectDir: cwd }))
      .rejects.toMatchObject({ code: 'CSS_DIRECTIVE_ERROR', diagnostics: [expect.objectContaining({ source: child, range: rangeFor(source, '@contents') })] })
  } finally { await scanner.dispose(); collection.dispose(); rmSync(cwd, { recursive: true, force: true }) }
})

describe('every diagnostic is reported once and returned once', () => {
  const manifest = { version: 6 as const, languageVersion: 18 as const }
  const source = '@safelist keyframes "missing";\n.a{@source "./b.html";color:notacolor}@mixin --m{color:red}.b{@apply --m}'
  const codes = ['COMPILER_WARNING', 'CSS_DIRECTIVE_ERROR', 'CSS_VALUE_UNKNOWN']
  const delivery = { entryURL: '/entry.css', stylesheetURL: (file: string) => file, resourceURL: (file: string) => file }

  async function observe(run: (options: { baseManifest: typeof manifest, onDiagnostic: (diagnostic: MasterCSSDiagnostic) => void }, file: string) => unknown) {
    const root = mkdtempSync(join(tmpdir(), 'master-css-diagnostics-once-'))
    try {
      const file = join(root, 'entry.css'), reported: MasterCSSDiagnostic[] = []
      writeFileSync(file, source)
      const { diagnostics } = await run({ baseManifest: manifest, onDiagnostic: diagnostic => { reported.push(diagnostic) } }, file) as { diagnostics: readonly MasterCSSDiagnostic[] }
      expect(diagnostics.map(({ code }) => code).sort()).toEqual(codes)
      expect(reported).toEqual(diagnostics)
      const ignored = diagnostics.find(({ code }) => code === 'CSS_DIRECTIVE_ERROR')!
      expect(ignored).toMatchObject({ severity: 'warning', message: expect.stringContaining('@source has no effect inside a rule') })
      expect(ignored.range?.start).toEqual({ line: 1, character: 3 })
    } finally { rmSync(root, { recursive: true, force: true }) }
  }

  for (const [name, options] of [['', {}], [' with delivery', { delivery }]] as const) {
    test(`compileManifestFileSync${name}`, () => observe((shared, file) => compileManifestFileSync(file, { ...shared, ...options })))
    test(`compileStylesheet${name}`, () => observe((shared, file) => compileStylesheet(file, source, { ...shared, ...options })))
    test(`compileRenderedStylesheet${name}`, () => observe((shared, file) => compileRenderedStylesheet(file, source, { ...shared, ...options })))
    test(`transformStylesheet${name}`, () => observe((shared, file) => transformStylesheet(file, source, { ...shared, ...options })))
  }
  for (const binding of ['native', 'wasm'] as const) {
    test(`compileManifest on ${binding}`, () => observe(async options => {
      using compiler = await createCompiler({ binding })
      return compiler.compileManifest(source, options)
    }))
    test(`compileStylesheets on ${binding}`, () => observe(async options => {
      using compiler = await createCompiler({ binding })
      return compiler.compileStylesheets({ graph: { entry: 'entry.css', files: { 'entry.css': source }, edges: [] }, urls: { 'entry.css': '/entry.css' }, ...options }, options)
    }))
  }
})
