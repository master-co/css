/** @internal Node filesystem and package inputs for the Rust import graph. */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { cssFileError, withCSSFileOwner, type CSSFileOwner } from './file-errors'
import { fileStats } from './file-stamps'

const require = createRequire(import.meta.url)
const MASTER_CSS_PACKAGE_ID = '@master/css'
const MASTER_CSS_PACKAGE_IDS = new Set([MASTER_CSS_PACKAGE_ID, '@master/css-preset'])

interface CSSPackageJSON {
  name?: unknown
  style?: unknown
  exports?: unknown
}

export interface PrepareCSSImportGraphOptions {
  projectDir?: string
  expandPackageImports?: boolean
  onDependency?: (file: string) => void
  resolveNodePackageImports?: boolean
  signal?: AbortSignal
  baseFile?: string
  sourceMap?: string
}

type AnalyzeDependencies = (source: string) => { imports: { source: string, start: number, end: number }[] }

/** Source supplied by a host loader; virtual IDs retain their null prefix. */
export interface CSSImportSource {
  readonly id: string
  readonly source: string
  /** Real source owner for relative imports, references, resource URLs and source patterns, if any. */
  readonly baseFile?: string
  /** Serialized source map v3 for original reference origins in prepared CSS. */
  readonly sourceMap?: string
}

/** undefined uses Node fallback; null preserves an external import verbatim. */
export type CSSImportFileResolver = (specifier: string, importer: string) =>
  string | CSSImportSource | null | undefined | Promise<string | CSSImportSource | null | undefined>

export function normalizeStylesheetGraphID(id: string) {
  return id.startsWith('\0') ? id : resolve(id)
}

/** The paths resolutions looked for, while {@link collectResolutionProbes} runs one. */
let probes: Set<string> | undefined

function probe(file: string) {
  probes?.add(file)
  return existsSync(file)
}

/** Adds the paths a reused result depends on to the resolution that reuses it. */
export function noteResolutionProbes(files: Iterable<string>) {
  if (probes) for (const file of files) probes.add(file)
}

/**
 * Runs a synchronous resolution and returns the package manifests and candidate
 * files that decided it, including the missing ones: creating or editing one can
 * change the result without changing any stylesheet it read.
 */
export function collectResolutionProbes<T>(run: () => T): { result: T, probed: ReadonlySet<string> } {
  const outer = probes
  const probed = probes = new Set<string>()
  try {
    return { result: run(), probed }
  } finally {
    probes = outer
    noteResolutionProbes(probed)
  }
}

/** A percent sign that starts no valid sequence is part of the name CSS gives a file. */
function decodablePathname(pathname: string) {
  return pathname.replace(/(?:%[\da-f]{2})+|%/gi, (run) => {
    try {
      // The bundler drops a decode whose result is unused, and its error with it.
      return decodeURIComponent(run) && run
    } catch {
      return run.replaceAll('%', '%25')
    }
  })
}

/** The local file a stylesheet URL names. */
export function localFilePath(url: URL) {
  const file = new URL(url)
  file.pathname = decodablePathname(url.pathname)
  return fileURLToPath(file)
}

/** Whether the import graph inlines an import. A bare specifier is local only next to its importer. */
export function isExpandableImportSource(source: string, fromFile?: string) {
  if (source.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(source)) return false
  if (extname(decodeURIComponent(decodablePathname(new URL(source, 'file:///').pathname))).toLowerCase() !== '.css') return false
  return source.startsWith('./') || source.startsWith('../') || Boolean(fromFile && probe(resolveRelativeCSSFile(source, fromFile)))
}

/** The largest stylesheet the Node import graph reads, matching the Rust project loader. */
const MAX_CSS_FILE_BYTES = 16 << 20

/** Devices, FIFOs and huge files would read forever or exhaust memory. */
export function readCSSFileSync(file: string, owner: CSSFileOwner = { file }) {
  const stats = withCSSFileOwner(owner, () => statSync(file))
  if (!stats.isFile()) throw cssFileError(`CSS file is not a regular file: ${file}`, owner)
  if (stats.size > MAX_CSS_FILE_BYTES) throw cssFileError(`CSS file is larger than ${MAX_CSS_FILE_BYTES >> 20} MiB: ${file}`, owner)
  return withCSSFileOwner(owner, () => readFileSync(file, 'utf8'))
}

