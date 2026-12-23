import { stylesheetValidationSource } from './output-map'
import { renderCompiledManifestCSS } from './render'
import { StylesheetCompositionCache } from './composition-cache'
import { validateCompiledCSS, assertValidationOptions, withDiagnostics } from '../value-validation'
import { mapStylesheetError, type StylesheetSourceContext } from './source-context'
import type { StylesheetDeliveryOptions, StylesheetResourceAsset } from './delivery'
import { prepareCSSImportGraph, prepareCSSImportGraphWithResolver, normalizeStylesheetGraphID, type CSSImportFileResolver } from '../node-imports'
export type { CSSImportFileResolver as MasterCSSStylesheetImportResolver, CSSImportSource as MasterCSSStylesheetImportSource } from '../node-imports'
import { analyzeCSSDependencies, inspectCSS } from '../node-compiler'
export type { StylesheetDeliveryOptions as MasterCSSStylesheetDeliveryOptions, StylesheetResourceAsset as MasterCSSStylesheetResourceAsset } from './delivery'
import { MasterCSSError } from '@master/css-schema'
import type { MasterCSSEmittedGlobals } from '@master/css-schema/emitted-globals'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import type { MasterCSSScanner } from '@master/css-tooling/scanner/node'
import type {
  MasterCSSCompileOptions,
  MasterCSSCompileResult
} from '../index'
import { compileResultDiagnosticsInternal, compileResultFieldsInternal, toMasterCSSCompileResultInternal } from '../compiler'
import {
  cleanStyleRequest,
  collectStylesheetDependencies as collectStylesheetDependenciesInternal,
  compileRenderedStylesheet as compileRenderedStylesheetInternal,
  compileStylesheet as compileStylesheetInternal,
  createExtractedCSSResult,
  createStyleEntryEmittedGlobals,
  createStylesheetHostSource,
  getStyleRequestExtension,
  hasLocalStyleDirectives,
  isMasterCSSPackageStyleFile,
  isStylesheetRequest,
  registerStylesheetSource,
  removeMasterStyleDirectives,
  resolveMasterStyleSource,
  transformLocalStylesheet,
  type SassModule,
  type StylesheetSource,
  type StylesheetSources
} from './index'

export type { SassModule as MasterCSSSassCompiler, StylesheetPreparationOptions as MasterCSSStylesheetPreparationOptions, PreparedStylesheetSource as MasterCSSPreparedStylesheet } from './types'
import type { SassModule as MasterCSSSassCompiler } from './types'
export { prepareStylesheetSource as prepareStylesheet } from './index'

export interface MasterCSSStylesheetCompileOptions extends MasterCSSCompileOptions, StylesheetSourceContext {
  /** Absolute definition files applied before authored @reference and local definitions. Does not load their native CSS or scanning policy. */
  readonly referenceFiles?: readonly string[]
  readonly delivery?: StylesheetDeliveryOptions
  readonly baseManifest: MasterCSSManifest
  readonly projectDir?: string
  readonly loadSass?: (projectDir?: string) => MasterCSSSassCompiler
  readonly signal?: AbortSignal
}

export interface MasterCSSRenderedStylesheetCompileOptions extends MasterCSSStylesheetCompileOptions {
  /** Globals already present outside this render; emit only additional resources. */
  readonly emittedGlobals?: MasterCSSEmittedGlobals
}

export interface MasterCSSCompiledStylesheet extends MasterCSSCompileResult {
  readonly entry?: string
  /** Delivery assets, including the entry. Each map describes its final CSS. */
  readonly stylesheets?: readonly { readonly id: string, readonly href: string, readonly css: string, readonly sourceMap: string }[]
  readonly resources?: readonly StylesheetResourceAsset[]
  readonly manifest: MasterCSSManifest
  readonly emittedGlobals: Required<MasterCSSEmittedGlobals>
}

