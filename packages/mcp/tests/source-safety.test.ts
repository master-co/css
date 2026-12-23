import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { traceClass } from '../src/classes'
import { compareCSS } from '../src/compare'
import MasterCSSMCPContext from '../src/context'
import { previewDirectiveFormat } from '../src/format'
import { lintProject, previewLintFixes } from '../src/lint'
import { queryManifest } from '../src/manifest-query'
import { isContained } from '../src/paths'
import { withPreviewWriteLock } from '../src/preview-write-lock'
import { previewGeneratedCSS, resolveSourceFiles, scanProject } from '../src/scan'

vi.mock('node:os', { spy: true })

const temporaryRoot = realpathSync.native(tmpdir())
let root: string
let context: MasterCSSMCPContext
const write = (file: string, content: string | Buffer) => {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), content)
}
const latin1 = (text: string) => Buffer.from(text, 'latin1')

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(temporaryRoot, 'master-css-mcp-source-')))
  context = new MasterCSSMCPContext({ root })
})
afterEach(() => {
  vi.mocked(tmpdir).mockReset()
  vi.mocked(userInfo).mockReset()
  context.dispose()
  rmSync(root, { recursive: true, force: true })
})

describe('source selection', () => {
  it('reads dot directories and paths that hold glob characters', async () => {
    write('.vitepress/theme/L.vue', '<template><p class="block"></p></template>')
    write('app/(shop)/[...rest]/page.html', '<p class="block"></p>')
    write('app/s/page.html', '<p class="block"></p>')
    expect(await resolveSourceFiles(context)).toContain(join(root, '.vitepress/theme/L.vue'))
    expect(await resolveSourceFiles(context, ['app/(shop)/[...rest]/page.html'])).toEqual([join(root, 'app/(shop)/[...rest]/page.html')])
    expect((await lintProject(context, { context: 'preset' })).coverage.checkedFiles).toHaveLength(3)
  })

  it('treats a directory whose name starts with two dots as part of the workspace', async () => {
    expect(isContained('/a', '/a')).toBe(true)
    expect(isContained('/a', '/a/..data/x')).toBe(true)
    expect(isContained('/a', '/b')).toBe(false)
    expect(isContained('/a/b', '/a')).toBe(false)
    write('..data/x.html', '<p class="block"></p>')
    const report = await scanProject(context, { context: 'preset', includeCss: true })
    expect(report.css.text).toContain('.block{')
  })
})

