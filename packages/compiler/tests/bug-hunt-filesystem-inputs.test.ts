import { mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { describe, expect, test } from 'vitest'
import type { MasterCSSError } from '@master/css-schema'
import { compileManifestFileSync } from '../src/node'

const baseManifest = { version: 6 as const, languageVersion: 18 as const }
const delivery = { entryURL: '/output/main.css', stylesheetURL: (file: string) => `/output/${basename(file)}`, resourceURL: (file: string) => `/output/${basename(file)}` }

function withDevice(entrySource: string, linkName: string, run: (entry: string, root: string) => void) {
  const root = mkdtempSync(join(tmpdir(), 'master-css-filesystem-inputs-'))
  try {
    const entry = join(root, 'entry.css')
    writeFileSync(entry, entrySource)
    symlinkSync('/dev/zero', join(root, linkName))
    run(entry, root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test.skipIf(process.platform === 'win32')('an imported stylesheet that is not a regular file is rejected instead of read', () => {
  withDevice("@import './zero.css';.example{color:red}", 'zero.css', (entry, root) => {
    const options = { root, baseManifest, preserveNativeCSS: true, delivery }
    expect(() => compileManifestFileSync(entry, options)).toThrow('not a regular file')
  })
})

test.skipIf(process.platform === 'win32')('a stylesheet resource that is not a regular file is rejected before the host reads it', () => {
  withDevice('.example{background:url(./zero.png)}', 'zero.png', (entry, root) => {
    let read = false
    const options = { root, baseManifest, preserveNativeCSS: true, delivery: { ...delivery, resourceURL: (file: string) => { read = true; return `/output/${basename(file)}` } } }
    expect(() => compileManifestFileSync(entry, options)).toThrow('not a regular file')
    expect(read).toBe(false)
  })
})

/** The range of the first `text` in a single-line source. */
const range = (source: string, text: string) => ({
  start: { line: 0, character: source.indexOf(text) }, end: { line: 0, character: source.indexOf(text) + text.length }
})

for (const delivered of [false, true]) describe(`a file a stylesheet names, delivery=${delivered}`, () => {
  function failure(sources: Record<string, string>) {
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'master-css-named-files-')))
    try {
      for (const [file, source] of Object.entries(sources)) writeFileSync(join(root, file), source)
      const entry = join(root, 'entry.css')
      try {
        compileManifestFileSync(entry, { root, baseManifest, ...(delivered ? { delivery } : {}) })
      } catch (error) {
        const { code, diagnostics } = error as MasterCSSError
        return { code, diagnostics: diagnostics.map(({ source, range }) => ({ source: source && basename(source), range })) }
      }
      throw new Error('Expected a compile error')
    } finally { rmSync(root, { recursive: true, force: true }) }
  }

  for (const statement of ['@import "./missing.css"', '@reference "./missing.css"']) test(`${statement} fails where it is written`, () => {
    const source = `.a{color:red}`, entry = `${statement};${source}`
    const { code, diagnostics } = failure({ 'entry.css': entry })
    expect(code).toBe('CSS_IMPORT_ERROR')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].source).toBe('entry.css')
    expect(diagnostics[0].range?.start).toEqual(range(entry, statement).start)
  })

  test('a circular reference names the file that closes it', () => {
    const child = '@reference "./entry.css";'
    const { code, diagnostics } = failure({ 'entry.css': '@reference "./child.css";.a{color:red}', 'child.css': child })
    expect(code).toBe('CSS_IMPORT_ERROR')
    expect(diagnostics).toMatchObject([{ source: 'child.css' }])
  })
})

test('a percent sign that encodes nothing is part of a file name', () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'master-css-percent-')))
  try {
    const entry = join(root, 'entry.css')
    writeFileSync(entry, '@import "./100%.css";@import "./a%20b.css";.a{background:url("50%.png")}')
    writeFileSync(join(root, '100%.css'), '.full{color:red}')
    writeFileSync(join(root, 'a b.css'), '.space{color:red}')
    writeFileSync(join(root, '50%.png'), '')
    const result = compileManifestFileSync(entry, { root, baseManifest, delivery })
    expect(result.dependencies.map(file => basename(file)).sort()).toEqual(['100%.css', '50%.png', 'a b.css', 'entry.css'])
  } finally { rmSync(root, { recursive: true, force: true }) }
})