export interface MasterCSSStylesheetTransformResult {
  /** Generated resources retain their original global selectors and conditions. */
  readonly globalStylesheet?: Readonly<{ css: string, sourceMap?: string }>
  readonly diagnostics: readonly import('@master/css-schema').MasterCSSDiagnostic[]
  readonly sourceMap?: string
  /** Retained child stylesheets; delivery hosts must publish every returned asset. */
  readonly stylesheets?: readonly { readonly id: string, readonly href: string, readonly css: string }[]
  readonly resources?: readonly StylesheetResourceAsset[]
  /**
   * `baseManifest` alone renders the globals this graph needs, and `code` omits
   * them: the host emits them once with `renderStylesheetGlobals`.
   */
  readonly sharedGlobals?: boolean
  readonly code: string
  readonly dependencies: readonly string[]
  readonly transformed: boolean
  readonly compilation?: MasterCSSCompileResult
}

export interface MasterCSSStylesheetTransformOptions extends MasterCSSStylesheetCompileOptions {
  /** Leave native CSS to its host when it needs no Master CSS resource expansion. */
  readonly preserveUnchangedNativeCSS?: boolean
  /**
   * Defaults to inline; separate returns globals outside code for scoped hosts.
   * With delivery, shared omits the globals `baseManifest` alone renders
   * identically and reports `sharedGlobals`; any other graph stays inline.
   */
  readonly generatedGlobals?: 'inline' | 'separate' | 'shared'
  /** Also resolve resource usage in native CSS using the supplied context. */
  readonly transformNativeStylesheets?: boolean
  readonly emittedGlobals?: MasterCSSEmittedGlobals
}

export interface MasterCSSStylesheetResolutionOptions extends StylesheetSourceContext {
  readonly projectDir?: string
  /** Classify a prepared graph without flattening its CSS for delivery hosts. */
  readonly preserveImports?: boolean
  readonly signal?: AbortSignal
}

export interface MasterCSSStylesheetDependencyOptions {
  readonly projectDir?: string
  readonly signal?: AbortSignal
}

export interface MasterCSSStylesheetAsyncResolutionOptions extends MasterCSSStylesheetResolutionOptions {
  readonly baseFile?: string
  readonly resolveImport?: CSSImportFileResolver
  readonly onDependency?: (file: string) => void
}

export type MasterCSSStylesheetKind =
  | 'entry'
  | 'local'
  | 'master-package'
  | 'master-package-entry'
  | 'plain'

export interface MasterCSSStylesheetResolution {
  readonly id: string
  readonly kind: MasterCSSStylesheetKind
  readonly source: string
  readonly compilationSource: string
  readonly outputSource: string
  readonly dependencies: readonly string[]
}

export interface MasterCSSStylesheetHostOptions {
  /** The stylesheet's file, which tells a bare import of a file next to it from a package import. */
  readonly file?: string
  readonly masterImport?: string
  readonly masterSource?: string
  readonly signal?: AbortSignal
}

export interface MasterCSSStylesheetCompositionOptions extends MasterCSSStylesheetCompileOptions {
  /** Compose only these registered source IDs; omitted selects all and an empty list selects none. */
  readonly sourceIds?: readonly string[]
  readonly scanner: MasterCSSScanner
  readonly manifest?: MasterCSSManifest
  readonly classes?: readonly string[]
  readonly includeGeneratedCSS?: boolean
  readonly includeNativeCSS?: boolean
  readonly includeMasterBaseCSS?: boolean
}

export interface MasterCSSStylesheetComposition {
  readonly diagnostics: readonly import('@master/css-schema').MasterCSSDiagnostic[]
  readonly stylesheets?: readonly { readonly id: string, readonly href: string, readonly css: string }[]
  readonly resources?: readonly StylesheetResourceAsset[]
  readonly dependencies?: readonly string[]
  readonly css: string
  readonly emittedGlobals: Required<MasterCSSEmittedGlobals>
}

export interface MasterCSSStylesheetSourceSnapshot {
  readonly id: string
  readonly source: string
  readonly dependencies: readonly string[]
  readonly sourceDependencies: readonly string[]
  readonly isMasterCSS: boolean
  readonly prunesNativeCSS: boolean
}

