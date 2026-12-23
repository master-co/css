import type {
  MasterCSSManifest,
  MasterCSSMixinDefinition,
  MasterCSSManifestVariableEntry
} from '@master/css-schema/manifest'
import { flattenMasterCSSManifestVariables } from '@master/css-schema/manifest'

/** What the whole manifest holds, whatever a query selects of it. */
export function summarizeManifest(manifest: MasterCSSManifest) {
  const variables = flattenMasterCSSManifestVariables(manifest.variables)
  const namespaces: Record<string, number> = {}
  for (const { namespace } of variables) {
    if (namespace) namespaces[namespace] = (namespaces[namespace] ?? 0) + 1
  }
  return {
    namespaces,
    counts: {
      variables: variables.length,
      variableNamespaces: Object.keys(manifest.variables || {}).length,
      mixins: manifest.mixins?.length ?? 0,
      utilities: manifest.utilities?.length ?? 0,
      customMedia: Object.keys(manifest.customMedia || {}).length,
      customContainers: Object.keys(manifest.customContainers || {}).length
    }
  }
}

export function compactVariable(variable: MasterCSSManifestVariableEntry) {
  return {
    ...variable,
    dependencies: [...(variable.dependencies ?? [])],
    name: variable.name,
    key: variable.key,
    namespace: variable.namespace || '',
    type: variable.type,
    values: variable.values,
    ...(variable.numeric ? { numeric: variable.numeric } : {})
  }
}

/** Drops the source range of every node: it helps an editor, and hides the declarations from a reader. */
function withoutSources(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutSources)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).flatMap(([key, child]) => key === 'source' ? [] : [[key, withoutSources(child)]]))
}

export function compactMixin<T extends MasterCSSMixinDefinition>(mixin: T) {
  return withoutSources({ ...mixin, parameters: mixin.parameters ?? [] }) as T & { parameters: NonNullable<T['parameters']> }
}