/** Rejects a file a stylesheet names that does not exist, before anything reads it. */
export function assertFileExists(file: string, owner: CSSFileOwner, kind = 'CSS file') {
  if (!existsSync(file)) throw cssFileError(`${kind} not found: ${file} (ENOENT)`, owner)
}

/** Rejects existing resources that are not regular files; missing files stay the caller's error. */
export function assertRegularResourceFile(file: string) {
  const stats = fileStats(file)
  if (stats && !stats.isFile()) throw new Error(`Stylesheet resource is not a regular file: ${file}`)
}

export function resolveRelativeCSSFile(source: string, fromFile: string) {
  // CSS URLs use URL pathname encoding and request suffixes; the Node host owns
  // mapping these decoded CSS specifiers to local filesystem names.
  return localFilePath(new URL(source, pathToFileURL(fromFile)))
}

const jsonFiles = new Map<string, { mtimeMs: number, size: number, value: unknown }>()

/** Package manifests are read for every stylesheet; reuse one until it changes. */
function readJSONFile<T>(file: string) {
  const { mtimeMs, size } = statSync(file)
  const cached = jsonFiles.get(file)
  if (cached && cached.mtimeMs === mtimeMs && cached.size === size) return cached.value as T
  const value = JSON.parse(readFileSync(file, 'utf-8')) as T
  jsonFiles.set(file, { mtimeMs, size, value })
  return value
}

function findPackageRoot(entryFile: string, packageName: string) {
  let directory = dirname(entryFile)
  while (true) {
    const packageJSONFile = resolve(directory, 'package.json')
    if (probe(packageJSONFile)) {
      try {
        const packageJSON = readJSONFile<CSSPackageJSON>(packageJSONFile)
        if (packageJSON.name === packageName) {
          return {
            directory,
            packageJSON
          }
        }
      } catch {
        // Keep walking up in case this is not the package root.
      }
    }
    const parentDirectory = dirname(directory)
    if (parentDirectory === directory) return
    directory = parentDirectory
  }
}

/**
 * Package file identity survives checkout, installation and publication paths:
 * the nearest named package plus the package-relative path. Keyframe IDs hash
 * this owner into delivered CSS, so absolute paths remain only without a name.
 */
export function stylesheetResourceOwner(file: string): string {
  if (!isAbsolute(file)) return file
  try { file = realpathSync(file) } catch { /* Virtual and preprocessed sources retain their supplied identity. */ }
  let directory = dirname(file)
  while (true) {
    const manifest = resolve(directory, 'package.json')
    if (probe(manifest)) {
      try {
        const { name } = readJSONFile<CSSPackageJSON>(manifest)
        if (typeof name === 'string' && name) return `${name}/${relative(directory, file).replace(/\\/g, '/')}`
      } catch { /* A malformed manifest names no package. */ }
      // Nameless manifests, such as nested `{"type":"module"}` files, defer to an enclosing package.
    }
    const parent = dirname(directory)
    if (parent === directory) return file
    directory = parent
  }
}

function resolvePackageDirectory(directory: string) {
  try {
    return realpathSync(directory)
  } catch {
    return directory
  }
}

function findNodeModulesPackageRoot(baseDirectory: string, packageName: string) {
  let directory = resolve(baseDirectory)
  const packagePath = packageName.split('/')
  while (true) {
    const packageJSONFile = resolve(directory, 'node_modules', ...packagePath, 'package.json')
    if (probe(packageJSONFile)) {
      try {
        const packageJSON = readJSONFile<CSSPackageJSON>(packageJSONFile)
        if (packageJSON.name === packageName) {
          return {
            directory: resolvePackageDirectory(dirname(packageJSONFile)),
            packageJSON
          }
        }
      } catch {
        // Keep walking up in case this is not the package root.
      }
    }
    const parentDirectory = dirname(directory)
    if (parentDirectory === directory) return
    directory = parentDirectory
  }
}

