import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import runProgram from '../src/core'

const cli = fileURLToPath(new URL('../src/bin/index.ts', import.meta.url))
const tsconfig = fileURLToPath(new URL('../../../tsconfig.json', import.meta.url))
const loader = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href
let cwd: string

const write = (file: string, content: string | Buffer) => {
  fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true })
  fs.writeFileSync(path.join(cwd, file), content)
}
const read = (file: string) => fs.readFileSync(path.join(cwd, file), 'utf8')
const run = (...args: string[]) => spawnSync(process.execPath, ['--import', loader, cli, ...args], {
  cwd, encoding: 'utf8', env: { ...process.env, TSX_TSCONFIG_PATH: tsconfig }
})

beforeEach(() => { cwd = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'master-css-command-'))) })
afterEach(() => { fs.rmSync(cwd, { recursive: true, force: true }) })

describe('generate', () => {
  it('prunes unused native rules when the flag is given', () => {
    write('app.css', '@import "@master/css";.unused-native{color:red}.used-native{color:blue}')
    write('index.html', '<p class="block used-native"></p>')
    const kept = run('generate', '--no-export')
    const pruned = run('generate', '--no-export', '--prune-native-css')
    expect(kept.stdout).toContain('.unused-native')
    expect(pruned.status, pruned.stderr).toBe(0)
    expect(pruned.stdout).not.toContain('.unused-native')
    expect(pruned.stdout).toContain('.used-native')
  })

  it('refuses to replace an authored stylesheet with its own output', () => {
    const source = '@import "@master/css";@import "./theme.css";'
    write('master.css', source)
    write('theme.css', '@theme{--color-brand:red}')
    write('index.html', '<p class="fg-brand"></p>')
    const result = run('generate')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Refusing to overwrite the project stylesheet')
    expect(result.stderr).toContain('--output')
    expect(read('master.css')).toBe(source)
    expect(run('generate', '--output', 'theme.css').status).toBe(1)
    expect(read('theme.css')).toBe('@theme{--color-brand:red}')
    // The generated file is not an input, so a second run replaces it.
    for (let count = 0; count < 2; count++) expect(run('generate', '--output', 'out.css').status).toBe(0)
    expect(read('out.css')).toContain('.fg-brand')
  })

  it('selects explicit files whose path holds glob characters', () => {
    write('app/(shop)/[id]/page.html', '<p class="block"></p>')
    write('app/s/page.html', '<p class="hidden"></p>')
    const result = run('generate', 'app/(shop)/[id]/page.html', '--no-export')
    expect(result.stdout).toContain('.block{')
    expect(result.stdout).not.toContain('.hidden{')
  })

  it('delivers the stylesheet of an imported package', () => {
    write('node_modules/@acme/ui-theme/package.json', JSON.stringify({ name: '@acme/ui-theme', version: '1.0.0', exports: { '.': { style: './index.css' } } }))
    write('node_modules/@acme/ui-theme/index.css', '@theme{--color-acme:red}.acme-button{color:red}')
    write('app.css', '@import "@master/css";@import "@acme/ui-theme";')
    write('index.html', '<p class="fg-acme acme-button"></p>')
    const result = run('generate', '--output', 'dist/out.css')
    expect(result.status, result.stderr).toBe(0)
    const css = read('dist/out.css')
    expect(css).not.toMatch(/@import\s+['"]@acme/)
    expect(css).toContain('.acme-button')
    expect(css).toContain('.fg-acme')
  })

  it('recovers in watch mode when the file that failed the first build is deleted', async () => {
    write('index.html', '<p class="block"></p>')
    write('broken.js', 'const a = `unterminated')
    const child = spawn(process.execPath, ['--import', loader, cli, 'generate', '--watch', '--output', 'out.css'], {
      cwd, env: { ...process.env, TSX_TSCONFIG_PATH: tsconfig }
    })
    let output = ''
    child.stdout.on('data', data => { output += data })
    child.stderr.on('data', data => { output += data })
    try {
      await vi.waitFor(() => expect(output).toContain('Cannot rebuild CSS'), { timeout: 15_000, interval: 50 })
      expect(fs.existsSync(path.join(cwd, 'out.css'))).toBe(false)
      fs.rmSync(path.join(cwd, 'broken.js'))
      await vi.waitFor(() => expect(read('out.css')).toContain('.block{'), { timeout: 15_000, interval: 50 })
    } catch (error) {
      throw new Error(output, { cause: error })
    } finally {
      child.kill()
      await new Promise(resolve => child.once('exit', resolve))
    }
  }, 40_000)
})

describe('lint', () => {
  it.each(['app/(marketing)/page.html', 'app/[...rest]/page.html', 'app/[[...opt]]/page.html', 'app/(.)photo/page.html'])('checks the explicit path %s', file => {
    write(file, '<p class="(display:block))"></p>')
    for (const input of [file, path.join(cwd, file)]) {
      const report = JSON.parse(run('lint', input).stdout)
      expect(report.summary.checkedFiles).toBe(1)
    }
  })

  it('leaves a file that is not UTF-8 untouched', () => {
    const bytes = Buffer.concat([Buffer.from('<p class="p-md flex">caf'), Buffer.from([0xe9]), Buffer.from('</p>')])
    write('latin.html', bytes)
    write('utf8.html', '\uFEFF<p class="p-md flex">café</p>')
    const result = run('lint', '--fix')
    expect(result.stderr).toContain('latin.html: it is not valid UTF-8')
    expect(fs.readFileSync(path.join(cwd, 'latin.html')).equals(bytes)).toBe(true)
    expect(read('utf8.html')).toBe('\uFEFF<p class="flex p-md">café</p>')
  })
})

describe('invalid input', () => {
  it.each([
    [['lint', '--format', 'xml'], 'Allowed choices are json, stylish'],
    [['lint', '--exit-code', 'foo'], 'Allowed choices are diagnostics, never'],
    [['lint', '--max-warnings', 'abc'], 'whole number of 0 or more'],
    [['inspect', '--max-warnings', '-1'], 'whole number of 0 or more'],
    [['lint', '--rules', 'bogus'], 'bogus']
  ])('reports %j in one line', (args, message) => {
    const result = run(...args)
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/^error: /)
    expect(result.stderr).toContain(message)
    expect(result.stderr).not.toMatch(/\n\s+at /)
  })
})

it('names the required Node.js release instead of failing to parse', async () => {
  const version = Object.getOwnPropertyDescriptor(process.versions, 'node')!
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  try {
    Object.defineProperty(process.versions, 'node', { ...version, value: '18.20.8' })
    await import('../src/bin/index')
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('requires Node.js 24 or later'))
    expect(process.exitCode).toBe(1)
  } finally {
    Object.defineProperty(process.versions, 'node', version)
    stderr.mockRestore()
    process.exitCode = undefined
  }
  expect(runProgram).toBeTypeOf('function')
})