export interface MasterCSSStylesheetCollectionSnapshot {
  readonly size: number
  readonly sourceIds: readonly string[]
  readonly dependencies: readonly string[]
  readonly sources: readonly MasterCSSStylesheetSourceSnapshot[]
}

function abortableOptions<T extends { readonly signal?: AbortSignal }>(
  options: T
): Omit<T, 'signal'> {
  options.signal?.throwIfAborted()
  const { signal: _signal, ...compileOptions } = options
  return compileOptions
}

function freezeEmittedGlobals(
  emittedGlobals: Required<MasterCSSEmittedGlobals>
): Required<MasterCSSEmittedGlobals> {
  return Object.freeze({
    variables: Object.freeze({ ...emittedGlobals.variables }),
    keyframes: Object.freeze({ ...emittedGlobals.keyframes })
  })
}

export function resolveStylesheetSync(
  id: string,
  source: string,
  options: MasterCSSStylesheetResolutionOptions = {}
): MasterCSSStylesheetResolution | undefined {
  options.signal?.throwIfAborted()
  if (!isStylesheetRequest(id)) return
  const normalizedId = cleanStyleRequest(id)
  try {
  const resolved = options.preserveImports
    ? resolveUnflattenedStylesheet(normalizedId, source, options.projectDir)
    : resolveMasterStyleSource(id, source, options.projectDir)
  return createStylesheetResolution(normalizedId, source, options, resolved)
  } catch (error) { throw mapStylesheetError(error, normalizedId, options, source) }
}

function createStylesheetResolution(
  normalizedId: string, source: string, options: MasterCSSStylesheetResolutionOptions,
  resolved: { source: string, dependencies: string[], local?: boolean } | undefined
): MasterCSSStylesheetResolution {
  const packageStyle = !normalizedId.startsWith('\0') && isMasterCSSPackageStyleFile(normalizedId, options.projectDir)
  const entry = resolved && !resolved.local
  const local = resolved?.local || (!resolved && hasLocalStyleDirectives(source, normalizedId))
  const kind: MasterCSSStylesheetKind = packageStyle
    ? entry
      ? 'master-package-entry'
      : 'master-package'
    : entry
      ? 'entry'
      : local
        ? 'local'
        : 'plain'
  const outputSource = packageStyle
    ? removeMasterStyleDirectives(source).code
    : source
  const compilationSource = resolved?.source ?? outputSource
  const dependencies = resolved?.dependencies
    ?? (kind === 'plain'
      ? [normalizedId]
      : collectStylesheetDependenciesInternal(normalizedId, source, options.projectDir))

  return Object.freeze({
    id: normalizedId,
    kind,
    source,
    compilationSource,
    outputSource,
    dependencies: Object.freeze([...new Set(dependencies)])
  })
}

function resolveUnflattenedStylesheet(id: string, source: string, projectDir?: string) {
  let graph: ReturnType<typeof prepareCSSImportGraph>
  try {
    graph = prepareCSSImportGraph(id, source, { projectDir, expandPackageImports: false }, analyzeCSSDependencies)
  } catch (error) {
    if (!inspectCSS(source).hasMasterEntry) return
    throw error
  }
  return classifyPreparedStylesheet(graph, source)
}

function classifyPreparedStylesheet(graph: ReturnType<typeof prepareCSSImportGraph>, source: string) {
  const files = Object.entries(graph.files)
  const entry = files.some(([, text]) => inspectCSS(text).hasMasterEntry)
  // Name the file being inspected: a directive diagnostic raised here otherwise
  // reports the compiler's default filename instead of the stylesheet it is in.
  if (!entry && !files.some(([file, text]) => hasLocalStyleDirectives(text, file))) return
  return { source, dependencies: Object.keys(graph.files), local: !entry }
}

