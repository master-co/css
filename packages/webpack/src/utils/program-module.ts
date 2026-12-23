import { VIRTUAL_MODULE_DIR } from '@master/css-internal/node'
import { VIRTUAL_MANIFEST_FILE } from '@master/css-internal/manifest-module'
import { PROGRAM_ASSET_FILE } from '@master/css-internal/program-module'

const VIRTUAL_PROGRAM_FILE = 'master-css-program.js'
const VIRTUAL_CSS_PROGRAM_SUFFIX = '.program.js'
const VIRTUAL_CSS_MANIFEST_SUFFIX = '.manifest.js'
const PROGRAM_ASSET_EXTENSION = '.bin'
const PROGRAM_ASSET_BASENAME = PROGRAM_ASSET_FILE.slice(0, -PROGRAM_ASSET_EXTENSION.length)
const PROGRAM_ASSET_REFERENCE = new RegExp(String.raw`${PROGRAM_ASSET_BASENAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\.[a-f0-9]{8}\.bin`, 'g')

interface ProgramSourceModule {
  resource?: string
  /** Scope hoisting removes a concatenation root from the compilation but keeps it here. */
  modules?: readonly ProgramSourceModule[]
  originalSource?: () => { source(): unknown } | null | undefined
}

function toVirtualModuleName(resource: string) {
  const normalized = resource.replace(/\\/g, '/')
  const index = normalized.lastIndexOf(`/${VIRTUAL_MODULE_DIR}/`)
  return index === -1 ? undefined : normalized.slice(index + VIRTUAL_MODULE_DIR.length + 2)
}

/** The source of every Master CSS virtual module of a compilation. */
function* readVirtualModules(modules: Iterable<unknown> | undefined): Generator<{ name: string, source: string }> {
  for (const module of (modules ?? []) as Iterable<ProgramSourceModule>) {
    yield* readVirtualModules(module.modules)
    const name = module.resource && toVirtualModuleName(module.resource)
    if (name) yield { name, source: String(module.originalSource?.()?.source() ?? '') }
  }
}

/** Whether a manifest module of the compilation fetches this asset; a superseded or unused manifest is not emitted. */
export function createManifestAssetFilter(modules: Iterable<unknown> | undefined) {
  const sources = [...readVirtualModules(modules)]
    .filter(({ name }) => name === VIRTUAL_MANIFEST_FILE || name.endsWith(VIRTUAL_CSS_MANIFEST_SUFFIX))
    .map(({ source }) => source)
  return (assetFileName: string) => sources.some(source => source.includes(assetFileName))
}

/**
 * The program assets that the program modules of a compilation fetch. Emitting
 * only these follows the module graph, so a detached or superseded program is
 * neither emitted nor preloaded.
 */
export function collectProgramAssetReferences(modules: Iterable<unknown> | undefined) {
  const fileNames = new Set<string>()
  let defaultFileName: string | undefined
  for (const { name, source } of readVirtualModules(modules)) {
    if (name !== VIRTUAL_PROGRAM_FILE && !name.endsWith(VIRTUAL_CSS_PROGRAM_SUFFIX)) continue
    for (const [fileName] of source.matchAll(PROGRAM_ASSET_REFERENCE)) {
      fileNames.add(fileName)
      if (name === VIRTUAL_PROGRAM_FILE) defaultFileName = fileName
    }
  }
  return { defaultFileName, fileNames }
}
