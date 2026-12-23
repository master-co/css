import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, test } from 'vitest'
import loader from '../src/stylesheet-loader'
import { readStylesheetText } from './helpers/stylesheet-output'

const require = createRequire(new URL('../../vite/package.json', import.meta.url))
const sassFile = createRequire(require.resolve('vite')).resolve('sass')
async function fixture(run: (root: string) => Promise<void>) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'next-raw-sass-')))
  try {
    mkdirSync(join(root, 'parts'));mkdirSync(join(root, 'node_modules'))
    symlinkSync(dirname(sassFile), join(root, 'node_modules/sass'), 'dir')
    writeFileSync(join(root, 'master.css'), "@import url(\"@master/css\");")
    await run(root)
  } finally { rmSync(root, { recursive: true, force: true }) }
}
function compile(root: string, file: string, source: string, dependencies: string[], sassOptions?: Record<string, unknown>, getResolve?: NonNullable<ThisParameterType<typeof loader>['getResolve']>) {
  return new Promise<string>((resolve, reject) => loader.call({
    getResolve,
    resourcePath: file, rootContext: root, getOptions: () => ({ sassOptions }), addDependency: file => dependencies.push(file),
    async: () => (error: Error | null, output?: string) => error ? reject(error) : resolve(readStylesheetText(file, output!))
  }, source))
}
for (const syntax of ['scss', 'sass']) test(`Next raw ${syntax} retains partial reference and edit dependencies`, async () => {
  await fixture(async root => {
    const file = join(root, 'card.module.' + syntax), partial = join(root, 'parts/_rules.scss'), token = join(root, 'parts/tokens.css')
    writeFileSync(partial, "@reference \"./tokens.css\";.card{@media all {padding:var(--paint-padding);}}")
    writeFileSync(token, `@theme {--paint-padding:2rem}
`)
    writeFileSync(join(root, 'tokens.css'), `@theme {--paint-padding:99rem}
`)
    const source = syntax === 'sass' ? '@use "parts/rules"\n' : '@use "parts/rules";', dependencies: string[] = []
    expect(await compile(root, file, source, dependencies)).toContain('--paint-padding:2rem')
    expect(dependencies).toEqual(expect.arrayContaining([file, partial, token]))
    writeFileSync(token, `@theme {--paint-padding:4rem}
`)
    expect(await compile(root, file, source, [])).toContain('--paint-padding:4rem')
  })
})
test('Next raw Sass uses configured implementation, load paths and additional data', async () => {
  await fixture(async root => {
    writeFileSync(join(root, 'parts/_tokens.scss'), '$space:3rem;')
    const css = await compile(root, join(root, 'card.module.scss'), "@use \"tokens\";@reference \"./master.css\";.card{@media all {padding:#{tokens.$space};}margin:$extra}", [], {
      implementation: sassFile, loadPaths: [join(root, 'parts')], additionalData: '$extra:4rem;', style: 'compressed'
    })
    expect(css).toMatch(/padding:\s*3rem/)
    expect(css).toMatch(/margin:\s*4rem/)
  })
})
test('Next raw Sass uses sass-embedded when the project installs only that', async () => {
  await fixture(async root => {
    renameSync(join(root, 'node_modules/sass'), join(root, 'node_modules/sass-embedded'))
    expect(await compile(root, join(root, 'card.module.scss'), '$gap: 7rem;.card{padding:$gap}', [], {})).toMatch(/padding:\s*7rem/)
  })
})
test.each([
  '@use "kit/mixins" as kit;', '@use "~kit/mixins" as kit;', '@use "pkg:kit/mixins" as kit;', '@use "kit" as kit;', '@use "~kit" as kit;', '@import "kit/mixins";'
])('Next raw Sass resolves package imports with the host resolver: %s', async statement => {
  await fixture(async root => {
    const kit = join(root, 'node_modules/kit')
    mkdirSync(join(kit, 'scss/nested'), { recursive: true })
    writeFileSync(join(kit, 'package.json'), '{"name":"kit","sass":"_mixins.scss"}')
    writeFileSync(join(kit, '_mixins.scss'), '@import "scss/values";')
    writeFileSync(join(kit, 'scss/_values.scss'), '$gap: 7rem;')
    const { create } = createRequire(require.resolve('webpack'))('enhanced-resolve') as { create(options: object): (context: string, request: string, callback: (error: Error | null, file: string) => void) => void }
    const getResolve = (options: Record<string, unknown>) => {
      // Webpack replaces `...` with its defaults; none of them matter here.
      const { dependencyType: _, ...own } = Object.fromEntries(Object.entries(options).map(([name, value]) => [name, Array.isArray(value) ? value.filter(item => item !== '...') : value]))
      const resolve = create(own)
      return (context: string, request: string) => new Promise<string>((settle, reject) => resolve(context, request, (error, file) => error ? reject(error) : settle(file)))
    }
    const dependencies: string[] = [], file = join(root, 'card.module.scss')
    const value = statement.startsWith('@import') ? '$gap' : 'kit.$gap'
    const css = await compile(root, file, `${statement}@reference "./master.css";.card{@media all {padding:${value};}}`, dependencies, { quietDeps: true }, getResolve)
    expect(css).toMatch(/padding:\s*7rem/)
    expect(dependencies).toEqual(expect.arrayContaining([join(kit, '_mixins.scss'), join(kit, 'scss/_values.scss')]))
    await expect(compile(root, file, '@use "missing/mixins";', [], {}, getResolve)).rejects.toThrow("Can't find stylesheet to import")
  })
})
test('Next registers missing mapped CSS reference before error and recovers on creation', async () => {
  await fixture(async root => {
    const file = join(root, 'card.module.scss'), missing = join(root, 'parts/missing.css'), dependencies: string[] = []
    writeFileSync(join(root, 'parts/_rules.scss'), "@reference \"./missing.css\";.card{@media all {padding:var(--paint-padding);}}")
    await expect(compile(root, file, '@use "parts/rules";', dependencies)).rejects.toThrow()
    expect(dependencies).toContain(missing)
    writeFileSync(missing, `@theme {--paint-padding:5rem}
`)
    expect(await compile(root, file, '@use "parts/rules";', [])).toContain('--paint-padding:5rem')
  })
})
test('Next reports an invalid directive in the original Sass partial', async () => {
  await fixture(async root => {
    const file = join(root, 'card.module.scss'), partial = join(root, 'parts/_rules.scss')
    writeFileSync(partial, '/* original */\n.card{@contents;}')
    await expect(compile(root, file, '@use "parts/rules";', [])).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ source: partial, range: { start: expect.objectContaining({ line: 1 }), end: expect.objectContaining({ line: 1 }) } })] })
  })
})
test('Next watches a Sass partial that throws before loadedUrls are returned', async () => {
  await fixture(async root => {
    const file = join(root, 'card.module.scss'), partial = join(root, 'parts/_rules.scss'), dependencies: string[] = []
    writeFileSync(partial, '.card{padding:$missing}')
    await expect(compile(root, file, '@use "parts/rules";', dependencies)).rejects.toThrow('Undefined variable')
    expect(dependencies).toContain(partial)
    writeFileSync(partial, '.card{padding:2rem}')
    expect(await compile(root, file, '@use "parts/rules";', [])).toMatch(/padding:\s*2rem/)
  })
})
