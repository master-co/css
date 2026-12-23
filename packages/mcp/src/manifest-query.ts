import { createMCPToolingSession } from './tooling-session'
import {
  flattenMasterCSSManifestVariables,
  type MasterCSSMixinDefinition
} from '@master/css-schema/manifest'
import type MasterCSSMCPContext from './context'
import { loadWorkspaceManifest, requireWorkspaceManifest, manifestMetadata, type SemanticContext } from './project'
import {
  compactMixin,
  compactVariable,
  summarizeManifest
} from './manifest-summary'

const MANIFEST_QUERY_VERSION = 7
const DEFAULT_LIMIT = 50
/** An overview: enough of each kind to show its shape when nothing narrows the query. */
const OVERVIEW_LIMIT = 5

export type ManifestQueryKind = 'all' | 'token' | 'utility' | 'mixin' | 'custom-media' | 'custom-container' | 'family'

export interface ManifestQueryOptions {
  context?: SemanticContext
  query?: string
  kind?: ManifestQueryKind
  namespace?: string
  limit?: number
}

function includesQuery(value: unknown, query: string) {
  if (!query) return true
  if (value === undefined || value === null) return false
  return String(value).toLowerCase().includes(query)
}

function matchesAny(values: unknown[], query: string) {
  return values.some((value) => includesQuery(value, query))
}

/** Results whose name is the query come first, then names that start with it, so a limit never cuts them off. */
function rankResults<T extends { readonly name?: string, readonly key?: string, readonly utility?: string }>(items: readonly T[], query: string) {
  if (!query) return [...items]
  const rank = (item: T) => {
    const names = [item.name, item.key, item.utility].flatMap(name => name ? name.toLowerCase().replace(/^--/, '') : [])
    const wanted = query.replace(/^--/, '')
    return names.includes(wanted) ? 0 : names.some(name => name.startsWith(wanted)) ? 1 : 2
  }
  return items.map(item => ({ item, rank: rank(item) })).sort((a, b) => a.rank - b.rank).map(({ item }) => item)
}

function mixinSearchValues(mixin: MasterCSSMixinDefinition) {
  return [mixin.name, ...(mixin.parameters ?? []).map(parameter => parameter.name)]
}

export async function queryManifest(context: MasterCSSMCPContext, options: ManifestQueryOptions = {}) {
  const manifest = await loadWorkspaceManifest(context, options.context)
  const query = (options.query || '').toLowerCase()
  const kind = options.kind || 'all'
  const namespace = options.namespace
  const overview = !query && !namespace && kind === 'all'
  const limit = options.limit ?? (overview ? OVERVIEW_LIMIT : DEFAULT_LIMIT)
  // An overview names mixins and utilities; their declarations come with a narrower query.
  const describe = <T extends MasterCSSMixinDefinition>(mixin: T) => {
    const { body, ...summary } = compactMixin(mixin)
    return overview ? summary : { ...summary, body }
  }

  const activeManifest = requireWorkspaceManifest(manifest)
  const variables = flattenMasterCSSManifestVariables(activeManifest.variables)
    .filter((variable) => !namespace || variable.namespace === namespace)
    .filter((variable) => matchesAny([
      variable.name,
      variable.key,
      variable.namespace,
      ...variable.values.flatMap(({ path, value }) => [...path, value])
    ], query))
    .map(compactVariable)

  const mixins = (activeManifest.mixins || [])
    .filter((mixin) => !namespace || mixin.name === `--${namespace}`)
    .filter((mixin) => matchesAny(mixinSearchValues(mixin), query))
    .map(describe)

  const utilities = (activeManifest.utilities || [])
    .filter(utility => !namespace || utility.parameters?.some(parameter => parameter.name === `--${namespace}`))
    .filter(utility => matchesAny(mixinSearchValues(utility), query))
    .map(describe)

  // Neither kind belongs to a token namespace.
  const customMedia = Object.entries(namespace ? {} : activeManifest.customMedia ?? {}).filter(([name]) => includesQuery(name, query)).map(([name, expression]) => ({ name, expression }))
  const customContainers = Object.entries(namespace ? {} : activeManifest.customContainers ?? {}).filter(([name]) => includesQuery(name, query)).map(([name, condition]) => ({ name, condition }))

  using tooling = createMCPToolingSession(activeManifest)
  const families = tooling.tokenFamilies().families
    .map(family => ({ type: 'token-family' as const, ...family }))
    .filter(family => !namespace || family.namespace === namespace)
    .filter((family) => matchesAny(Object.values(family), query))

  const allResults = {
    tokens: kind === 'all' || kind === 'token' ? variables : [],
    utilities: kind === 'all' || kind === 'utility' ? utilities : [],
    mixins: kind === 'all' || kind === 'mixin' ? mixins : [],
    customMedia: kind === 'all' || kind === 'custom-media' ? customMedia : [],
    customContainers: kind === 'all' || kind === 'custom-container' ? customContainers : [],
    families: kind === 'all' || kind === 'family' ? families : []
  }
  const limitedResults = {
    tokens: rankResults(allResults.tokens, query).slice(0, limit),
    utilities: rankResults(allResults.utilities, query).slice(0, limit),
    mixins: rankResults(allResults.mixins, query).slice(0, limit),
    customMedia: rankResults(allResults.customMedia, query).slice(0, limit),
    customContainers: rankResults(allResults.customContainers, query).slice(0, limit),
    families: rankResults(allResults.families, query).slice(0, limit)
  }
  const total = Object.values(allResults).reduce((count, items) => count + items.length, 0)
  const returned = Object.values(limitedResults).reduce((count, items) => count + items.length, 0)

  return {
    version: MANIFEST_QUERY_VERSION,
    root: context.root,
    manifest: manifestMetadata(manifest),
    available: summarizeManifest(activeManifest),
    inputs: {
      query: options.query,
      kind,
      namespace,
      limit
    },
    results: limitedResults,
    summary: {
      total,
      returned,
      tokens: variables.length,
      mixins: mixins.length,
      utilities: utilities.length,
      customMedia: customMedia.length,
      customContainers: customContainers.length,
      families: families.length,
      status: 'ok'
    }
  }
}