export async function resolveStylesheet(
  id: string,
  source: string,
  options: MasterCSSStylesheetAsyncResolutionOptions = {}
): Promise<MasterCSSStylesheetResolution | undefined> {
  if (!options.resolveImport && !options.baseFile) return resolveStylesheetSync(id, source, options)
  options.signal?.throwIfAborted()
  if (!options.preserveImports) throw new TypeError('Custom import resolution requires preserveImports.')
  if (!isStylesheetRequest(id)) return
  const normalizedId = cleanStyleRequest(id)
  const graph = await prepareCSSImportGraphWithResolver(normalizedId, source, { projectDir: options.projectDir, expandPackageImports: false, onDependency: options.onDependency, signal: options.signal, baseFile: options.baseFile }, analyzeCSSDependencies, options.resolveImport ?? (() => undefined))
  options.signal?.throwIfAborted()
  const resolved = classifyPreparedStylesheet(graph, source)
  return createStylesheetResolution(normalizedId, source, options, resolved)
}

export interface MasterCSSStylesheetDependencies {
  /** References are resolved while lowering; this import inventory cannot prove their context unchanged. */
  readonly hasReferences: boolean
  readonly dependencies: readonly string[]
  readonly edges: readonly Readonly<{ from: string, specifier: string, resolved: string }>[]
}

/** Resolve the complete delivery graph, including package CSS, without lowering or flattening.
 * Unlike classification-only dependency collection, resolution failures propagate.
 */
export function resolveStylesheetDependenciesSync(
  id: string,
  source: string,
  options: MasterCSSStylesheetDependencyOptions = {}
): MasterCSSStylesheetDependencies {
  options.signal?.throwIfAborted()
  const filename = cleanStyleRequest(id)
  let hasReferences = false
  const graph = prepareCSSImportGraph(filename, source, { projectDir: options.projectDir }, text => {
    const analysis = analyzeCSSDependencies(text)
    hasReferences ||= analysis.sourceWithoutReferences !== text
    return analysis
  })
  options.signal?.throwIfAborted()
  return Object.freeze({
    hasReferences,
    dependencies: Object.freeze(Object.keys(graph.files)),
    edges: Object.freeze(graph.edges.map(edge => Object.freeze({ ...edge })))
  })
}

export function collectStylesheetDependenciesSync(
  id: string,
  source?: string,
  options: MasterCSSStylesheetDependencyOptions = {}
): readonly string[] {
  options.signal?.throwIfAborted()
  return Object.freeze(
    collectStylesheetDependenciesInternal(id, source, options.projectDir)
  )
}

export function collectStylesheetDependencies(
  id: string,
  source?: string,
  options: MasterCSSStylesheetDependencyOptions = {}
): Promise<readonly string[]> {
  return Promise.resolve(collectStylesheetDependenciesSync(id, source, options))
}

export function composeStylesheetHostSync(
  source: string,
  options: MasterCSSStylesheetHostOptions = {}
): string {
  options.signal?.throwIfAborted()
  return createStylesheetHostSource(source, options)
}

export function composeStylesheetHost(
  source: string,
  options: MasterCSSStylesheetHostOptions = {}
): Promise<string> {
  return Promise.resolve(composeStylesheetHostSync(source, options))
}

export async function compileStylesheet(
  id: string,
  source: string,
  options: MasterCSSStylesheetCompileOptions
): Promise<MasterCSSCompileResult> {
  assertValidationOptions(options)
  const compileOptions = abortableOptions(options)
  const result = await compileStylesheetInternal(id, source, {
    ...compileOptions,
    loadSass: compileOptions.loadSass as ((projectDir?: string) => SassModule) | undefined
  })
  options.signal?.throwIfAborted()
  return toMasterCSSCompileResultInternal(result, options.onDiagnostic, options.validation, stylesheetValidationSource(result.css, id, result.sourceMap))
}

