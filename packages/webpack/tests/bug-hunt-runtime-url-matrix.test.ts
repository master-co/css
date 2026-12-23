import { expect, test } from 'vitest'
import RuntimeHTMLAssetsPlugin from '../src/plugins/runtime-html-assets'
import RuntimeEntryPlugin from '../src/plugins/runtime-entry'

function injectRuntime(file: string, html: string, { publicPath = './', module = false } = {}) {
  const assets: Record<string, { source: () => string }> = {
    [file]: { source: () => html },
    'master-css-program.12345678.bin': { source: () => 'program' }
  }
  const handlers: ((values: typeof assets) => void)[] = []
  const compilation = {
    assets,
    outputOptions: { publicPath, module },
    entrypoints: new Map([['runtime', { getFiles: () => ['js/runtime.js'] }]]),
    modules: new Set([{
      resource: '/project/node_modules/.master-css/master-css-program.js',
      originalSource: () => ({ source: () => 'fetch(__webpack_public_path__ + "master-css-program.12345678.bin")' })
    }]),
    hooks: { processAssets: { tap: (_options: unknown, handler: typeof handlers[number]) => handlers.push(handler) } },
    updateAsset: (name: string, value: typeof assets[string]) => { assets[name] = value }
  }
  const compiler = {
    webpack: {
      Compilation: { PROCESS_ASSETS_STAGE_OPTIMIZE: 100, PROCESS_ASSETS_STAGE_REPORT: 500 },
      sources: { RawSource: class { constructor(private value: string) {} source() { return this.value } } }
    },
    hooks: { thisCompilation: { tap: (_name: string, callback: (value: typeof compilation) => void) => callback(compilation) } }
  }
  RuntimeHTMLAssetsPlugin({ name: 'test', runtimeEntryName: 'runtime', shouldPreloadRuntime: () => true } as never).apply(compiler as never)
  for (const handler of handlers) handler(assets)
  return assets[file].source()
}

test.each([
  { publicPath: './', prefix: '../../' },
  { publicPath: '', prefix: '../../' },
  { publicPath: 'auto', prefix: '../../' },
  { publicPath: 'files/', prefix: '../../files/' },
  { publicPath: '/static/', prefix: '/static/' },
  { publicPath: 'https://cdn.example.test/static/', prefix: 'https://cdn.example.test/static/' },
  { publicPath: '//cdn.example.test/static/', prefix: '//cdn.example.test/static/' }
])('BH-0017 emitted HTML resolves all asset types with $publicPath', ({ publicPath, prefix }) => {
  for (const module of [false, true]) {
    const html = injectRuntime('pages/deep/index.html', '<html><head></head><body></body></html>', { publicPath, module })
    for (const [attribute, file] of [['src', 'js/runtime.js'], ['href', 'js/runtime.js'], ['href', 'master-css-program.12345678.bin']]) {
      expect(html.split(`${attribute}="${prefix}${file}"`)).toHaveLength(2)
    }
    expect(html).toContain(module ? 'rel="modulepreload"' : 'rel="preload" as="script"')
    expect(html).toContain(module ? '<script type="module"' : '<script defer')
  }
})

test.each([
  { html: '<!doctype html><title>x</title><p>x</p>', before: '<!doctype html>', after: '<title>' },
  { html: '<!doctype html><html lang="en"><title>x</title>', before: '<html lang="en">', after: '<title>' },
  { html: '<!doctype html><html><head data-x="a>b"><title>x</title><body>x', before: '<head data-x="a>b">', after: '<title>' },
  { html: '<!doctype html><html><head><script>const page = "</head>"</script><!-- </head> --></head><body></body></html>', before: '<!-- </head> -->', after: '</head>' },
  { html: '<header>x</header>', before: '', after: '<header>' }
])('inserts the preloads into the head of $html', ({ html, before, after }) => {
  const output = injectRuntime('index.html', html)
  const links = output.match(/(?:<link [^>]*>)+/)![0]
  expect(links.match(/<link /g)).toHaveLength(2)
  expect(output).toContain(before + links + after)
  expect(output.replace(links, '').replace('<script defer src="./js/runtime.js"></script>', '')).toBe(html)
})

test('adds the runtime script before the body closes, not inside an inline script', () => {
  const body = '<body><script>const page = "</body>"</script>'
  expect(injectRuntime('index.html?v=1', `<html><head></head>${body}</body></html>`)).toContain(`${body}<script defer src="./js/runtime.js"></script></body></html>`)
})

test.each(['./', '', 'files/', 'auto', '/static/', 'https://cdn.example.test/', '//cdn.example.test/'])('BH-0017 runtime entry owns dependency resolution for %j', publicPath => {
  const entries: { name: string, publicPath?: string }[] = []
  const compiler = {
    context: '/project', options: { output: { publicPath } },
    webpack: { EntryPlugin: class {
      constructor(_root: string, _request: string, options: typeof entries[number]) { entries.push(options) }
      apply() {}
    } }
  }
  RuntimeEntryPlugin({ runtimeEntryName: 'runtime' } as never).apply(compiler as never)
  expect(entries).toEqual([{ name: 'runtime', ...(['./', '', 'files/'].includes(publicPath) ? { publicPath: 'auto' } : {}) }])
  expect(compiler.options.output.publicPath).toBe(publicPath)
})
