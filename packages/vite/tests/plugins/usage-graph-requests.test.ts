import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { build, normalizePath, resolveConfig, type InlineConfig, type Plugin } from 'vite'
import { afterEach, expect, test } from 'vitest'
import masterCSS from '../../src/core'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

function project(files: Record<string, string>) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'master-css-usage-requests-')))
  roots.push(root)
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), content)
  }
  return root
}

async function buildOutput(root: string, config: InlineConfig = {}) {
  const result = await build({ root, configFile: false, logLevel: 'silent', ...config, plugins: [masterCSS({ mode: 'static' }), config.plugins], build: { write: false, minify: false, ...config.build } })
  if (Array.isArray(result) || 'on' in result) throw new Error('Expected one output')
  return result.output
}

test('keeps the classes of an HTML entry whose inline script and style are separate requests', async () => {
  const root = project({
    'index.html': '<!doctype html><html><head><style>.native{color:red}</style></head><body><p class="fg-red-60 block"></p><script type="module">import "/style.css";document.body.className = "underline"</script></body></html>',
    'style.css': '@import "@master/css";'
  })
  const css = (await buildOutput(root)).flatMap(item => item.type === 'asset' && item.fileName.endsWith('.css') ? String(item.source) : []).join('\n')
  for (const className of ['fg-red-60', 'block', 'underline']) expect(css).toContain(`.${className}`)
})

test('keeps the classes of a module that is also requested in parts', async () => {
  // Route splitting plugins serve parts of one file under queries.
  const split: Plugin = {
    name: 'split',
    enforce: 'pre',
    load(id) {
      if (id.endsWith('/route.js?part=component')) return 'export default "underline"'
    }
  }
  const root = project({
    'index.html': '<!doctype html><script type="module" src="/main.js"></script>',
    'main.js': 'import "./style.css";import name from "./route.js";import part from "./route.js?part=component";document.body.className = name + part',
    'route.js': 'export default "block fg-red-60"',
    'style.css': '@import "@master/css";'
  })
  const css = (await buildOutput(root, { plugins: [split] })).flatMap(item => item.type === 'asset' && item.fileName.endsWith('.css') ? String(item.source) : []).join('\n')
  for (const className of ['fg-red-60', 'block', 'underline']) expect(css).toContain(`.${className}`)
})

test('generates class rules for inline CSS of a server build', async () => {
  const root = project({
    'entry.js': 'import css from "./style.css?inline";export const html = `<style>${css}</style><p class="fg-red-60 block"></p>`',
    'style.css': '@import "@master/css";'
  })
  const chunk = (await buildOutput(root, { build: { ssr: join(root, 'entry.js') } })).find(item => item.type === 'chunk')
  const code = chunk?.type === 'chunk' ? chunk.code : ''
  for (const className of ['fg-red-60', 'block']) expect(code).toContain(`.${className}`)
})

test('reconciles the scanned files after an ignore change when a plugin serves a module without a file', async () => {
  const root = project({ '.gitignore': 'ignored\n', 'a.jsx': '<a className="block"/>', 'style.css': '@import "@master/css";' })
  const config = await resolveConfig({ root, configFile: false, logLevel: 'silent', plugins: masterCSS({ mode: 'static' }) }, 'serve')
  const plugin = config.plugins.find(plugin => plugin.name === 'master-css:usage-graph') as any
  const host = { addWatchFile() {} }
  const file = normalizePath(join(root, 'a.jsx')), ignore = normalizePath(join(root, '.gitignore'))
  try {
    await plugin.transform.call(host, 'export default <svg className="underline"/>', '~icons/mdi/home.jsx')
    await plugin.transform.call(host, '<a className="block"/>', file)
    writeFileSync(file, '<a className="block fg-red-60"/>')
    writeFileSync(ignore, 'other\n')
    await expect(plugin.watchChange.call(host, ignore, { event: 'update' })).resolves.toBeUndefined()
  } finally {
    for (const plugin of config.plugins) if (plugin.name === 'master-css:scanner' && typeof plugin.closeBundle === 'function') await plugin.closeBundle.call(host as never)
  }
})