export async function compileRenderedStylesheet(
  id: string,
  source: string,
  options: MasterCSSRenderedStylesheetCompileOptions
): Promise<MasterCSSCompiledStylesheet> {
  assertValidationOptions(options)
  const compileOptions = abortableOptions(options)
  const result = await compileRenderedStylesheetInternal(id, source, {
    ...compileOptions,
    loadSass: compileOptions.loadSass as ((projectDir?: string) => SassModule) | undefined
  })
  options.signal?.throwIfAborted()
  // Like every compile result, diagnostics are computed on first read unless the
  // host reports them as they are produced or fails on them.
  return withDiagnostics(() => ({
    ...compileResultFieldsInternal(result),
    ...(result.stylesheets ? {
      entry: result.entry,
      stylesheets: Object.freeze(result.stylesheets.map(({ id, href, css, sourceMap }) => Object.freeze({ id, href, css, sourceMap }))),
      resources: Object.freeze((result.resources ?? []).map(asset => Object.freeze({ ...asset })))
    } : {}),
    manifest: Object.freeze(result.manifest),
    emittedGlobals: freezeEmittedGlobals(result.emittedGlobals)
  }), () => compileResultDiagnosticsInternal(
    result,
    // Delivered stylesheets include the entry, whose CSS is the result's.
    (result.stylesheets ?? [{ css: result.css, id, sourceMap: result.sourceMap }]).map(asset => stylesheetValidationSource(asset.css, asset.id, asset.sourceMap)),
    options
  ), options)
}

export async function collectStylesheetEmittedGlobals(
  entries: readonly string[],
  options: MasterCSSStylesheetCompileOptions
): Promise<Readonly<{
  emittedGlobals: Required<MasterCSSEmittedGlobals>
  dependencies: readonly string[]
}>> {
  assertValidationOptions(options)
  const compileOptions = abortableOptions(options)
  const result = await createStyleEntryEmittedGlobals([...entries], {
    ...compileOptions,
    loadSass: compileOptions.loadSass as ((projectDir?: string) => SassModule) | undefined
  })
  options.signal?.throwIfAborted()
  return Object.freeze({
    emittedGlobals: freezeEmittedGlobals(result.emittedGlobals),
    dependencies: Object.freeze([...result.dependencies])
  })
}

export async function transformStylesheet(
  id: string,
  source: string,
  options: MasterCSSStylesheetTransformOptions
): Promise<MasterCSSStylesheetTransformResult> {
  assertValidationOptions(options)
  const compileOptions = abortableOptions(options)
  const result = await transformLocalStylesheet(id, source, {
    ...compileOptions,
    loadSass: compileOptions.loadSass as ((projectDir?: string) => SassModule) | undefined
  })
  options.signal?.throwIfAborted()
  // Untransformed Sass is still for the host to compile; it is not CSS to validate.
  const authoredSass = !result.transformed && ['.scss', '.sass'].includes(getStyleRequestExtension(id))
  return withDiagnostics(() => ({
    code: result.code,
    ...(result.globalStylesheet ? { globalStylesheet: Object.freeze({ ...result.globalStylesheet }) } : {}),
    ...(result.sharedGlobals ? { sharedGlobals: true } : {}),
    ...(result.result?.sourceMap ? { sourceMap: result.result.sourceMap } : {}),
    dependencies: Object.freeze([...result.dependencies]),
    transformed: result.transformed,
    ...(result.stylesheets ? { stylesheets: Object.freeze(result.stylesheets.map(({ id, href, css }) => Object.freeze({ id, href, css }))) } : {}),
    ...(result.resources ? { resources: Object.freeze(result.resources.map(asset => Object.freeze({ ...asset }))) } : {}),
    ...(result.result
      ? {
        compilation: toMasterCSSCompileResultInternal(
          result.result,
          undefined,
          undefined,
          stylesheetValidationSource(result.result.css, id, result.result.sourceMap)
        )
      }
      : {})
  }), () => compileResultDiagnosticsInternal(result.result ?? { warnings: [] }, [...(authoredSass ? [] : [stylesheetValidationSource(result.code, id, result.result?.sourceMap)]), ...(result.globalStylesheet ? [stylesheetValidationSource(result.globalStylesheet.css, id, result.globalStylesheet.sourceMap)] : []), ...(result.stylesheets ?? []).map(asset => stylesheetValidationSource(asset.css, asset.id, asset.sourceMap))], options), options)
}

/**
 * Render the theme variables and keyframes that delivered native CSS references,
 * once for every stylesheet that shares `manifest`.
 */
