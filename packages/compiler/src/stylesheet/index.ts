import { compilePreparedStylesheet } from './compiled-source'
import { compileRenderedDelivery, renderDeliveredEntry } from './render-delivery'
import { mapStylesheetError } from './source-context'
import { registerDeliveredStylesheet, composeDeliveredStylesheets, compileStylesheetMetadata, compileDeliveredSource } from './delivery'
import { isExpandableImportSource, normalizeStylesheetGraphID, prepareCSSImportGraph } from '../node-imports'
import { pathToFileURL } from 'node:url'
import {
  createManifestFromCSSResult,
  analyzeCSSDependencies,
  filterCSSExtractionCandidates,
  inspectCSS,
  resolveCSSImportGraphSource,
  type CompileCSSOptions,
  type CompileCSSResult,
  isMasterCSSPackageStyleFile as isMasterCSSCompilerPackageStyleFile,
  resolveMasterCSSPackageImportGraph,
  stripRequestSuffix
} from '../node-compiler'
import type { MasterCSSEmittedGlobals } from '@master/css-schema/emitted-globals'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import type { MasterCSSManifestSource } from '@master/css-binding/compiler/node'
import { hasStylesheetResourceReferences, renderCompiledManifestCSS, type RenderCompiledManifestCSSResult } from './render'
import { createToolingSessionSync } from '@master/css-tooling/node'
import { SourcePolicy } from '@master/css-tooling/scanner/node'
import { extname, resolve } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import {
  findStylesheetDirectiveStatements,
  hasStylesheetDirectives,
  hasLocalStyleDirectives,
  hasStylesheetSourceDirectives,
  mergeStylesheetSourceOptions,
  removeStylesheetDirectiveStatements,
  resolveStylesheetSourcePaths,
  type StylesheetDirectives,
  type StylesheetSourceOptions
} from './directives'

export {
  hasLocalStyleDirectives,
  collectStylesheetDirectives,
  collectStylesheetDirectivesFromCSSGraph,
  createStylesheetDirectives,
  findStylesheetDirectiveStatements,
  hasStylesheetDirectives,
  hasStylesheetSourceDirectives,
  mergeStylesheetDirectives,
  mergeStylesheetSourceOptions,
  removeStylesheetDirectiveStatements,
  resolveStylesheetSourcePaths,
  type CollectedStylesheetDirectives,
  type StylesheetDirectiveStatement,
  type StylesheetDirectives,
  type StylesheetSourceOptions
} from './directives'