function resolvePackageRoot(packageName: string, fromFile: string, projectDir?: string) {
  const searchDirectories = [
    projectDir,
    dirname(resolve(projectDir || '', fromFile)),
    process.cwd()
  ].filter((directory): directory is string => typeof directory === 'string')

  for (const directory of new Set(searchDirectories)) {
    const packageRoot = findNodeModulesPackageRoot(directory, packageName)
    if (packageRoot) return packageRoot
  }

  const resolver = createProjectRequire(fromFile, projectDir)
  let packageEntryFile: string
  try {
    packageEntryFile = resolver.resolve(packageName)
  } catch {
    // Node resolves this package at runtime; the ignore comment keeps bundlers from
    // treating the dynamic specifier as a build-time dependency.
    packageEntryFile = require.resolve(/* webpackIgnore: true */ packageName)
  }
  return findPackageRoot(packageEntryFile, packageName)
}

function getPackageStyleEntry(packageJSON: CSSPackageJSON) {
  if (typeof packageJSON.style === 'string') return packageJSON.style
  if (!packageJSON.exports || typeof packageJSON.exports !== 'object') return
  const rootExport = (packageJSON.exports as Record<string, unknown>)['.']
  if (!rootExport || typeof rootExport !== 'object') return
  const styleExport = (rootExport as Record<string, unknown>).style
  return typeof styleExport === 'string' ? styleExport : undefined
}

function createProjectRequire(fromFile: string, projectDir?: string) {
  return createRequire(resolve(projectDir || dirname(fromFile), 'package.json'))
}

export function resolveMasterCSSPackageEntryFile(importSource: string, fromFile = resolve('master.css'), projectDir?: string) {
  if (!MASTER_CSS_PACKAGE_IDS.has(importSource)) return
  const packageRoot = resolvePackageRoot(importSource, fromFile, projectDir)
  if (!packageRoot) return
  const styleEntry = getPackageStyleEntry(packageRoot.packageJSON)
  if (!styleEntry) return
  const styleFile = resolve(packageRoot.directory, styleEntry)
  if (!probe(styleFile)) {
    throw new Error(`${importSource} CSS style entry was not found: ${styleFile}`)
  }
  return styleFile
}

export interface PreparedCSSImportGraph {
  resourceOwners?: Record<string, string>
  entry: string
  files: Record<string, string>
  edges: { from: string, specifier: string, resolved: string }[]
  /** Node package CSS keeps its native rules when a surrounding project is pruned. */
  packageFiles?: string[]
  baseFiles?: Record<string, string>
  sourceMaps?: Record<string, string>
}

/** CSS bundlers resolve a stylesheet import through these package export conditions. */
const STYLESHEET_EXPORT_CONDITIONS = new Set(['style', 'default'])

/** Node's export target resolution under the stylesheet conditions; null excludes the path. */
function resolveExportTarget(target: unknown, match: string | undefined): string | null | undefined {
  if (typeof target === 'string') {
    // An invalid target, such as one that leaves the package, falls through to the next fallback.
    const resolved = match === undefined ? target : target.replaceAll('*', match)
    const segments = resolved.split(/[\\/]/).slice(1)
    if (!target.startsWith('./') || segments.some(segment => ['', '.', '..', 'node_modules'].includes(segment.toLowerCase()))) return
    return resolved
  }
  if (target === null) return null
  if (typeof target !== 'object') return
  // An array lists fallbacks; a conditions object is read in its own key order.
  const candidates = Array.isArray(target)
    ? target
    : Object.entries(target).filter(([condition]) => STYLESHEET_EXPORT_CONDITIONS.has(condition)).map(([, value]) => value)
  for (const candidate of candidates) {
    const resolved = resolveExportTarget(candidate, match)
    if (resolved !== undefined) return resolved
  }
}

/** The package-relative target `exports` gives `subpath` (`.` or `./…`), as Node matches subpath patterns. */
function resolvePackageExports(exports: unknown, subpath: string) {
  const subpaths = typeof exports === 'object' && exports !== null && !Array.isArray(exports)
    && Object.keys(exports).some(key => key.startsWith('.'))
    ? exports as Record<string, unknown>
    : { '.': exports }
  if (Object.hasOwn(subpaths, subpath) && !subpath.includes('*')) return resolveExportTarget(subpaths[subpath], undefined)
  let best: { key: string, base: string, match: string } | undefined
  for (const key of Object.keys(subpaths)) {
    const star = key.indexOf('*')
    if (star < 0 || star !== key.lastIndexOf('*')) continue
    const base = key.slice(0, star)
    const trailer = key.slice(star + 1)
    if (subpath === base || !subpath.startsWith(base)) continue
    if (trailer && !(subpath.endsWith(trailer) && subpath.length >= key.length)) continue
    if (best && (best.base.length > base.length || (best.base.length === base.length && best.key.length >= key.length))) continue
    best = { key, base, match: subpath.slice(base.length, subpath.length - trailer.length) }
  }
  return best && resolveExportTarget(subpaths[best.key], best.match)
}