export function renderStylesheetGlobals(options: Readonly<{
  manifest: MasterCSSManifest
  css: readonly string[]
  /** Globals already present outside this render; emit only additional resources. */
  emittedGlobals?: MasterCSSEmittedGlobals
}>): Readonly<{ css: string, emittedGlobals: Required<MasterCSSEmittedGlobals> }> {
  const rendered = renderCompiledManifestCSS({ manifest: options.manifest, nativeCSS: [...options.css], includeGeneratedCSS: false, emittedGlobals: options.emittedGlobals })
  return Object.freeze({ css: rendered.generatedCSS, emittedGlobals: freezeEmittedGlobals(rendered.emittedGlobals) })
}

let bindStylesheetCollection: () => MasterCSSStylesheetCollection

export class MasterCSSStylesheetCollection implements Disposable {
  readonly #sources: StylesheetSources = new Map()
  readonly #compositionCache = new StylesheetCompositionCache()
  #disposed = false
  #scanners = new Map<string, MasterCSSScanner>()
  #sourceIDs = new Map<string, string>()
  /** Registrations and removals in call order; a slower, older registration must not undo a later one. */
  #revision = 0
  #clearedRevision = 0
  #sourceRevisions = new Map<string, number>()

  private constructor() { }

  get size() {
    this.assertActive()
    return this.#sources.size
  }

