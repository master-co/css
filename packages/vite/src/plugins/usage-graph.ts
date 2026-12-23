import { readFile } from 'node:fs/promises'
import type { Plugin, ViteDevServer } from 'vite'
import type { MasterCSSVitePluginContext } from '../core'
import type { ResolvedMasterCSSVitePluginOptions } from '../options'
import { getScanner } from '../utils/scanner-context'

export interface UsageGraphPluginAPI {
  /**
   * Classes used by the server environments built so far. Adapters set it when
   * the host keeps one stylesheet file for the environments of a build, so the
   * environment built last also generates the classes of the earlier ones.
   */
  serverClassNames?: Set<string>
}

export default function UsageGraphPlugin(_options: ResolvedMasterCSSVitePluginOptions, context: MasterCSSVitePluginContext, api: UsageGraphPluginAPI = {}): Plugin {
  // Requests of one file can carry different module contents, such as the scripts
  // Vite extracts from HTML, so each request keeps its own extraction.
  const sources = new Map<string, Set<string>>()
  const closedEnvironments = new WeakSet<object>()
  let watcher: ViteDevServer['watcher'] | undefined
  return {
    name: 'master-css:usage-graph',
    enforce: 'pre',
    api,
    configureServer(server) { watcher = server.watcher },
    async buildStart() {
      if (this.environment) closedEnvironments.delete(this.environment)
      if (api.serverClassNames?.size && this.environment?.config.consumer === 'server') {
        await getScanner(context).reconcileSources('master-css:server-environments', [{ source: 'server-environments', content: '', candidates: [...api.serverClassNames] }])
      }
    },
    generateBundle() {
      if (!api.serverClassNames || this.environment?.config.consumer !== 'server') return
      const { validClasses, usedNativeClasses } = getScanner(context)
      for (const className of [...validClasses, ...usedNativeClasses]) api.serverClassNames.add(className)
    },
    closeBundle() {
      if (this.environment) closedEnvironments.add(this.environment)
    },
    async transform(code, id) {
      if (id.startsWith('\0')) return
      // A framework can still use a closed SSR child compiler to inspect route exports.
      // The transform may proceed, but its disposed scanner no longer owns any CSS output.
      if (this.environment && closedEnvironments.has(this.environment)) return
      const file = id.split('?')[0]
      // Framework plugins compile these in load; scan the authored file once.
      if (/\.(?:mdx?|vue|svelte|astro)$/.test(file)) {
        if (file !== id) return
        code = await readFile(file, 'utf8')
      }
      const requests = sources.get(file) ?? new Set()
      sources.set(file, requests.add(id))
      const scanner = getScanner(context)
      if (scanner.isModuleAllowed(id)) await scanner.scanModule(id, code)
      else scanner.removeSource(id)
      for (const dependency of scanner.sourcePolicyDependencies) {
        // Dev transform watch files become import-analysis edges in Vite. Ignore
        // files are filesystem policy, including paths that don't exist yet.
        if (watcher) watcher.add(dependency)
        else this.addWatchFile(dependency)
      }
    },
    async watchChange(id, { event }) {
      const scanner = getScanner(context)
      if (event === 'delete') {
        const file = id.split('?')[0]
        for (const source of [file, ...sources.get(file) ?? []]) scanner.removeSource(source)
        sources.delete(file)
      }
      if (scanner.sourcePolicyDependencies.includes(id)) {
        for (const [file, requests] of sources) {
          if (!scanner.isModuleAllowed(file)) {
            for (const source of requests) scanner.removeSource(source)
            continue
          }
          let code: string
          try {
            code = await readFile(file, 'utf8')
          } catch (error) {
            // Another plugin serves this module without a file; its last scan stands.
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
            throw error
          }
          for (const source of requests) await scanner.scanModule(source, code)
        }
      }
    },
    transformIndexHtml: {
      order: 'pre',
      handler: async (html, { filename, server }) => {
        if (server) return
        await getScanner(context).scanModule(filename, html)
      }
    }
  }
}