describe('previews', () => {
  it('offers no stylesheet when the project scan failed', async () => {
    write('a.html', '<p class="block"></p>')
    write('b.js', 'const a = `unterminated')
    write('dist.css', '.last-good{}')
    await expect(previewGeneratedCSS(context, { context: 'preset', outputPath: 'dist.css' })).rejects.toMatchObject({
      code: 'GENERATED_CSS_UNAVAILABLE',
      diagnostics: [expect.objectContaining({ severity: 'error' })]
    })
    // The same failure explains why a class of that project has no CSS.
    const trace = await traceClass(context, { context: 'preset', className: 'hidden' })
    expect(trace).toMatchObject({ status: 'missing', diagnostics: [expect.objectContaining({ severity: 'error' })], summary: { diagnostics: 1 } })
  })

  it('refuses to replace an authored stylesheet of the project', async () => {
    write('app.css', '@import "@master/css";')
    write('a.html', '<p class="block"></p>')
    await expect(previewGeneratedCSS(context, { outputPath: 'app.css' })).rejects.toThrow('Refusing to overwrite')
  })

  it('creates the missing directories of an output path', async () => {
    write('a.html', '<p class="block"></p>')
    const { outputPath, preview } = await previewGeneratedCSS(context, { context: 'preset', outputPath: 'dist/css/out.css' })
    expect(outputPath).toBe(join(root, 'dist/css/out.css'))
    await context.applyPreview(preview.confirmToken!)
    expect(readFileSync(outputPath, 'utf8')).toContain('.block{')
  })

  it('reports a file that is not UTF-8 instead of rewriting its bytes', async () => {
    write('latin.html', latin1('<p class="p-md flex">café</p>'))
    write('latin.css', latin1('/* café */\n@safelist "block   inline";'))
    write('utf8.css', '@safelist "block   inline";')
    const lint = await previewLintFixes(context, { context: 'preset', patterns: ['latin.html'] })
    const format = await previewDirectiveFormat(context, { context: 'preset', patterns: ['*.css'] })
    expect(lint.preview.changes).toEqual([])
    expect(lint.diagnostics).toEqual([expect.objectContaining({ code: 'SOURCE_NOT_UTF8', source: join(root, 'latin.html') })])
    expect(format.preview!.changes.map(change => change.filePath)).toEqual([join(root, 'utf8.css')])
    expect(format.diagnostics).toEqual([expect.objectContaining({ code: 'SOURCE_NOT_UTF8', source: join(root, 'latin.css') })])
  })

  it('compares the bytes of a file, not their lossy text', async () => {
    write('out.css', latin1('/* é */'))
    const preview = await context.createPreview([{ filePath: 'out.css', afterText: '.a{}' }])
    write('out.css', latin1('/* è */'))
    await expect(context.applyPreview(preview.confirmToken!)).rejects.toThrow('changed')
    const next = await context.createPreview([{ filePath: 'out.css', afterText: '.a{}' }])
    expect(next.summary).toEqual({ files: 1, bytesBefore: 7, bytesAfter: 4 })
    await context.applyPreview(next.confirmToken!)
    expect(readFileSync(join(root, 'out.css'), 'utf8')).toBe('.a{}')
  })

  it('releases expired previews', async () => {
    const stored = (context as unknown as { previews: Map<string, unknown> }).previews
    await context.createPreview([{ filePath: 'a.css', afterText: 'a' }], -1)
    expect(stored.size).toBe(1)
    await context.createPreview([{ filePath: 'b.css', afterText: 'b' }])
    expect(stored.size).toBe(1)
  })

  it('locks in the temporary directory when the account has no writable home', async () => {
    const home = join(root, 'home')
    write('home', 'a file, so the cache directory cannot be created')
    const temporary = join(root, 'tmp')
    mkdirSync(temporary)
    vi.mocked(userInfo).mockReturnValue({ homedir: home, uid: 1234, gid: 1234, username: 'ci', shell: null } as ReturnType<typeof userInfo>)
    vi.mocked(tmpdir).mockReturnValue(temporary)
    await expect(withPreviewWriteLock(async () => 'done')).resolves.toBe('done')
    vi.mocked(userInfo).mockImplementation(() => { throw new Error('uv_os_get_passwd returned ENOENT') })
    await expect(withPreviewWriteLock(async () => 'done')).resolves.toBe('done')
  })
})

describe('reports', () => {
  it('compares rules rather than the text around them', async () => {
    const result = await compareCSS(context, { context: 'preset', beforeClassList: 'flex', afterClassList: 'block flex (content:\'}\')@sm' })
    if (!('rules' in result)) throw new Error('Expected a class comparison.')
    expect(result.rules!.removed).toEqual([])
    expect(result.rules!.added).toContain('.block{display:block}')
    expect(result.rules!.added.filter(rule => rule.includes('content'))).toHaveLength(1)
    expect(result.rules!.added.every(rule => !rule.startsWith('@layer'))).toBe(true)
    expect(result.summary!.addedRules).toBe(2)
  })

  it('finds no media or container alias in a token namespace', async () => {
    const all = await queryManifest(context, { context: 'preset', limit: 500 })
    expect(all.summary.customMedia).toBeGreaterThan(0)
    const color = await queryManifest(context, { context: 'preset', namespace: 'color', limit: 500 })
    expect(color.summary).toMatchObject({ customMedia: 0, customContainers: 0 })
    expect(color.summary.tokens).toBeGreaterThan(0)
    expect((await queryManifest(context, { context: 'preset', namespace: 'nope' })).summary.total).toBe(0)
  })
})