/**
 * The target a bare specifier names in its package's `exports` under the `style`, then `default`
 * condition, or in its `style` field. Undefined leaves the specifier to Node resolution.
 */
function resolvePackageStylesheet(specifier: string, fromFile: string) {
  const parts = specifier.split('/')
  const nameLength = specifier.startsWith('@') ? 2 : 1
  if (parts.length < nameLength || parts.slice(0, nameLength).some(part => !part)) return
  const root = findNodeModulesPackageRoot(dirname(fromFile), parts.slice(0, nameLength).join('/'))
  if (!root) return
  const subpath = ['.', ...parts.slice(nameLength)].join('/')
  const { exports, style } = root.packageJSON
  const target = exports !== undefined && exports !== null
    ? resolvePackageExports(exports, subpath)
    : subpath === '.' && typeof style === 'string' ? style : undefined
  return target ? resolve(root.directory, target) : undefined
}

/**
 * The CSS file a bare package import names, as a CSS bundler resolves it: the package's `style`
 * export condition, then `default`, or its `style` field, before Node's own resolution.
 */
export function resolveNodePackageCSS(importSource: string, fromFile: string) {
  if (importSource.startsWith('.') || importSource.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(importSource)) return
  const stylesheet = isAbsolute(fromFile) ? resolvePackageStylesheet(importSource, fromFile) : undefined
  if (stylesheet) return extname(stylesheet).toLowerCase() === '.css' ? stylesheet : undefined
  try {
    const file = createRequire(fromFile).resolve(importSource)
    if (extname(file).toLowerCase() === '.css') return file
  } catch {
    // Unresolved specifiers remain external; a build host can report its policy.
  }
}

/** A bare alias is not package ownership; verify the resolved file's package root. */
function isResolvedPackageCSS(specifier: string, importer: string, file: string, projectDir?: string) {
  if (specifier.startsWith('.') || specifier.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(specifier)) return false
  const packageName = specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')
  try {
    const root = resolvePackageRoot(packageName, importer, projectDir)
    if (!root) return false
    const path = relative(resolvePackageDirectory(root.directory), resolvePackageDirectory(file))
    return path !== '..' && !path.startsWith('../') && !path.startsWith('..\\') && !isAbsolute(path)
  } catch {
    return false
  }
}

function resolvePreparedImport(importSource: string, file: string, options: PrepareCSSImportGraphOptions) {
  const packageFile = options.expandPackageImports !== false
    ? resolveMasterCSSPackageEntryFile(importSource, file, options.projectDir) : undefined
  const nodePackageFile = !packageFile && options.resolveNodePackageImports ? resolveNodePackageCSS(importSource, file) : undefined
  if (packageFile || nodePackageFile || isExpandableImportSource(importSource, file)) {
    return { file: packageFile || nodePackageFile || resolveRelativeCSSFile(importSource, file), packageCSS: Boolean(nodePackageFile) }
  }
}

function prepareCSSImportGraphFile(
  file: string,
  graph: PreparedCSSImportGraph,
  visited: Set<string>,
  options: PrepareCSSImportGraphOptions,
  sourceOverride: string | undefined,
  analyzeDependencies: AnalyzeDependencies,
  packageCSS = false,
  importer?: CSSFileOwner
): void {
  const absoluteFile = resolve(file)
  options.onDependency?.(absoluteFile)
  if (packageCSS && !graph.packageFiles?.includes(absoluteFile)) (graph.packageFiles ??= []).push(absoluteFile)
  if (sourceOverride === undefined) assertFileExists(absoluteFile, importer ?? { file: absoluteFile })
  if (visited.has(absoluteFile)) return
  visited.add(absoluteFile)

  const source = sourceOverride ?? readCSSFileSync(absoluteFile, importer)
  graph.files[absoluteFile] = source
  ;(graph.resourceOwners ??= {})[absoluteFile] = stylesheetResourceOwner(absoluteFile)
  const analysis = analyzeDependencies(source)
  for (const importStatement of analysis.imports) {
    const importSource = importStatement.source
    const statement = { file: absoluteFile, source, range: importStatement }
    const imported = withCSSFileOwner(statement, () => resolvePreparedImport(importSource, absoluteFile, options))
    if (imported) {
      const importedFile = imported.file
      graph.edges.push({
        from: absoluteFile,
        specifier: importSource,
        resolved: importedFile
      })
      prepareCSSImportGraphFile(importedFile, graph, visited, options, undefined, analyzeDependencies, packageCSS || imported.packageCSS, statement)
    }
  }
}

