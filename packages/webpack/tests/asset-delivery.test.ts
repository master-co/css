import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import webpack from 'webpack'
import Plugin from '../dist/index.js'
import GeneratedCSSAssetsPlugin from '../src/plugins/generated-css-assets'

let root = ''
let compiler: webpack.Compiler | undefined

function createCompiler(files: Record<string, string>, mode: 'static' | 'runtime', config: webpack.Configuration = {}) {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'master-webpack-assets-')))
  for (const [file, source] of Object.entries(files)) writeFileSync(join(root, file), source)
  compiler = webpack({
    mode: 'production', context: root, entry: './entry.js', devtool: false, optimization: { minimize: false },
    resolve: { tsconfig: false }, experiments: { css: true }, ...config,
    output: { path: join(root, 'out'), publicPath: './', ...config.output },
    plugins: [new Plugin({ mode, runtime: mode === 'runtime' }, root)]
  })!
}

async function run() {
  const stats = await new Promise<webpack.Stats>((resolve, reject) => compiler!.run((error, stats) => {
    if (error || !stats || stats.hasErrors()) reject(error || new Error(stats?.toString({ all: false, errors: true })))
    else resolve(stats)
  }))
  return stats.compilation.getAssets().map(({ name }) => name)
}

function readOutput(extension: string) {
  return readdirSync(join(root, 'out')).filter(file => file.endsWith(extension)).map(file => readFileSync(join(root, 'out', file), 'utf8')).join('\n')
}

afterEach(async () => {
  await new Promise<void>(resolve => compiler ? compiler.close(() => resolve()) : resolve())
  compiler = undefined
  rmSync(root, { recursive: true, force: true })
})

test.each(['static', 'runtime'] as const)('%s builds complete assets whose file names carry a query', async mode => {
  createCompiler({ 'entry.js': 'import "./entry.css"', 'entry.css': '@import "@master/css";@preserve native;.native{color:red}' }, mode, {
    output: { filename: '[name].js?v=[contenthash]', cssFilename: '[name].css?v=[contenthash]' }
  })
  const names = await run()
  expect(names.some(name => /\.css\?v=/.test(name))).toBe(true)
  expect(readOutput('.css')).toContain('.native')
  expect(readOutput('.css')).not.toContain('--slot')
  expect(readOutput('.js')).not.toContain('__MASTER_CSS_FINAL_EMITTED_GLOBALS__')
}, 60000)

test('emits only the manifests that a module of the compilation imports', async () => {
  const manifests = (names: string[]) => names.filter(name => name.includes('master-css-manifest'))
  createCompiler({ 'entry.js': 'console.log(1)', 'theme.css': '@import "@master/css";@theme{--color-brand:#123456}' }, 'runtime')
  const names = await run()
  expect(names.some(name => name.endsWith('.bin'))).toBe(true)
  expect(manifests(names)).toEqual([])

  writeFileSync(join(root, 'entry.js'), 'import manifest from "virtual:master-css-manifest";console.log(manifest)')
  const [first, ...others] = manifests(await run())
  expect(first).toMatch(/^master-css-manifest\.[a-f0-9]{8}\.json$/)
  expect(others).toEqual([])

  writeFileSync(join(root, 'theme.css'), '@import "@master/css";@theme{--color-brand:#654321}')
  const edited = manifests(await run())
  expect(edited).toHaveLength(1)
  expect(edited).not.toContain(first)
}, 60000)

test('development keeps the source map of authored CSS beside the generated CSS', async () => {
  const { sources } = webpack
  const slot = '#master-css-slot{--slot:0}'
  const assets: Record<string, webpack.sources.Source> = {
    'main.css': new sources.ConcatSource(`${slot}\n`, new sources.OriginalSource('.app{color:red}\n', 'webpack:///./app.css'), slot)
  }
  let replace: ((assets: Record<string, webpack.sources.Source>) => Promise<void>) | undefined
  class AsyncHook { tapPromise(_options: unknown, handler: typeof replace) { replace = handler } }
  const compilation = {
    errors: [], fileDependencies: new Set(), hooks: { processAssets: new AsyncHook() },
    getAsset: (name: string) => ({ source: assets[name] }),
    updateAsset: (name: string, source: webpack.sources.Source) => { assets[name] = source }
  }
  GeneratedCSSAssetsPlugin({ name: 'test', slotCSSRule: slot, createGeneratedCSSResult: async () => ({ css: '.generated{}\n.more{}' }) } as never).apply({
    options: { mode: 'development' }, webpack,
    hooks: { thisCompilation: { tap: (_name: string, callback: (value: typeof compilation) => void) => callback(compilation) } }
  } as never)
  await replace!(assets)
  expect(compilation.errors).toEqual([])
  expect(assets['main.css'].source()).toBe('.generated{}\n.more{}\n.app{color:red}\n')
  expect(assets['main.css'].map()).toMatchObject({ sources: ['webpack:///./app.css'], sourcesContent: ['.app{color:red}\n'] })
})
