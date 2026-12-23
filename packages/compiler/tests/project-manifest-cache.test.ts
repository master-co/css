import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { fileStampsCurrent, settledFileStamps } from '../src/file-stamps'
import { assertRegularResourceFile, collectResolutionProbes, prepareCSSImportGraph } from '../src/node-imports'
import { analyzeCSSDependencies } from '../src/node-compiler'
import { loadBindingProjectManifest } from '../src/project/binding-project'

// Bun throws ENOTDIR for a path below a file even with `throwIfNoEntry: false`; Node returns nothing.
vi.mock('node:fs', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs')>()
  const statSync = (file: string, options?: { throwIfNoEntry?: boolean }) => {
    if (fs.statSync(dirname(file), { throwIfNoEntry: false })?.isFile()) throw Object.assign(new Error(`ENOTDIR: not a directory, stat '${file}'`), { code: 'ENOTDIR' })
    return fs.statSync(file, options)
  }
  return { ...fs, statSync, default: { ...fs, statSync } }
})

const baseManifest: MasterCSSManifest = { version: 6, languageVersion: 18 }
const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

function project() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'master-project-cache-')))
  roots.push(root)
  return root
}

/** Writes a file as if it was saved `age` seconds ago. */
function write(file: string, source: string, age = 60) {
  writeFileSync(file, source)
  const time = new Date(Date.now() - age * 1000)
  utimesSync(file, time, time)
}

test('reuses a project manifest load until a file it read changes', () => {
  const root = project()
  const entry = join(root, 'theme.css'), tokens = join(root, 'tokens.css')
  write(entry, "@import './tokens.css';")
  write(tokens, '@theme { --color-brand: red; }')
  const observe = () => {
    const files: string[] = []
    return { files, onDependency: (file: string) => { files.push(file) } }
  }
  const first = observe(), second = observe(), third = observe()
  const loaded = loadBindingProjectManifest(root, baseManifest, [entry], first.onDependency)
  const reused = loadBindingProjectManifest(root, baseManifest, [entry], second.onDependency)
  expect(reused).toBe(loaded)
  // Hosts still watch every file the reused load read.
  expect(second.files).toEqual(first.files)
  expect(first.files).toEqual(expect.arrayContaining([entry, tokens]))

  write(tokens, '@theme { --color-brand: blue; }', 30)
  const changed = loadBindingProjectManifest(root, baseManifest, [entry], third.onDependency)
  expect(changed).not.toBe(loaded)
  expect(JSON.stringify(changed.manifest)).toContain('blue')
  expect(loadBindingProjectManifest(root, { ...baseManifest }, [entry])).not.toBe(changed)
})

test('never reuses a load of files written within the timestamp granularity', () => {
  const root = project()
  const entry = join(root, 'theme.css')
  write(entry, '@theme { --color-brand: red; }', 0)
  const loaded = loadBindingProjectManifest(root, baseManifest, [entry])
  expect(loadBindingProjectManifest(root, baseManifest, [entry])).not.toBe(loaded)
})

test('a reused load follows files and package manifests that change what an import means', () => {
  const root = project()
  const entry = join(root, 'theme.css'), directory = join(root, 'node_modules/tokens')
  const load = () => JSON.stringify(loadBindingProjectManifest(root, baseManifest, [entry]).manifest)
  const style = (file: string) => write(join(directory, 'package.json'), JSON.stringify({ name: 'tokens', exports: { '.': { style: file } } }), file === './one.css' ? 60 : 30)
  mkdirSync(directory, { recursive: true })
  write(join(directory, 'one.css'), '@theme { --color-brand: red; }')
  write(join(directory, 'two.css'), '@theme { --color-brand: blue; }')
  write(entry, "@reference 'tokens';@import 'tokens';")
  style('./one.css')
  expect(load()).toContain('red')
  style('./two.css')
  expect(load()).toContain('blue')
})

test('a path below a file is a missing file in every runtime', () => {
  const root = project()
  const file = join(root, 'theme.css'), below = join(file, 'package.json')
  write(file, '')
  const stamps = settledFileStamps([file, below])!
  expect(stamps[1]).toEqual([below, -1, -1])
  expect(fileStampsCurrent(stamps)).toBe(true)
  expect(() => assertRegularResourceFile(below)).not.toThrow()
})

test('packages are looked up from the directory of a stylesheet, not below the file', () => {
  const root = project()
  const entry = join(root, 'theme.css')
  write(entry, '@import "@master/css";')
  const { probed } = collectResolutionProbes(() => prepareCSSImportGraph(entry, undefined, { projectDir: root }, analyzeCSSDependencies))
  expect(probed).toContain(join(root, 'node_modules/@master/css/package.json'))
  expect([...probed].filter(file => file.startsWith(entry + sep))).toEqual([])
})
