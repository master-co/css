import { readFileSync } from 'node:fs'
import { discoverManifestEntries } from '@master/css-compiler/project'
import { inspectCSSSync } from '@master/css-compiler/node'

function declaresManifestEntry(file: string) {
  try {
    return inspectCSSSync(readFileSync(file, 'utf8')).hasMasterEntry
  } catch {
    return false
  }
}

/**
 * Whether an event for `file` changed the project's manifest entries. Discovery
 * walks the whole project, and hooks ask for every file event in every
 * environment. Only CSS files are entries, so discovery can change only when this
 * file declares an entry or a known entry stopped declaring one (including its deletion).
 */
export async function manifestEntriesChanged(file: string, entries: readonly string[], root?: string) {
  return file.endsWith('.css')
    && (declaresManifestEntry(file) || entries.some(entry => !declaresManifestEntry(entry)))
    && JSON.stringify(await discoverManifestEntries({ root })) !== JSON.stringify(entries)
}
