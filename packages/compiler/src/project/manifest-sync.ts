import {
  MASTER_CSS_DIAGNOSTIC_VERSION,
  type MasterCSSDiagnostic
} from '@master/css-schema'
import { resolve } from 'node:path'
import { assertProjectEntries, findCSSManifestEntryFilesSync } from './entries'
import type {
  MasterCSSProjectCompileOptions,
  MasterCSSProjectDiscoveryOptions,
  MasterCSSProjectLoadOptions,
  MasterCSSProjectResult
} from './options'
import { loadBindingProjectManifest } from './binding-project'

export type {
  MasterCSSProjectCompileOptions,
  MasterCSSProjectDiscoveryOptions,
  MasterCSSProjectLoadOptions,
  MasterCSSProjectResult,
  MasterCSSProjectSourceGraph
} from './options'

function warningDiagnostic(message: string): MasterCSSDiagnostic {
  return Object.freeze({
    version: MASTER_CSS_DIAGNOSTIC_VERSION,
    code: 'PROJECT_WARNING',
    domain: 'project',
    severity: 'warning',
    message
  })
}

function immutableProjectResult(
  result: ReturnType<typeof loadBindingProjectManifest>,
  onDiagnostic: MasterCSSProjectLoadOptions['onDiagnostic']
): MasterCSSProjectResult {
  const diagnostics = Object.freeze(result.warnings.map(warningDiagnostic))
  for (const diagnostic of diagnostics) onDiagnostic?.(diagnostic)
  return Object.freeze({
    manifest: Object.freeze(result.manifest),
    nativeClassNames: Object.freeze([...result.nativeClassNames]),
    entries: Object.freeze([...result.entries]),
    dependencies: Object.freeze([...result.dependencies]),
    diagnostics,
    ...(result.sourceGraph ? { sourceGraph: result.sourceGraph } : {})
  })
}

export function discoverManifestEntriesSync(
  options: Omit<MasterCSSProjectDiscoveryOptions, 'signal'> = {}
): readonly string[] {
  return Object.freeze(findCSSManifestEntryFilesSync(resolve(options.root ?? process.cwd())))
}

export function loadProjectManifestSync(
  options: Omit<MasterCSSProjectLoadOptions, 'signal'>
): MasterCSSProjectResult {
  assertProjectEntries(options.entries)
  return immutableProjectResult(loadBindingProjectManifest(
    resolve(options.root ?? process.cwd()),
    options.baseManifest,
    options.entries,
    options.onDependency,
    options.includeSourceGraph
  ), options.onDiagnostic)
}

export function compileProjectManifestSync(
  options: Omit<MasterCSSProjectCompileOptions, 'signal'>
): MasterCSSProjectResult {
  return loadProjectManifestSync(options)
}
