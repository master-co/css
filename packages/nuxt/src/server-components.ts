import { readFile } from 'node:fs/promises'
import type { createMasterCSSVitePlugin } from '@master/css-vite'
import type { Nuxt } from '@nuxt/schema'

type Plugin = ReturnType<typeof createMasterCSSVitePlugin>[number]
type ScanModule = (this: unknown, code: string, id: string) => Promise<unknown>

interface PluginContext {
  environment?: { config: { consumer?: string } }
  resolve(source: string, importer: string): Promise<{ id: string } | null>
}

const toComponentKey = (name: string) => name.replaceAll('-', '').toLowerCase().replace(/^lazy/, '')
const isProjectComponent = (file: string) => file.endsWith('.vue') && !file.includes('/node_modules/')

function getApps(nuxt: Nuxt) {
  const apps = Object.values(nuxt.apps)
  const components = apps.flatMap(app => app.components)
  return {
    files: new Map(components.map(component => [toComponentKey(component.pascalName), component.filePath])),
    serverFiles: [
      ...components.filter(component => component.mode === 'server' || component.island).map(component => component.filePath),
      ...apps.flatMap(app => app.pages ?? []).filter(page => page.mode === 'server').map(page => page.file)
    ].filter(file => file !== undefined)
  }
}

/**
 * Nuxt links the stylesheet of its client build, which never contains server
 * components and pages. Scan them there, with the components they render.
 */
export default function ServerComponentUsagePlugin(nuxt: Nuxt, plugins: readonly Plugin[]): Plugin {
  const scan = plugins.find(plugin => plugin.name === 'master-css:usage-graph')?.transform as ScanModule | undefined
  let scanned = new Set<string>()
  const scanServerComponents = async (context: PluginContext) => {
    if (!scan || context.environment?.config.consumer !== 'client') return
    const { files, serverFiles } = getApps(nuxt)
    const pending = new Set(serverFiles.filter(isProjectComponent))
    // Files added while iterating are visited too.
    for (const file of pending) {
      // Nuxt can still list a component that was just deleted.
      const source = await readFile(file, 'utf8').catch(() => undefined)
      if (source === undefined) continue
      await scan.call(context, source, file)
      for (const [, tag] of source.matchAll(/<([A-Za-z][\w-]*)/g)) {
        const component = files.get(toComponentKey(tag!))
        if (component && isProjectComponent(component)) pending.add(component)
      }
      for (const [, , specifier] of source.matchAll(/\bfrom\s*(['"])([^'"]+\.vue)\1/g)) {
        const resolved = await context.resolve(specifier!, file)
        if (resolved && isProjectComponent(resolved.id)) pending.add(resolved.id)
      }
    }
    scanned = pending
  }
  return {
    name: 'master-css:nuxt-server-components',
    async buildStart() {
      await scanServerComponents(this)
    },
    async watchChange(id, { event }) {
      if (event !== 'delete' && scanned.has(id)) await scanServerComponents(this)
    }
  }
}
