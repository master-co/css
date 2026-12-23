import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'

export const defaultBuildManifest = Object.freeze(
  defaultManifestJSON as unknown as MasterCSSManifest
)

/**
 * Matches the text of every stylesheet the compiler accepts as a project entry.
 * Text alone cannot rule out a comment or string, so a loader that this pattern
 * selects must still ask the compiler.
 */
export function createManifestEntryPattern() {
  return /@import(?:\s|\/\*[\s\S]*?\*\/)*(?:(['"])@master\/css\1|url\(\s*(['"]?)@master\/css\2\s*\))/i
}

export function cleanManifestStylesheetRequest(id: string) {
  return id.replace(/[?#].*$/, '')
}

export function isManifestStylesheetRequest(id: string) {
  return cleanManifestStylesheetRequest(id).endsWith('.css')
}
