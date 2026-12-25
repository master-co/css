import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, type ResolvedConfig } from 'vite'
import { expect, test, vi } from 'vitest'
import masterCSS, { type MasterCSSVitePluginContext } from '../../src/core'
import BuildStylesheetRecoveryPlugin from '../../src/plugins/build-stylesheet-recovery'
import { withStylesheetDependencies } from '../../src/utils/failed-stylesheet-dependencies'
import { watchDeadline } from '../watch-deadline-helper'

function files(directory: string): string[] {
  try { return readdirSync(directory, { recursive: true }).map(String).filter(name => name.endsWith('invalidate')) } catch { return [] }
}
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'master-build-recovery-ownership-'))), cacheDir = join(root, '.vite')
  return { root, cacheDir, close() { rmSync(root, { recursive: true, force: true }) } }
}

test('a configuration error leaves recovery files for the next run to reclaim', async () => {
  const f = fixture()
  const failed = () => expect(build({ root: f.root, cacheDir: f.cacheDir, configFile: false, logLevel: 'silent', build: { watch: {} },
    plugins: [masterCSS({ mode: 'static', runtime: false }), { name: 'config-failure', configResolved() { throw new Error('intentional config error') } }]
  })).rejects.toThrow('intentional config error')
  try {
    // No hook runs after the failure, so configuration's material outlives the
    // run; allocating again reclaims it instead of leaving a second copy.
    await failed()
    expect(files(f.cacheDir)).toHaveLength(1)
    await failed()
    expect(files(f.cacheDir)).toHaveLength(1)
  } finally { f.close() }
})

test('closing one build owner preserves recovery for another already started owner', async () => {
  const f = fixture(), first = {}, second = {}
  const config = { command: 'build', cacheDir: f.cacheDir, build: { watch: {} } } as ResolvedConfig
  const context: MasterCSSVitePluginContext = { config }, plugin = BuildStylesheetRecoveryPlugin(context)
  const hook = (name: 'configResolved' | 'buildStart' | 'closeWatcher', host: object, ...args: unknown[]) => {
    const value = plugin[name]
    const handler = typeof value === 'function' ? value : value && 'handler' in value ? value.handler : undefined
    return (handler as ((...args: unknown[]) => unknown) | undefined)?.apply(host, args)
  }
  const failing = async (environment: object) => {
    await expect(withStylesheetDependencies(context, { environment, addWatchFile() {} }, join(f.root, 'style.css'), async dependency => {
      dependency(join(f.root, 'missing.css'));throw new Error('missing reference')
    })).rejects.toThrow('missing reference')
  }
  try {
    await hook('configResolved', {}, config)
    await hook('buildStart', { environment: first })
    await hook('buildStart', { environment: second })
    await failing(first)
    expect(files(f.cacheDir)).toHaveLength(1)
    await hook('closeWatcher', { environment: first })
    await failing(second)
    expect(files(f.cacheDir)).toHaveLength(1)
    await hook('closeWatcher', { environment: second })
    expect(files(f.cacheDir)).toEqual([])
  } finally { await hook('closeWatcher', { environment: first });await hook('closeWatcher', { environment: second });f.close() }
})

test('a recovery signal the build host missed is repeated until the next build starts', async () => {
  const f = fixture(), environment = {}, dependency = join(f.root, 'missing.css')
  const config = { command: 'build', cacheDir: f.cacheDir, build: { watch: {} } } as ResolvedConfig
  const context: MasterCSSVitePluginContext = { config }, plugin = BuildStylesheetRecoveryPlugin(context)
  const hook = (name: 'configResolved' | 'buildStart' | 'closeWatcher', ...args: unknown[]) => (plugin[name] as (...args: unknown[]) => unknown).apply({ environment }, args)
  const signal = () => readFileSync(join(f.cacheDir, files(f.cacheDir)[0]), 'utf8')
  const next = async (previous: string) => {
    await vi.waitFor(() => expect(signal()).not.toBe(previous), { timeout: watchDeadline })
    return signal()
  }
  try {
    await hook('configResolved', config)
    await hook('buildStart')
    await expect(withStylesheetDependencies(context, { environment, addWatchFile() {} }, join(f.root, 'style.css'), async onDependency => {
      onDependency(dependency);throw new Error('missing reference')
    })).rejects.toThrow('missing reference')
    const pending = signal()
    writeFileSync(dependency, '')
    // Nothing starts a build, as when the host took its file state after the first write.
    await next(await next(pending))
    await hook('buildStart')
    const answered = signal()
    await new Promise(resolve => setTimeout(resolve, 1500))
    expect(signal()).toBe(answered)
  } finally { await hook('closeWatcher');f.close() }
})

test('independent plugin configurations sharing a cache directory release only their own files', async () => {
  const f = fixture(), roots = [join(f.root, 'first'), join(f.root, 'second')], watchers: { close(): Promise<void> }[] = []
  const plugins = masterCSS({ mode: 'static', runtime: false })
  try {
    for (const root of roots) {
      mkdirSync(root)
      writeFileSync(join(root, 'style.css'), "@reference \"./missing.css\";.target{@media all {padding:var(--paint-padding);background-image:var(--paint-background-image);}}")
      writeFileSync(join(root, 'entry.js'), 'import "./style.css"')
      const watcher = await build({ root, cacheDir: f.cacheDir, configFile: false, logLevel: 'silent', plugins, build: { watch: {}, rolldownOptions: { input: join(root, 'entry.js') } } })
      if (!('on' in watcher)) throw new Error('Expected watcher')
      watchers.push(watcher)
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Initial build timeout')), watchDeadline)
        watcher.on('event', event => { if (event.code === 'ERROR') { clearTimeout(timeout);resolve() } })
      })
    }
    expect(files(f.cacheDir)).toHaveLength(2)
    await watchers[0].close()
    expect(files(f.cacheDir)).toHaveLength(1)
    await watchers[1].close()
    expect(files(f.cacheDir)).toEqual([])
  } finally { await Promise.all(watchers.map(watcher => watcher.close()));f.close() }
})