const STYLESHEET_REQUEST_RE = /\.(css|scss|sass)(?:[?#].*)?$/
const VIRTUAL_CSS_ID = 'virtual:master-utilities.css'
const MASTER_CSS_MODULE_IDS = ['@master/css'] as const

import { prepareSassSource } from './source'
import type { PreparedStylesheetSource, StylesheetPreparationOptions } from './types'

import type {
  SassModule,
  CompileStylesheetOptions,
  CompileRenderedStylesheetOptions,
  CompileRenderedStylesheetResult,
  TransformLocalStylesheetResult,
  TransformLocalStylesheetOptions,
  RegisterStylesheetSourceOptions,
  CreateStyleEntryEmittedGlobalsOptions,
  CreateStyleEntryEmittedGlobalsResult,
  CreateExtractedCSSOptions,
  CreateExtractedCSSResult,
  ScannerState,
  StylesheetSource,
  StylesheetSources,
  ResolvedStylesheetSource,
  ResolveStylesheetImportGraphOptions,
  CreateStylesheetHostSourceOptions
} from './types'

export type {
  SassModule,
  CompileStylesheetOptions,
  CompileRenderedStylesheetOptions,
  CompileRenderedStylesheetResult,
  TransformLocalStylesheetResult,
  TransformLocalStylesheetOptions,
  RegisterStylesheetSourceOptions,
  CreateStyleEntryEmittedGlobalsOptions,
  CreateStyleEntryEmittedGlobalsResult,
  CreateExtractedCSSOptions,
  CreateExtractedCSSResult,
  ScannerState,
  StylesheetSource,
  StylesheetSources,
  ResolvedStylesheetSource,
  ResolveStylesheetImportGraphOptions,
  CreateStylesheetHostSourceOptions,
  ScannerCSSState,
  ScannerClassState
} from './types'
function normalizeStylesheetModuleIds() {
  return new Set<string>(MASTER_CSS_MODULE_IDS)
}

export function cleanStyleRequest(id: string) {
  // Virtual module queries are part of the host's opaque source identity.
  if (id.startsWith('\0')) return id
  return stripRequestSuffix(id)
}

function getStyleRequestSearchParams(id: string) {
  const queryStart = id.indexOf('?')
  return queryStart === -1 ? new URLSearchParams() : new URLSearchParams(id.slice(queryStart + 1))
}

export function getStyleRequestExtension(id: string) {
  const cleanExtension = extname(cleanStyleRequest(id))
  if (cleanExtension === '.css' || cleanExtension === '.scss' || cleanExtension === '.sass') {
    return cleanExtension
  }
  const lang = getStyleRequestSearchParams(id).get('lang')
  if (lang === 'css' || lang === 'scss' || lang === 'sass') {
    return '.' + lang
  }
  return cleanExtension
}

function isStyleModuleRequest(source: string) {
  return getStyleRequestSearchParams(source).get('type') === 'style'
}

export function isStylesheetRequest(id: string) {
  return STYLESHEET_REQUEST_RE.test(id) || (isStyleModuleRequest(id) && ['.css', '.scss', '.sass'].includes(getStyleRequestExtension(id)))
}

export function replaceStylesheetImports(source: string, replacement: string) {
  const ids = new Set([
    ...normalizeStylesheetModuleIds(),
    VIRTUAL_CSS_ID
  ])
  const imports = analyzeCSSDependencies(source).imports
  let replaced = false
  let code = source
  for (const statement of imports.toReversed()) {
    if (!ids.has(statement.source)) continue
    code = code.slice(0, statement.start) + replacement + code.slice(statement.end)
    replaced = true
  }
  return { code, replaced }
}

function findImportStatements(source: string) {
  return analyzeCSSDependencies(source).imports
}

export function resolveStylesheetImportGraph(
  file: string,
  source: string,
  projectDir?: string,
  options: ResolveStylesheetImportGraphOptions = {}
): ResolvedStylesheetSource {
  if (!STYLESHEET_REQUEST_RE.test(cleanStyleRequest(file))) {
    return {
      source,
      dependencies: [cleanStyleRequest(file)]
    }
  }
  return resolveCSSImportGraphSource(cleanStyleRequest(file), source, {
    projectDir,
    expandPackageImports: options.expandMasterCSSPackage !== false
  })
}

export function collectStylesheetDependencies(
  file: string,
  source?: string,
  projectDir?: string
) {
  const dependencies = new Set<string>()
  const filename = cleanStyleRequest(file)
  dependencies.add(filename)

  let resolvedSource = source
  if (resolvedSource === undefined) {
    try {
      resolvedSource = readFileSync(filename, 'utf-8')
    } catch {
      return [...dependencies]
    }
  }

  try {
    const graph = prepareCSSImportGraph(filename, resolvedSource, { projectDir, expandPackageImports: false }, analyzeCSSDependencies)
    for (const dependency of Object.keys(graph.files)) {
      dependencies.add(cleanStyleRequest(dependency))
    }
  } catch {
    // Keep the direct file dependency so the next valid edit can rerun the integration.
  }

  return [...dependencies]
}

export function removeStylesheetImports(source: string) {
  return replaceStylesheetImports(source, '')
}


export function hasMasterStyleEntrypoint(source: string) {
  return inspectCSS(source).hasMasterEntry
}

export function resolveMasterStyleSource(
  file: string,
  source: string,
  projectDir?: string
) {
  if (!isStylesheetRequest(file)) return
  const sourceHasMasterEntry = hasMasterStyleEntrypoint(source)
  let unresolvedPackageSource: ResolvedStylesheetSource
  try {
    unresolvedPackageSource = resolveStylesheetImportGraph(file, source, projectDir, {
      expandMasterCSSPackage: false
    })
  } catch (error) {
    if (!sourceHasMasterEntry) return
    throw error
  }
  if (!isMasterStyleSource(unresolvedPackageSource.source)) return
  return resolveStylesheetImportGraph(file, source, projectDir)
}

export function isMasterCSSPackageStyleFile(id: string, projectDir?: string) {
  return isMasterCSSCompilerPackageStyleFile(id, projectDir)
}

export function removeMasterStyleDirectives(source: string) {
  return removeStylesheetDirectiveStatements(source)
}

function isStylesheetHostImport(importSource: string, masterImport: string) {
  return importSource === masterImport || (masterImport === '@master/css' && normalizeStylesheetModuleIds().has(importSource))
}

export function createStylesheetHostSource(source: string, options: CreateStylesheetHostSourceOptions = {}) {
  const masterImport = options.masterImport || '@master/css'
  const masterSource = options.masterSource
  const file = options.file && cleanStyleRequest(options.file)
  const hasMasterSource = Object.prototype.hasOwnProperty.call(options, 'masterSource')
  const cleanSource = removeMasterStyleDirectives(source).code
  const imports = findImportStatements(cleanSource)
  const preservedImports: string[] = []
  for (const importStatement of imports) {
    const importSource = importStatement.source
    if (!importSource) continue
    if (importSource === VIRTUAL_CSS_ID || normalizeStylesheetModuleIds().has(importSource)) {
      if (!hasMasterSource && isStylesheetHostImport(importSource, masterImport)) {
        preservedImports.push(importStatement.statement.trim())
      }
      continue
    }
    if (!isExpandableImportSource(importSource, file)) {
      preservedImports.push(importStatement.statement.trim())
    }
  }
  if (hasMasterSource) {
    if (masterSource) {
      preservedImports.push(masterSource)
    }
  } else if (!preservedImports.some((statement) => {
    const importSource = findImportStatements(statement)[0]?.source
    return importSource && isStylesheetHostImport(importSource, masterImport)
  })) {
    preservedImports.unshift(`@import "${masterImport}";`)
  }
  return preservedImports.join('\n')
}

function resolveMasterCSSPackageCompileSource(projectDir?: string) {
  const graph = resolveMasterCSSPackageImportGraph(projectDir)
  return {
    source: removeMasterStyleDirectives(removeStylesheetImports(graph.source).code).code,
    dependencies: graph.dependencies
  }
}

export function isMasterStyleSource(source: string) {
  return hasMasterStyleEntrypoint(source)
}

export function prepareStylesheetSource(id: string, source: string, options: StylesheetPreparationOptions = {}) {
  return prepareSassSource(cleanStyleRequest(id), source, getStyleRequestExtension(id.startsWith('\0') && options.baseFile ? options.baseFile : id), options)
}

async function preprocessStylesheet(source: string, id: string, options: CompileStylesheetOptions): Promise<Pick<PreparedStylesheetSource, 'source' | 'sourceMap' | 'dependencies'>> {
  const extension = getStyleRequestExtension(id)
  if (extension !== '.scss' && extension !== '.sass') return { source, dependencies: [] }
  return await prepareStylesheetSource(id, source, options)
}

export async function compileStylesheet(
  id: string,
  source: string,
  options: CompileStylesheetOptions
): Promise<CompileCSSResult> {
  const { dependencies, result, finalizedResult, outputMap } = await compileStylesheetResult(id, source, options)
  return {
    ...result,
    dependencies,
    warnings: finalizedResult.warnings,
    notices: finalizedResult.notices,
    css: finalizedResult.css,
    generatedCSS: finalizedResult.generatedCSS,
    sourceMap: outputMap(finalizedResult.css)
  }
}

async function compileStylesheetResult(id: string, source: string, options: CompileStylesheetOptions, resolveImports = false) {
  const prepared = await prepareStylesheetSource(id, source, options)
  const compiled = compilePreparedStylesheet(cleanStyleRequest(id), prepared.source, { ...options, sourceMap: options.sourceMap ?? prepared.sourceMap }, resolveImports)
  return { ...compiled, dependencies: [...new Set([...prepared.dependencies, ...compiled.finalizedResult.dependencies])] }
}

export async function compileRenderedStylesheet(
  id: string,
  source: string,
  options: CompileRenderedStylesheetOptions
): Promise<CompileRenderedStylesheetResult> {
  if (options.delivery) {
    const prepared = await prepareStylesheetSource(id, source, options)
    const filename = id.startsWith('\0') ? id : resolve(options.projectDir ?? '', cleanStyleRequest(id))
    const result = await compileRenderedDelivery(filename, prepared.source, {
      ...options,
      delivery: { ...options.delivery,
        onDependency: file => {
          options.onDependency?.(file)
          if (options.delivery!.onDependency !== options.onDependency) options.delivery!.onDependency?.(file)
        },
        baseFile: options.delivery.baseFile ?? options.baseFile,
        sourceMap: options.delivery.sourceMap ?? options.sourceMap ?? prepared.sourceMap
      }
    })
    return { ...result, dependencies: [...new Set([...prepared.dependencies, ...result.dependencies])] }
  }
  const { compileOptions, dependencies, finalizedResult, result, outputMap } = await compileStylesheetResult(id, source, options, true)
  const renderedCSS = renderCompiledManifestCSS({
    manifest: finalizedResult.resolutionManifestReference ?? finalizedResult.resolutionManifest,
    // Include expanded native mixin applications as well as parsed native CSS.
    nativeCSS: finalizedResult.css,
    classNames: compileOptions.classes,
    emittedGlobals: options.emittedGlobals
  })
  return {
    ...result,
    dependencies,
    warnings: finalizedResult.warnings,
    notices: finalizedResult.notices,
    css: renderedCSS.css,
    sourceMap: outputMap(renderedCSS.css, renderedCSS.outputMappings),
    nativeCSS: renderedCSS.nativeCSS,
    generatedCSS: renderedCSS.generatedCSS,
    emittedGlobals: renderedCSS.emittedGlobals,
    manifest: finalizedResult.manifest,
    renderedCSS
  }
}

function createEmptyStyleEntryEmittedGlobals(): Required<MasterCSSEmittedGlobals> {
  return { variables: {}, keyframes: {} }
}

function hasEmittedGlobals(emittedGlobals: MasterCSSEmittedGlobals | undefined) {
  return Boolean(
    Object.keys(emittedGlobals?.variables || {}).length || Object.keys(emittedGlobals?.keyframes || {}).length
  )
}

export async function createStyleEntryEmittedGlobals(
  entries: string[],
  options: CreateStyleEntryEmittedGlobalsOptions
): Promise<CreateStyleEntryEmittedGlobalsResult> {
  const dependencies = new Set<string>()
  let baseManifest: MasterCSSManifestSource = options.baseManifest
  let emittedGlobals = createEmptyStyleEntryEmittedGlobals()

  for (const entry of [...new Set(entries)].sort()) {
    const filename = cleanStyleRequest(entry)
    const prepared = await preprocessStylesheet(readFileSync(filename, 'utf-8'), filename, options)
    const result = compileStylesheetMetadata(filename, prepared.source, { ...options, baseManifest, preserveNativeCSS: true })
    if (!result) continue
    for (const dependency of [...prepared.dependencies, ...result.directives.dependencies]) dependencies.add(cleanStyleRequest(dependency))
    const renderedCSS = renderCompiledManifestCSS({
      manifest: result.manifest,
      nativeCSS: result.stylesheets.map(stylesheet => stylesheet.css),
      emittedGlobals
    })
    if (hasEmittedGlobals(renderedCSS.emittedGlobals)) {
      emittedGlobals = renderedCSS.emittedGlobals
    }
    baseManifest = result.manifest
  }

  return {
    emittedGlobals,
    dependencies: [...dependencies]
  }
}

export async function transformLocalStylesheet(
  id: string,
  source: string,
  options: TransformLocalStylesheetOptions
): Promise<TransformLocalStylesheetResult> {
  let local = false
  let native = false
  try {
    if (isStylesheetRequest(id)) {
      native = !hasLocalStyleDirectives(source, cleanStyleRequest(id))
      local = Boolean(options.delivery || options.transformNativeStylesheets || !native)
    }
  }
  catch (error) { throw mapStylesheetError(error, cleanStyleRequest(id), options, source) }
  if (!isStylesheetRequest(id) || !local) {
    return {
      code: source,
      dependencies: [],
      transformed: false
    }
  }
  const {
    emittedGlobals,
    generatedGlobals = 'inline',
    preserveUnchangedNativeCSS = false,
    ...compileOptions
  } = options
  if (generatedGlobals !== 'inline' && generatedGlobals !== 'separate' && generatedGlobals !== 'shared') throw new TypeError('generatedGlobals must be inline, separate or shared.')
  if (options.delivery) {
    const prepared = await preprocessStylesheet(source, id, options)
    const dependencies = new Set(prepared.dependencies)
    const sourceMap = options.delivery.sourceMap ?? options.sourceMap ?? prepared.sourceMap
    const compiled = await compileDeliveredSource(cleanStyleRequest(id), prepared.source, {
      ...compileOptions,
      preserveUnchangedNativeCSS,
      delivery: { ...options.delivery, sourceMap, onDependency: file => { dependencies.add(file); options.delivery!.onDependency?.(file) } },
      preserveNativeCSS: true
    }).catch((error: unknown) => {
      throw mapStylesheetError(error, normalizeStylesheetGraphID(cleanStyleRequest(id)), { baseFile: options.delivery!.baseFile ?? options.baseFile, sourceMap }, prepared.source)
    })
    if (!compiled) return { code: source, dependencies: preserveUnchangedNativeCSS ? [...dependencies] : [], transformed: false }
    const rendered = renderCompiledManifestCSS({
      manifest: compiled.resolutionManifest,
      nativeCSS: compiled.stylesheets.map(asset => asset.css),
      includeGeneratedCSS: false,
      emittedGlobals
    })
    const nativeCSS = compiled.stylesheets.map(asset => asset.css)
    // Own or referenced definitions make these globals this graph's alone. Text
    // equality proves the base manifest supplies the very same definitions.
    const sharedGlobals = generatedGlobals === 'shared' && Boolean(rendered.generatedCSS)
      && renderCompiledManifestCSS({ manifest: compileOptions.baseManifest, nativeCSS, includeGeneratedCSS: false, emittedGlobals }).generatedCSS === rendered.generatedCSS
    const inlinesGlobals = generatedGlobals !== 'separate' && !sharedGlobals
    const { css: code, sourceMap: codeMap } = renderDeliveredEntry(compiled, inlinesGlobals ? rendered : { ...rendered, generatedCSS: '' })
    return {
      code, transformed: true, dependencies: [...new Set([...prepared.dependencies, ...compiled.directives.dependencies])],
      ...(sharedGlobals ? { sharedGlobals } : {}),
      ...(generatedGlobals === 'separate' && rendered.generatedCSS ? { globalStylesheet: { css: rendered.generatedCSS } } : {}),
      stylesheets: compiled.stylesheets.filter(asset => asset.id !== compiled.entry).map(({ id, href, css, sourceMap }) => ({ id, href, css, sourceMap })),
      resources: compiled.resources,
      result: { ...compiled.directives, css: code, sourceMap: codeMap, generatedCSS: rendered.generatedCSS }
    }
  }
  const { dependencies, result, finalizedResult, outputMap } = await compileStylesheetResult(id, source, {
    ...compileOptions,
    preserveNativeSource: compileOptions.preserveNativeSource ?? native,
    preserveNativeCSS: true
  })
  if (native && !hasStylesheetResourceReferences(finalizedResult.resolutionManifestReference ?? finalizedResult.resolutionManifest, finalizedResult.css || result.nativeCSS || '')) {
    return { code: source, dependencies, transformed: false }
  }
  const renderedCSS = renderCompiledManifestCSS({
    manifest: finalizedResult.resolutionManifestReference ?? finalizedResult.resolutionManifest,
    nativeCSS: finalizedResult.css || result.nativeCSS,
    includeGeneratedCSS: false,
    emittedGlobals
  })
  const transformedResult = {
    ...result,
    dependencies,
    warnings: finalizedResult.warnings,
    notices: finalizedResult.notices,
    css: generatedGlobals === 'separate' ? renderedCSS.nativeCSS : renderedCSS.css,
    sourceMap: outputMap(generatedGlobals === 'separate' ? renderedCSS.nativeCSS : renderedCSS.css, generatedGlobals === 'separate' ? [] : renderedCSS.outputMappings),
    generatedCSS: renderedCSS.generatedCSS
  }
  return {
    code: transformedResult.css || transformedResult.nativeCSS || '',
    ...(generatedGlobals === 'separate' && renderedCSS.generatedCSS ? { globalStylesheet: { css: renderedCSS.generatedCSS } } : {}),
    dependencies: [...new Set([cleanStyleRequest(id), ...dependencies])],
    transformed: true,
    result: transformedResult
  }
}

export function getNativeCSS(result: { css?: string, generatedCSS?: string, nativeCSS?: string }) {
  if (result.nativeCSS !== undefined) return result.nativeCSS
  const css = result.css || ''
  const generatedCSS = result.generatedCSS || ''
  if (generatedCSS && css.endsWith(generatedCSS)) {
    return css.slice(0, -generatedCSS.length).trim()
  }
  return css
}

function hasCompiledStyleManifestInput(result: CompileCSSResult) {
  return Boolean(Object.keys(result.manifestInput || {}).length || result.styleDefinitions?.length)
}

export function getScannerClasses(scanner: ScannerState) {
  return filterCSSExtractionCandidates([...new Set([
    ...(scanner.latentClasses || []),
    ...(scanner.validClasses || []),
    ...(scanner.usedNativeClasses || []),
    ...(scanner.options.safelist || [])
  ])], scanner.options.blocklist)
}

function getStylesheetOptionClasses(
  options: StylesheetSourceOptions,
  manifest: MasterCSSManifest,
  projectDir = process.cwd()
) {
  const classes = new Set<string>(options.safelist || [])
  const tooling = createToolingSessionSync({ manifest })
  try {
    for (const sourcePath of resolveStylesheetSourcePaths(options, projectDir)) {
      const absolutePath = resolve(projectDir, sourcePath)
      const extracted = tooling.extractSource({ files: [{ source: absolutePath, content: readFileSync(absolutePath, 'utf-8') }] }).files[0]
      if (extracted.diagnostics.length) throw new Error(`${absolutePath}: ${extracted.diagnostics[0].message}`)
      for (const className of extracted.candidates) {
        classes.add(className)
      }
    }
  } finally {
    tooling.dispose()
  }
  return filterCSSExtractionCandidates([...classes], options.blocklist)
}

/** Default-discovery candidates outside a root's `@source not` files; caller-supplied classes have no files to exclude. */
function getDiscoveredClasses(scanner: ScannerState, directives: StylesheetSource['directives'], baseClasses: readonly string[], scanned: boolean) {
  if (!scanned || !directives.exclude.length || !scanner.sources) return baseClasses
  const policy = new SourcePolicy(scanner.cwd, { exclude: directives.exclude })
  const classes = new Set<string>(scanner.options.safelist || [])
  for (const { source, candidates } of scanner.sources) {
    if (policy.accepts(source, true)) for (const className of candidates) classes.add(className)
  }
  return filterCSSExtractionCandidates([...classes], scanner.options.blocklist)
}

/** The usage set a root prunes native CSS against: its explicit sources, or default discovery without its excluded files. */
function getStyleSourceClasses(
  scanner: ScannerState,
  styleSource: StylesheetSource,
  baseClasses: readonly string[],
  projectDir?: string,
  scanned = true
) {
  if (!hasStylesheetDirectives(styleSource.directives)) return baseClasses
  const scopedOptions = mergeStylesheetSourceOptions({ ...scanner.options, exclude: scanner.customOptions ? scanner.customOptions.exclude : scanner.options.exclude }, styleSource.directives)
  const classes = styleSource.directives.include.length
    ? getStylesheetOptionClasses(scopedOptions, scanner.css.manifest, projectDir)
    : [
      ...getDiscoveredClasses(scanner, styleSource.directives, baseClasses, scanned),
      ...(styleSource.directives.safelist || [])
    ]
  return filterCSSExtractionCandidates([...new Set(classes)], scopedOptions.blocklist)
}

/** The classes a root generates: default discovery and its explicit sources, narrowed by its `@source not` and `@blocklist`. */
function getStyleGeneratedClasses(
  scanner: ScannerState,
  styleSource: StylesheetSource,
  baseClasses: readonly string[],
  projectDir?: string,
  scanned = true
) {
  if (!hasStylesheetDirectives(styleSource.directives)) return baseClasses
  const scopedOptions = mergeStylesheetSourceOptions({ ...scanner.options, exclude: scanner.customOptions ? scanner.customOptions.exclude : scanner.options.exclude }, styleSource.directives)
  return filterCSSExtractionCandidates([...new Set([
    ...getDiscoveredClasses(scanner, styleSource.directives, baseClasses, scanned),
    ...getStyleSourceClasses(scanner, styleSource, baseClasses, projectDir, scanned)
  ])], scopedOptions.blocklist)
}


export async function registerStylesheetSource(
  scanner: ScannerState,
  stylesheetSources: StylesheetSources,
  id: string,
  source: string,
  options: RegisterStylesheetSourceOptions
): Promise<CompileCSSResult> {
  if (options.delivery) return registerDeliveredStylesheet(scanner, stylesheetSources, id, source, options)
  const filename = cleanStyleRequest(id)
  const prepared = await prepareStylesheetSource(filename, source, options)
  const compileOptions = {
    ...options,
    delivery: defaultCollectionDelivery(options.projectDir ?? scanner.cwd, {
      ...options, sourceMap: options.sourceMap ?? prepared.sourceMap
    })
  }
  return registerDeliveredStylesheet(scanner, stylesheetSources, filename, prepared.source, compileOptions, true)
}

function defaultCollectionDelivery(projectDir: string, options: CompileStylesheetOptions) {
  return {
    entryURL: pathToFileURL(resolve(projectDir, 'master.css')).href,
    stylesheetURL: (file: string, variant?: string) => pathToFileURL(variant ?? file).href,
    resourceURL: (file: string) => pathToFileURL(file).href,
    baseFile: options.baseFile,
    sourceMap: options.sourceMap,
    onDependency: options.onDependency
  }
}

function hasMasterCSSPackageSource(stylesheetSources?: StylesheetSources) {
  return Array.from(stylesheetSources?.values() || []).some((styleSource) => styleSource.masterCSS)
}

async function compileMasterCSSPackage(projectDir: string | undefined, options: CompileStylesheetOptions) {
  const graph = resolveMasterCSSPackageCompileSource(projectDir)
  const result = await compileStylesheet(graph.dependencies[0] || '@master/css', graph.source, options)
  return {
    ...result,
    dependencies: graph.dependencies
  }
}

function createEmptyExtractedCSSResult(css = ''): CreateExtractedCSSResult {
  return {
    css,
    emittedGlobals: { variables: {}, keyframes: {} }
  }
}

export async function createExtractedCSSResult(options: CreateExtractedCSSOptions): Promise<CreateExtractedCSSResult> {
  const {
    scanner,
    stylesheetSources,
    manifest: planOption,
    includeGeneratedCSS = true,
    includeNativeCSS = true,
    includeMasterBaseCSS = true,
    ...compileOptions
  } = options
  const classes = compileOptions.classes ?? getScannerClasses(scanner)
  const scanned = !compileOptions.classes
  if (compileOptions.delivery || (stylesheetSources?.size && [...stylesheetSources.values()].every(source => source.graph))) {
    const inlineImports = !compileOptions.delivery
    return composeDeliveredStylesheets(stylesheetSources ?? new Map(), {
      ...compileOptions, delivery: compileOptions.delivery ?? defaultCollectionDelivery(compileOptions.projectDir ?? scanner.cwd, compileOptions),
      manifest: planOption, includeGeneratedCSS, includeNativeCSS, includeMasterBaseCSS
    }, classes, source => getStyleSourceClasses(scanner, source, classes, compileOptions.projectDir ?? scanner.cwd, scanned), inlineImports,
    source => getStyleGeneratedClasses(scanner, source, classes, compileOptions.projectDir ?? scanner.cwd, scanned))
  }

  if (!planOption && !compileOptions.classes && !stylesheetSources?.size) {
    return createEmptyExtractedCSSResult(includeGeneratedCSS ? scanner.css.text : '')
  }

  const hasMasterCSS = hasMasterCSSPackageSource(stylesheetSources)
  const explicitPlan = planOption
  const masterCSSResult = hasMasterCSS
    ? await compileMasterCSSPackage(compileOptions.projectDir, compileOptions)
    : undefined
  const entryStyleResults = await Promise.all(
    Array.from(stylesheetSources || [])
      .map(([id, styleSource]) => compileStylesheet(id, styleSource.source, {
        ...compileOptions,
        references: styleSource.references,
        pruneNativeCSS: styleSource.pruneNativeCSS,
        classes: styleSource.pruneNativeCSS
          ? getStyleSourceClasses(scanner, styleSource, classes, compileOptions.projectDir ?? scanner.cwd, scanned)
          : undefined
      }))
  )
  const styleResults = [
    ...(masterCSSResult ? [masterCSSResult] : []),
    ...entryStyleResults
  ]
  let mergedPlan = explicitPlan ?? compileOptions.baseManifest
  const finalizedStyleResults = new Map<CompileCSSResult, ReturnType<typeof createManifestFromCSSResult>>()
  for (const result of styleResults) {
    if (!hasCompiledStyleManifestInput(result)) continue
    const finalizedResult = createManifestFromCSSResult(result, {
      ...compileOptions,
      baseManifest: mergedPlan
    })
    mergedPlan = finalizedResult.manifest
    finalizedStyleResults.set(result, finalizedResult)
  }
  const nativeCSS = [
    ...(includeMasterBaseCSS
      ? [
        ...(masterCSSResult ? [getNativeCSS(finalizedStyleResults.get(masterCSSResult) || masterCSSResult)] : [])
      ]
      : []),
    ...(includeNativeCSS
      ? entryStyleResults
        .map((result: CompileCSSResult) => finalizedStyleResults.get(result)?.css || result.nativeCSS)
        .filter(Boolean)
      : [])
  ]
  const generatedClasses = new Set(stylesheetSources?.size ? [] : classes)
  for (const styleSource of stylesheetSources?.values() || []) {
    for (const className of getStyleGeneratedClasses(scanner, styleSource, classes, compileOptions.projectDir ?? scanner.cwd, scanned)) {
      generatedClasses.add(className)
    }
  }
  const renderedCSS = renderCompiledManifestCSS({
    manifest: mergedPlan,
    nativeCSS,
    classNames: generatedClasses,
    includeGeneratedCSS
  })
  return {
    css: renderedCSS.css,
    emittedGlobals: renderedCSS.emittedGlobals
  }
}

export async function createExtractedCSS(options: CreateExtractedCSSOptions) {
  return (await createExtractedCSSResult(options)).css
}