export function prepareCSSImportGraph(
  file: string,
  source: string | undefined,
  options: PrepareCSSImportGraphOptions,
  analyzeDependencies: AnalyzeDependencies
): PreparedCSSImportGraph {
  const graph: PreparedCSSImportGraph = { entry: resolve(file), files: {}, edges: [] }
  prepareCSSImportGraphFile(graph.entry, graph, new Set(), options, source, analyzeDependencies)
  return graph
}

/** Async build-host file resolution, sharing Node fallback and Rust dependency analysis. */
export async function prepareCSSImportGraphWithResolver(
  file: string, source: string, options: PrepareCSSImportGraphOptions,
  analyzeDependencies: AnalyzeDependencies, resolveImport: CSSImportFileResolver
): Promise<PreparedCSSImportGraph> {
  const graph: PreparedCSSImportGraph = { entry: normalizeStylesheetGraphID(file), files: {}, edges: [] }
  if (options.sourceMap) graph.sourceMaps = { [graph.entry]: options.sourceMap }
  if (options.baseFile) {
    if (!isAbsolute(options.baseFile)) throw new TypeError('A stylesheet source baseFile must be an absolute filesystem path.')
    graph.baseFiles = { [graph.entry]: options.baseFile }
  }
  const pending: { file: string, source?: string, packageCSS: boolean, importer?: CSSFileOwner }[] = [{ file: graph.entry, source, packageCSS: false }]
  const visited = new Set<string>()
  while (pending.length) {
    options.signal?.throwIfAborted()
    const item = pending.pop()!
    options.onDependency?.(item.file)
    if (item.packageCSS && !graph.packageFiles?.includes(item.file)) (graph.packageFiles ??= []).push(item.file)
    if (visited.has(item.file)) continue
    visited.add(item.file)
    if (item.source === undefined) assertFileExists(item.file, item.importer ?? { file: item.file })
    const text = item.source ?? readCSSFileSync(item.file, item.importer)
    graph.files[item.file] = text
    ;(graph.resourceOwners ??= {})[item.file] = stylesheetResourceOwner(graph.baseFiles?.[item.file] ?? item.file)
    const children: typeof pending = []
    for (const importStatement of analyzeDependencies(text).imports) {
      const specifier = importStatement.source
      const statement = { file: item.file, source: text, range: importStatement }
      const resolved = await resolveImport(specifier, item.file)
      options.signal?.throwIfAborted()
      if (resolved === null) continue
      const supplied = typeof resolved === 'object' ? resolved : undefined
      const id = supplied?.id ?? resolved
      if (typeof id === 'string' && !isAbsolute(id) && !(supplied && id.startsWith('\0'))) throw new TypeError('A stylesheet import resolver must return an absolute filesystem path or a source with a virtual ID.')
      if (supplied?.baseFile && !isAbsolute(supplied.baseFile)) throw new TypeError('A stylesheet source baseFile must be an absolute filesystem path.')
      const importer = graph.baseFiles?.[item.file] ?? item.file
      const owner = supplied?.baseFile ?? (id as string)
      const imported = resolved === undefined ? withCSSFileOwner(statement, () => resolvePreparedImport(specifier, importer, options))
        : { file: normalizeStylesheetGraphID(id as string), packageCSS: isAbsolute(owner) && isResolvedPackageCSS(specifier, importer, owner, options.projectDir) }
      if (!imported) continue
      if (supplied?.baseFile) (graph.baseFiles ??= {})[imported.file] = supplied.baseFile
      if (supplied?.sourceMap) (graph.sourceMaps ??= {})[imported.file] = supplied.sourceMap
      graph.edges.push({ from: item.file, specifier, resolved: imported.file })
      children.push({ file: imported.file, source: supplied?.source, packageCSS: item.packageCSS || imported.packageCSS, importer: statement })
    }
    pending.push(...children.reverse())
  }
  return graph
}