  async register(
    scanner: MasterCSSScanner,
    id: string,
    source: string,
    options: MasterCSSStylesheetCompileOptions
  ): Promise<MasterCSSCompileResult> {
    this.assertActive()
    assertValidationOptions(options)
    let compileOptions = abortableOptions(options)
    const resolveImport = compileOptions.delivery?.resolveImport
    if (resolveImport) {
      compileOptions = { ...compileOptions, delivery: { ...compileOptions.delivery!, resolveImport: async (specifier, importer) => {
        this.assertActive()
        options.signal?.throwIfAborted()
        const result = await resolveImport(specifier, importer)
        this.assertActive()
        options.signal?.throwIfAborted()
        return result
      } } }
    }
    const revision = ++this.#revision
    const previousSources = new Map(this.#sources)
    const stagedSources = new Map(previousSources)
    const nativeRegistrations: [string, string[]][] = []
    const stagedScanner = Object.create(scanner) as MasterCSSScanner
    stagedScanner.registerNativeClasses = (owner, names) => { nativeRegistrations.push([owner, names]); return false }
    const result = await registerStylesheetSource(
      stagedScanner,
      stagedSources,
      id,
      source,
      {
        ...compileOptions,
        loadSass: compileOptions.loadSass as ((projectDir?: string) => SassModule) | undefined
      }
    )
    options.signal?.throwIfAborted()
    const compilation = toMasterCSSCompileResultInternal(result, options.onDiagnostic, options.validation, stylesheetValidationSource(result.css, id, result.sourceMap))
    this.assertActive()
    this.#compositionCache.clear()
    for (const [key, staged] of stagedSources) {
      if (previousSources.get(key) === staged) continue
      if (revision < Math.max(this.#clearedRevision, this.#sourceRevisions.get(key) ?? 0)) return compilation
      this.#sourceRevisions.set(key, revision)
      this.#sources.set(key, staged)
      this.#scanners.set(key, scanner)
      this.#sourceIDs.set(id, key)
    }
    for (const [owner, names] of nativeRegistrations) scanner.registerNativeClasses(owner, names)
    return compilation
  }

  delete(id: string): boolean {
    this.assertActive()
    this.#compositionCache.clear()
    const key = this.#sourceKey(id)
    this.#sourceRevisions.set(key, ++this.#revision)
    this.#sourceIDs.delete(id)
    const scanner = this.#scanners.get(key)
    if (scanner?.initialized) scanner.removeOwner(key)
    this.#scanners.delete(key)
    return this.#sources.delete(key)
  }

  clear(): void {
    this.assertActive()
    this.#compositionCache.clear()
    this.#clearedRevision = ++this.#revision
    this.#sourceRevisions.clear()
    for (const [id, scanner] of this.#scanners) { if (scanner.initialized) scanner.removeOwner(id) }
    this.#scanners.clear()
    this.#sourceIDs.clear()
    this.#sources.clear()
  }

  /** The key of a source, for any ID that registers it. */
  #sourceKey(id: string) {
    return this.#sourceIDs.get(id) ?? normalizeStylesheetGraphID(cleanStyleRequest(id))
  }

  async compose(
    options: MasterCSSStylesheetCompositionOptions
  ): Promise<MasterCSSStylesheetComposition> {
    this.assertActive()
    const { sourceIds, ...compileOptions } = abortableOptions(options)
    const selected = sourceIds && new Set(sourceIds.map(id => this.#sourceKey(id)))
    const sources = selected ? new Map([...this.#sources].filter(([id]) => selected.has(id))) : this.#sources
    let result = this.#compositionCache.get(options, sources)
    const cached = Boolean(result)
    const captured = result ? undefined : this.#compositionCache.capture(options, sources)
    if (!result) {
      result = await createExtractedCSSResult({
        ...compileOptions,
        scanner: options.scanner,
        stylesheetSources: sources,
        loadSass: compileOptions.loadSass as ((projectDir?: string) => SassModule) | undefined
      })
      options.signal?.throwIfAborted()
      this.assertActive()
    }
    options.signal?.throwIfAborted()
    const diagnostics = validateCompiledCSS([{ css: result.css }, ...(result.stylesheets ?? []).map(asset => stylesheetValidationSource(asset.css, asset.id, asset.sourceMap))], options)
    options.signal?.throwIfAborted()
    this.assertActive()
    if (!cached && !diagnostics.some(diagnostic => diagnostic.severity === 'error')) this.#compositionCache.set(options, sources, result, captured)
    return Object.freeze({
      css: result.css,
      diagnostics,
      ...(result.stylesheets ? { stylesheets: Object.freeze(result.stylesheets.map(asset => Object.freeze({ ...asset }))) } : {}),
      ...(result.resources ? { resources: Object.freeze(result.resources.map(asset => Object.freeze({ ...asset }))) } : {}),
      ...(result.dependencies ? { dependencies: Object.freeze([...result.dependencies]) } : {}),
      emittedGlobals: freezeEmittedGlobals(result.emittedGlobals)
    })
  }

  snapshot(): MasterCSSStylesheetCollectionSnapshot {
    this.assertActive()
    const sources = Object.freeze(
      [...this.#sources.entries()].map(([id, source]) =>
        freezeSourceSnapshot(id, source)
      )
    )
    return Object.freeze({
      size: sources.length,
      sourceIds: Object.freeze(sources.map(({ id }) => id)),
      dependencies: Object.freeze([
        ...new Set(sources.flatMap(({ dependencies }) => dependencies))
      ]),
      sources
    })
  }

  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#compositionCache.clear()
    for (const [id, scanner] of this.#scanners) { if (scanner.initialized) scanner.removeOwner(id) }
    this.#scanners.clear()
    this.#sourceIDs.clear()
    this.#sources.clear()
  }

  [Symbol.dispose](): void {
    this.dispose()
  }

  private assertActive(): void {
    if (this.#disposed) {
      throw new MasterCSSError({
        code: 'SESSION_DISPOSED',
        domain: 'compiler',
        message: 'The Master CSS stylesheet collection has been disposed.'
      })
    }
  }

  static {
    bindStylesheetCollection = () => new MasterCSSStylesheetCollection()
  }
}

function freezeSourceSnapshot(
  id: string,
  source: StylesheetSource
): MasterCSSStylesheetSourceSnapshot {
  return Object.freeze({
    id,
    source: source.source,
    dependencies: Object.freeze([...source.dependencies]),
    sourceDependencies: Object.freeze([...source.sourceDependencies]),
    isMasterCSS: source.masterCSS,
    prunesNativeCSS: source.pruneNativeCSS
  })
}

export function createStylesheetCollection(): MasterCSSStylesheetCollection {
  return bindStylesheetCollection()
}
