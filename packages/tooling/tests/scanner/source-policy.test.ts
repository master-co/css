import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { SourcePolicy } from '../../src/scanner/source-policy'

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>()
  return { ...fs, existsSync: vi.fn(fs.existsSync) }
})

test.each([true, false])('ignore rules match case as the file system does (case-insensitive: %s)', (insensitive) => {
  const root = mkdtempSync(join(tmpdir(), 'master-case-source-policy-'))
  const exists = vi.mocked(existsSync)
  const original = exists.getMockImplementation()!
  exists.mockImplementation(path => String(path).endsWith('.GITIGNORE') ? insensitive : original(path))
  try {
    mkdirSync(join(root, '.git'))
    writeFileSync(join(root, '.gitignore'), 'build/\n')
    const policy = new SourcePolicy(root)
    expect(policy.accepts('build/a.html')).toBe(false)
    expect(policy.accepts('Build/a.html')).toBe(!insensitive)
  } finally {
    exists.mockImplementation(original)
    rmSync(root, { recursive: true, force: true })
  }
})

test('a Bun workspace shares root ignores without Git metadata', () => {
  const root = mkdtempSync(join(tmpdir(), 'master-bun-source-policy-'))
  try {
    const project = join(root, 'packages/app')
    mkdirSync(project, { recursive: true })
    writeFileSync(join(root, 'package.json'), JSON.stringify({ private: true, workspaces: ['packages/*'] }))
    writeFileSync(join(root, 'bun.lock'), '{}')
    writeFileSync(join(root, '.gitignore'), 'packages/app/ignored/\n')
    const policy = new SourcePolicy(project)
    expect(policy.root).toBe(root)
    expect(policy.accepts('ignored/example.ts')).toBe(false)
    expect(policy.accepts('src/example.ts')).toBe(true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('workspace and nested ignores, explicit inputs and output boundaries use one policy', () => {
  const root = mkdtempSync(join(tmpdir(), 'master-source-policy-'))
  try {
    mkdirSync(join(root, '.git'))
    const project = join(root, 'packages/app')
    mkdirSync(project, { recursive: true })
    writeFileSync(join(root, '.gitignore'), 'ignored/\n*.generated.ts\n')
    writeFileSync(join(project, '.gitignore'), '!keep.generated.ts\n')
    const policy = new SourcePolicy(project, { exclude: ['private/**'], outputDirectories: ['build-next'] })
    expect(policy.accepts('src/a.ts')).toBe(true)
    expect(policy.accepts('a.generated.ts')).toBe(false)
    expect(policy.accepts('keep.generated.ts')).toBe(true)
    expect(policy.accepts('ignored/a.ts')).toBe(false)
    expect(policy.accepts('node_modules/pkg/a.ts')).toBe(false)
    expect(policy.accepts('a.d.ts')).toBe(false)
    expect(policy.accepts('ignored/a.ts', true)).toBe(true)
    expect(policy.accepts('private/a.ts', true)).toBe(false)
    expect(policy.accepts('build-next/a.js', true)).toBe(false)
    expect(policy.accepts('.master/generated.css', true)).toBe(false)
    expect(policy.dependencies.has(join(root, '.gitignore'))).toBe(true)
    writeFileSync(join(project, '.gitignore'), 'src/\n')
    expect(policy.accepts('src/a.ts')).toBe(false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('the nearest repository owns ignores, and a worktree .git file is one', () => {
  const root = mkdtempSync(join(tmpdir(), 'master-nested-source-policy-'))
  try {
    mkdirSync(join(root, '.git'))
    writeFileSync(join(root, '.gitignore'), '/*\n')
    const project = join(root, 'projects/app')
    mkdirSync(join(project, 'src'), { recursive: true })
    writeFileSync(join(project, '.git'), 'gitdir: ../../.git/worktrees/app\n')
    writeFileSync(join(project, '.gitignore'), 'dist-local/\n')
    const policy = new SourcePolicy(project)
    expect(policy.root).toBe(project)
    expect(policy.accepts('src/a.ts')).toBe(true)
    expect(policy.accepts('dist-local/a.ts')).toBe(false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('a project inside a directory its repository ignores keeps its own sources', () => {
  const root = mkdtempSync(join(tmpdir(), 'master-ignored-copy-source-policy-'))
  try {
    mkdirSync(join(root, '.git'))
    writeFileSync(join(root, '.gitignore'), '.local/\n')
    // A verification copy of a workspace, without Git metadata.
    const copy = join(root, '.local/copy')
    const project = join(copy, 'apps/web')
    mkdirSync(join(project, 'src'), { recursive: true })
    writeFileSync(join(copy, 'package.json'), JSON.stringify({ private: true, workspaces: ['apps/*'] }))
    writeFileSync(join(copy, '.gitignore'), 'generated/\n')
    const policy = new SourcePolicy(project)
    expect(policy.root).toBe(copy)
    expect(policy.accepts('src/a.svelte')).toBe(true)
    expect(policy.accepts('generated/a.ts')).toBe(false)
    // The same layout outside an ignored directory still shares the repository's ignores.
    mkdirSync(join(root, 'apps/web'), { recursive: true })
    expect(new SourcePolicy(join(root, 'apps/web')).root).toBe(root)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('a pattern that names an existing file selects that file only', () => {
  const root = mkdtempSync(join(tmpdir(), 'master-pattern-source-policy-'))
  try {
    mkdirSync(join(root, 'app/(shop)/[...id]'), { recursive: true })
    writeFileSync(join(root, 'app/(shop)/[...id]/page.tsx'), '')
    mkdirSync(join(root, 'src'))
    const policy = new SourcePolicy(root)
    const file = 'app/(shop)/[...id]/page.tsx'
    expect(policy.namesFile(file)).toBe(true)
    expect(policy.namesFile('src')).toBe(false)
    expect(policy.namesFile('src/*.tsx')).toBe(false)
    expect(policy.globPatterns([file, 'src/{a,b}.tsx', 'src\\**\\*.tsx'])).toEqual([
      'app/\\(shop\\)/\\[...id\\]/page.tsx', 'src/{a,b}.tsx', 'src/**/*.tsx'
    ])
  } finally { rmSync(root, { recursive: true, force: true }) }
})
