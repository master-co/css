import type { Plugin } from 'vite'
import type { MasterCSSVitePluginContext } from '../core'
import { RESOLVED_VIRTUAL_CLASS_HEADS_ID, RESOLVED_VIRTUAL_MANIFEST_ID, RESOLVED_VIRTUAL_PROGRAM_ID } from '../common'
import { manifestEntriesChanged } from '../utils/manifest-entries'

/**
 * Refresh what the manifest compiles into when a stylesheet becomes or stops being a
 * project entry. Edits of known dependencies reach them through their own hooks;
 * a new entry is no dependency yet, and those hooks never see created or deleted files.
 */
export default function ManifestEntriesPlugin(context: MasterCSSVitePluginContext): Plugin {
  return {
    name: 'master-css:manifest-entries',
    enforce: 'pre',
    apply: 'serve',
    async hotUpdate({ file, modules }) {
      const { moduleGraph, name } = this.environment
      if (name === 'client') await context.refreshPrerenderEntries?.(file)
      const affected = [RESOLVED_VIRTUAL_MANIFEST_ID, RESOLVED_VIRTUAL_PROGRAM_ID, RESOLVED_VIRTUAL_CLASS_HEADS_ID]
        .map(id => moduleGraph.getModuleById(id))
        .filter(module => module !== undefined)
      // The next load of any of them records the entries it found.
      if (!affected.length || !await manifestEntriesChanged(file, context.manifestEntries ?? [], context.config?.root)) return
      for (const module of affected) moduleGraph.invalidateModule(module)
      return [...new Set([...modules, ...affected])]
    }
  }
}
