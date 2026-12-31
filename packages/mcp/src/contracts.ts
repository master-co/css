import { readFile, realpath, stat } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { glob } from 'tinyglobby'
import { isContained } from './paths'
import type MasterCSSMCPContext from './context'
import { startChecker, type CheckedFile } from './contract-checker'
import { closest, searchContracts } from './contract-search'
import { loadWorkspaceManifest, manifestMetadata } from './project'
import { limitReport, omittedNote } from './report-limits'
import { getErrorMessage } from './result'
import { resolveSourceFiles } from './scan'
import { createMCPToolingSession, lintClassName } from './tooling-session'

/**
 * Contracts of a design system built on Master CSS.
 *
 * A package declares them in its package.json:
 *   "masterCSS": { "contracts": "./dist/contracts.json", "check": "./check/index.js", "essentials": ["use", "classes"] }
 * `contracts` names a JSON file holding `{ contracts: [...] }`; the optional `check` names an ES module
 * exporting `check(source, contracts, { knows, strict })`, or `checkProject(files, contracts, options)` to see
 * all files at once; the optional `essentials` names the contract fields a reader needs first. A project adds or
 * replaces contracts with its own JSON files, and a library checking itself declares its `check` in the
 * workspace's own package.json. This module only reads that protocol: it knows no design system by name.
 */

const CONTRACT_REPORT_VERSION = 2
const MAX_CONTRACT_FILE_BYTES = 16 * 1024 * 1024
const MAX_PROJECT_CONTRACT_FILES = 2000
const MAX_CHECK_FILES = 5000
const MAX_CHECK_FILE_BYTES = 2 * 1024 * 1024
export const MAX_CHECK_CONTENT_LENGTH = MAX_CHECK_FILE_BYTES
const DEFAULT_CHECK_PATTERNS = ['**/*.{html,htm,jsx,tsx,svelte,astro,vue,mdx,php}']
const DEFAULT_IGNORE_PATTERNS = ['**/node_modules/**', 'node_modules']
const PACKAGE_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i
const NO_CONTRACTS_NOTE = 'No dependency of this workspace declares "masterCSS.contracts" in its package.json, and the project defines no contracts of its own.'
/** A list up to this long gives each contract's whole `use`; a longer one its first sentence. */
const MAX_DETAILED_ENTRIES = 12
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies'] as const


type JSONRecord = Record<string, unknown>
interface ContractOwner { package: string, version: string | null }
export type ContractSource = ({ kind: 'package' } & ContractOwner) | { kind: 'project', file: string, replaces?: ContractOwner }
interface Contract extends JSONRecord { name: string, classes: unknown[] }
interface LoadedContract {
  contract: Contract
  source: ContractSource
  /** The library whose checker reads this contract: its own, or the one a project contract replaces. */
  library?: string
}
interface ContractLibrary { name: string, version: string | null, count: number, checkPath?: string, essentials: string[] }
interface ContractWarning { code: string, phase: 'contract-discovery', severity: 'warning', message: string }
interface ContractDiagnostic {
  code: string
  severity: 'error' | 'warning' | 'info'
  message: string
  line: number
  column: number
  className?: string
  contract?: string
  /** How to fix it, in the checker's own words. */
  hint?: string
  /** The package whose checker reported it. */
  source: string
}

export interface ListContractsOptions { query?: string, tier?: string, category?: string }
export interface GetContractOptions { name?: string, names?: string[], fields?: string[] }
export interface CheckContractsOptions { content?: string, filePath?: string, patterns?: string[] }

const record = (value: unknown): JSONRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as JSONRecord : {}
const text = (value: unknown) => typeof value === 'string' && value ? value : undefined
const strings = (value: unknown) => (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && item.length > 0)
const posix = (path: string) => path.replaceAll('\\', '/')

function inside(directory: string, filePath: string) {
  return filePath !== directory && isContained(directory, filePath)
}

async function readJSON(filePath: string): Promise<{ value: unknown } | { error: string, missing: boolean }> {
  try {
    if ((await stat(filePath)).size > MAX_CONTRACT_FILE_BYTES) return { error: `larger than ${MAX_CONTRACT_FILE_BYTES} bytes`, missing: false }
    return { value: JSON.parse(await readFile(filePath, 'utf8')) }
  } catch (error) {
    return { error: getErrorMessage(error), missing: record(error).code === 'ENOENT' }
  }
}

/** A file inside a package directory, with links resolved so a path cannot leave the package. */
async function resolveInside(directory: string, path: string) {
  if (isAbsolute(path)) return undefined
  try {
    const filePath = await realpath(resolve(directory, path))
    return inside(directory, filePath) && (await stat(filePath)).isFile() ? filePath : undefined
  } catch {
    return undefined
  }
}

/** Where Node resolves a bare package name from the root, without requiring an exported package.json. */
async function findPackageDirectory(root: string, name: string) {
  for (let directory = root; ; directory = dirname(directory)) {
    const manifest = join(directory, 'node_modules', name, 'package.json')
    if ((await stat(manifest).catch(() => undefined))?.isFile()) return realpath(dirname(manifest))
    if (dirname(directory) === directory) return undefined
  }
}

const exists = (path: string) => stat(path).then(() => true, () => false)

/** The nearest ancestor that roots a workspace, without leaving the repository that holds the root. */
async function findWorkspaceRoot(root: string) {
  if (await exists(join(root, '.git'))) return undefined
  for (let directory = dirname(root); directory !== dirname(directory); directory = dirname(directory)) {
    const manifest = await readJSON(join(directory, 'package.json'))
    const pkg = record('value' in manifest ? manifest.value : undefined)
    if (pkg.workspaces || await exists(join(directory, 'pnpm-workspace.yaml'))) return { directory, pkg }
    if (await exists(join(directory, '.git'))) return undefined
  }
  return undefined
}

const isContract = (value: unknown): value is Contract => typeof record(value).name === 'string' && record(value).name !== '' && Array.isArray(record(value).classes)

/** One contract, or the contracts of a `{ contracts: [...] }` file. Anything else holds none. */
function contractsIn(value: unknown) {
  if (isContract(value)) return [value]
  const { contracts } = record(value)
  return Array.isArray(contracts) ? contracts.filter(isContract) : []
}

const classNamesOf = (contract: Contract) => contract.classes.flatMap(entry => text(record(entry).name) ?? [])

/** The libraries among the dependencies a package.json declares, resolved from its directory. */
async function readLibraries(root: string, pkg: JSONRecord, libraries: ContractLibrary[], merged: Map<string, LoadedContract>, warn: (code: string, message: string) => void) {
  for (const dependency of new Set(DEPENDENCY_FIELDS.flatMap(field => Object.keys(record(pkg[field]))))) {
    if (!PACKAGE_NAME.test(dependency)) continue
    const directory = await findPackageDirectory(root, dependency)
    if (!directory) continue
    const manifest = await readJSON(join(directory, 'package.json'))
    if (!('value' in manifest)) continue
    const pkg = record(manifest.value)
    const declared = record(pkg.masterCSS)
    const contractPaths = strings(declared.contracts)
    if (!contractPaths.length) continue
    const owner = { package: text(pkg.name) ?? dependency, version: text(pkg.version) ?? null }
    // Two dependency names may resolve to one package, such as an alias beside the package itself.
    if (libraries.some(library => library.name === owner.package)) continue
    const library: ContractLibrary = { name: owner.package, version: owner.version, count: 0, essentials: strings(declared.essentials) }
    for (const path of contractPaths) {
      const filePath = await resolveInside(directory, path)
      const file = filePath ? await readJSON(filePath) : { error: 'not a file inside the package', missing: true }
      if (!('value' in file)) {
        warn('CONTRACT_FILE_UNREADABLE', `${owner.package} declares masterCSS.contracts "${path}", which could not be read: ${file.error}`)
        continue
      }
      for (const contract of contractsIn(file.value)) {
        library.count++
        const existing = merged.get(contract.name)
        if (existing) {
          const other = existing.source.kind === 'package' ? existing.source.package : existing.source.file
          if (other !== owner.package) warn('CONTRACT_NAME_COLLISION', `${owner.package} and ${other} both declare a contract named "${contract.name}"; ${other} is kept.`)
          continue
        }
        merged.set(contract.name, { contract, source: { kind: 'package', ...owner }, library: owner.package })
      }
    }
    const check = text(declared.check)
    if (check) {
      // Only a file of the declaring dependency may ever be imported as a checker.
      library.checkPath = await resolveInside(directory, check)
      if (!library.checkPath) warn('CONTRACT_CHECKER_UNRESOLVED', `${owner.package} declares masterCSS.check "${check}", which is not a file inside the package.`)
    }
    libraries.push(library)
  }
}

/** Read every contract that applies to the workspace. Nothing here executes package or project code. */
export async function discoverContracts(context: MasterCSSMCPContext) {
  const warnings: ContractWarning[] = []
  const warn = (code: string, message: string) => { warnings.push({ code, phase: 'contract-discovery', severity: 'warning', message }) }
  const rootManifest = await readJSON(join(context.root, 'package.json'))
  if (!('value' in rootManifest) && !rootManifest.missing) warn('CONTRACT_PACKAGE_JSON_UNREADABLE', `The workspace package.json could not be read: ${rootManifest.error}`)
  const rootPackage = record('value' in rootManifest ? rootManifest.value : undefined)

  const libraries: ContractLibrary[] = []
  const merged = new Map<string, LoadedContract>()
  await readLibraries(context.root, rootPackage, libraries, merged, warn)
  // An app of a monorepo often leaves its design system to the dependencies of the workspace root.
  if (!libraries.length) {
    const workspace = await findWorkspaceRoot(context.root)
    if (workspace) await readLibraries(workspace.directory, workspace.pkg, libraries, merged, warn)
  }

  // The project's own contracts: globs of the root package.json, and the directory and globs of master-ui.json.
  const patterns = strings(record(rootPackage.masterCSS).contracts)
  const settingsFile = await readJSON(join(context.root, 'master-ui.json'))
  if ('value' in settingsFile) {
    const settings = record(settingsFile.value)
    patterns.push(`${text(settings.directory) ?? 'ui'}/*.json`, ...strings(settings.contracts))
  } else if (!settingsFile.missing) {
    warn('CONTRACT_SETTINGS_UNREADABLE', `master-ui.json could not be read: ${settingsFile.error}`)
  }
  const accepted: string[] = []
  for (const pattern of new Set(patterns.map(pattern => posix(pattern).replace(/^(?:\.\/)+/, '').replace(/\/{2,}/g, '/')))) {
    try {
      context.validateGlobPatterns([pattern])
      accepted.push(pattern)
    } catch (error) {
      warn('CONTRACT_PATTERN_REJECTED', getErrorMessage(error))
    }
  }
  const files = accepted.length
    ? (await glob(accepted, { cwd: context.root, expandDirectories: false, ignore: DEFAULT_IGNORE_PATTERNS, onlyFiles: true, followSymbolicLinks: false })).sort()
    : []
  if (files.length > MAX_PROJECT_CONTRACT_FILES) {
    warn('CONTRACT_FILES_TRUNCATED', `The project's contract patterns match ${files.length} files; only the first ${MAX_PROJECT_CONTRACT_FILES} are read.`)
    files.length = MAX_PROJECT_CONTRACT_FILES
  }
  for (const file of files) {
    const filePath = await context.resolveExistingFile(file).catch(() => undefined)
    const parsed = filePath ? await readJSON(filePath) : undefined
    // A JSON file that is not a contract is someone else's file: leave it alone.
    if (!parsed || !('value' in parsed)) continue
    for (const contract of contractsIn(parsed.value)) {
      const previous = merged.get(contract.name)
      const replaces = previous?.source.kind === 'package'
        ? { package: previous.source.package, version: previous.source.version }
        : previous?.source.replaces
      merged.set(contract.name, {
        contract,
        source: { kind: 'project', file: posix(file), ...(replaces ? { replaces } : {}) },
        library: previous?.library
      })
    }
  }

  // A library in its own repository checks its contracts with the checker it ships.
  const ownCheck = text(record(rootPackage.masterCSS).check)
  if (ownCheck) {
    const checkPath = await resolveInside(await realpath(context.root), ownCheck)
    if (checkPath) {
      const name = text(rootPackage.name) ?? 'workspace'
      const own: ContractLibrary = { name, version: text(rootPackage.version) ?? null, count: 0, checkPath, essentials: strings(record(rootPackage.masterCSS).essentials) }
      for (const item of merged.values()) {
        if (item.source.kind === 'project' && !item.library) { item.library = name; own.count++ }
      }
      libraries.unshift(own)
    } else {
      warn('CONTRACT_CHECKER_UNRESOLVED', `The workspace package.json declares masterCSS.check "${ownCheck}", which is not a file inside the workspace.`)
    }
  }
  return { libraries, contracts: [...merged.values()], warnings }
}

const describeLibrary = ({ name, version, count, checkPath }: ContractLibrary) => ({ name, version, count, checker: Boolean(checkPath) })

/** How many contracts share each value of a field, most first: the values a filter takes. */
function tally(contracts: readonly LoadedContract[], field: 'tier' | 'category') {
  const counts: Record<string, number> = {}
  for (const { contract } of contracts) {
    const value = text(contract[field])
    if (value) counts[value] = (counts[value] ?? 0) + 1
  }
  return Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]))
}

const firstSentence = (value: string) => value.match(/^.*?[.!?。！？](?=\s|$)/su)?.[0] ?? value

export async function listContracts(context: MasterCSSMCPContext, options: ListContractsOptions = {}) {
  const discovery = await discoverContracts(context)
  const same = (value: unknown, expected?: string) => !expected?.trim() || text(value)?.toLowerCase() === expected.trim().toLowerCase()
  const filtered = discovery.contracts.filter(({ contract }) => same(contract.tier, options.tier) && same(contract.category, options.category))
  const { matched, exact } = searchContracts(filtered, options.query ?? '', ({ contract }) => ({
    name: contract.name,
    title: text(contract.title),
    category: text(contract.category),
    description: text(contract.description),
    use: text(contract.use),
    keywords: strings(contract.keywords ?? []),
    classNames: classNamesOf(contract)
  }))
  const detailed = matched.length <= MAX_DETAILED_ENTRIES
  const note = !discovery.contracts.length ? NO_CONTRACTS_NOTE
    : !matched.length ? 'No contract matches. Search with another word for the component, or list a category.'
      : !exact ? 'No contract matches every word of the query. These match the most words of it.'
        : undefined
  return {
    version: CONTRACT_REPORT_VERSION,
    root: context.root,
    libraries: discovery.libraries.map(describeLibrary),
    contracts: matched.map(({ contract, source }) => {
      const use = text(contract.use) ?? text(contract.description)
      return {
        name: contract.name,
        category: text(contract.category),
        use: use && !detailed ? firstSentence(use) : use,
        // One library is the usual case, and `libraries` names it: say where a contract is from only when it differs.
        ...(source.kind === 'project' || discovery.libraries.length > 1 ? { source } : {})
      }
    }),
    diagnostics: discovery.warnings,
    summary: {
      libraries: discovery.libraries.length, contracts: discovery.contracts.length, returned: matched.length,
      tiers: tally(discovery.contracts, 'tier'), categories: tally(discovery.contracts, 'category')
    },
    ...(note ? { note } : {})
  }
}

/** The fields asked for, or those the library calls essential, and the names of the ones left out. */
function selectFields(contract: Contract, essentials: readonly string[], fields?: readonly string[]) {
  const selected = fields?.length ? fields : essentials
  if (!selected.length || selected.includes('*')) return { contract }
  const entries = Object.entries(contract)
  const wanted = new Set(['name', ...selected])
  return {
    contract: Object.fromEntries(entries.filter(([field]) => wanted.has(field))) as JSONRecord & { name: string },
    omittedFields: entries.flatMap(([field]) => wanted.has(field) ? [] : field)
  }
}

export async function getContract(context: MasterCSSMCPContext, options: GetContractOptions) {
  const names = [...new Set([...strings(options.name ?? []), ...options.names ?? []].map(name => name.trim()).filter(Boolean))]
  if (!names.length) throw Object.assign(new Error('Pass the contract or class to read in "name", or several in "names".'), { code: 'CONTRACT_NAME_REQUIRED' })
  const discovery = await discoverContracts(context)
  const byName = new Map(discovery.contracts.map(item => [item.contract.name, item]))
  const byClass = new Map<string, LoadedContract>()
  for (const item of discovery.contracts) {
    for (const className of classNamesOf(item.contract)) if (!byClass.has(className)) byClass.set(className, item)
  }
  const found = new Map<LoadedContract, string[]>()
  const notFound: { name: string, closestContracts: string[], closestClasses: string[] }[] = []
  for (const name of names) {
    const item = byName.get(name) ?? byClass.get(name)
    if (item) {
      found.set(item, [...found.get(item) ?? [], name])
      continue
    }
    const classes = closest(name, [...byClass.keys()])
    // A misspelled class most likely belongs to the contract of its nearest spelling.
    const contracts = [...new Set([
      ...classes.slice(0, 2).map(className => byClass.get(className)!.contract.name),
      ...closest(name, [...byName.keys()])
    ])].slice(0, 5)
    notFound.push({ name, closestContracts: contracts, closestClasses: classes })
  }
  if (!found.size) {
    const message = notFound.map(({ name, closestContracts, closestClasses }) => {
      const missing = `No contract is named "${name}" and no contract has a class "${name}".`
      return discovery.contracts.length ? `${missing} Closest contracts: ${closestContracts.join(', ')}. Closest classes: ${closestClasses.join(', ')}.` : missing
    }).join(' ')
    const lookup = (message: string, alternatives: string[]) => ({ code: 'CONTRACT_NOT_FOUND', phase: 'contract-lookup', severity: 'info', message, alternatives })
    throw Object.assign(new Error(`${message} ${discovery.contracts.length ? 'Search with mastercss_contract_list and "query".' : NO_CONTRACTS_NOTE}`), {
      code: 'CONTRACT_NOT_FOUND',
      diagnostics: [
        ...notFound.flatMap(({ closestContracts, closestClasses }) => [
          ...(closestContracts.length ? [lookup('Closest contract names.', closestContracts)] : []),
          ...(closestClasses.length ? [lookup('Closest class names.', closestClasses)] : [])
        ]),
        ...discovery.warnings
      ]
    })
  }
  const essentialsOf = (item: LoadedContract) => (discovery.libraries.find(({ name }) => name === item.library) ?? discovery.libraries[0])?.essentials ?? []
  return {
    version: CONTRACT_REPORT_VERSION,
    root: context.root,
    contracts: [...found].map(([item, requested]) => ({
      requested,
      matched: requested.includes(item.contract.name) ? 'contract' as const : 'class' as const,
      source: item.source,
      ...selectFields(item.contract, essentialsOf(item), options.fields)
    })),
    ...(notFound.length ? { notFound } : {}),
    diagnostics: discovery.warnings
  }
}

function normalizeDiagnostic(value: unknown, source: string): ContractDiagnostic[] {
  const diagnostic = record(value)
  if (typeof diagnostic.message !== 'string') return []
  const position = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0
  const className = text(diagnostic.className)
  const contract = text(diagnostic.contract)
  const hint = text(diagnostic.hint)
  return [{
    code: text(diagnostic.code) ?? 'contract',
    severity: diagnostic.severity === 'warning' || diagnostic.severity === 'info' ? diagnostic.severity : 'error',
    message: diagnostic.message,
    line: position(diagnostic.line),
    column: position(diagnostic.column),
    ...(className ? { className } : {}),
    ...(contract ? { contract } : {}),
    ...(hint ? { hint } : {}),
    source
  }]
}

/** Reads the files of a check once, whichever checkers ask for them. */
function createCheckInputs(context: MasterCSSMCPContext, options: CheckContractsOptions) {
  const skippedFiles: { filePath: string, reason: string }[] = []
  const contents = new Map<string, string>()
  const root = context.root
  const fileOf = (filePath: string, content: string): CheckedFile & { filePath: string } => ({ filePath, path: posix(relative(root, filePath)), content })
  return {
    skippedFiles,
    async read(defaultPatterns: readonly string[]) {
      if (options.content !== undefined) return [fileOf(context.resolveVirtualPath(options.filePath || 'index.html'), options.content)]
      // Without patterns the search follows the project's ignore files, as a scan does.
      // Sorted, so a report lists files in the same order on every platform.
      const filePaths = (await resolveSourceFiles(context, options.patterns, options.patterns ? [] : DEFAULT_IGNORE_PATTERNS, defaultPatterns)).sort()
      if (filePaths.length > MAX_CHECK_FILES) {
        throw Object.assign(new Error(`The patterns match ${filePaths.length} files; a contract check reads at most ${MAX_CHECK_FILES}. Pass narrower patterns.`), { code: 'CONTRACT_CHECK_TOO_MANY_FILES' })
      }
      const files = []
      for (const filePath of filePaths) {
        let content = contents.get(filePath)
        if (content === undefined) {
          if (skippedFiles.some(file => file.filePath === filePath)) continue
          if ((await stat(filePath)).size > MAX_CHECK_FILE_BYTES) {
            skippedFiles.push({ filePath, reason: `larger than ${MAX_CHECK_FILE_BYTES} bytes` })
            continue
          }
          contents.set(filePath, content = await readFile(filePath, 'utf8'))
        }
        files.push(fileOf(filePath, content))
      }
      return files
    }
  }
}

export async function checkContracts(context: MasterCSSMCPContext, options: CheckContractsOptions = {}) {
  const discovery = await discoverContracts(context)
  const report = { version: CONTRACT_REPORT_VERSION, root: context.root, libraries: discovery.libraries.map(describeLibrary) }
  const notChecked = (status: 'no-contracts' | 'no-checker', note: string) => ({
    ...report,
    checkers: [],
    classValidation: 'none' as const,
    strict: false,
    files: [],
    diagnostics: discovery.warnings,
    coverage: { status, checkedFiles: [], skippedFiles: [], description: `${note} No markup was checked; zero diagnostics does not verify any source.` },
    summary: { checkedFiles: 0, filesWithDiagnostics: 0, diagnostics: 0, errors: 0, warnings: 0 },
    note
  })
  if (!discovery.contracts.length) return notChecked('no-contracts', NO_CONTRACTS_NOTE)
  const checking = discovery.libraries.filter(library => library.checkPath)
  if (!checking.length) {
    return notChecked('no-checker', 'Contracts were found, but no library declares a checker in "masterCSS.check". Read contracts with mastercss_contract_list and mastercss_contract_get.')
  }

  // Each checker reads its own library's contracts, as the project replaced them. Contracts no checker owns,
  // such as a component only the project defines, go to the first one.
  const groups = checking.map((library, index) => ({
    library,
    contracts: discovery.contracts
      .filter(item => (checking.some(other => other.name === item.library) ? item.library === library.name : index === 0))
      .map(item => item.contract)
  })).filter(group => group.contracts.length)

  // `knows` answers from the project manifest; without one the checker is told nothing and cannot be strict.
  const manifest = await loadWorkspaceManifest(context)
  const session = manifest.status === 'loaded' ? createMCPToolingSession(manifest.manifest, manifest.nativeClassNames) : undefined
  const checkers: Awaited<ReturnType<typeof startChecker>>[] = []
  const checked = new Set<string>()
  try {
    let knows: ((className: string) => boolean) | undefined
    if (session) {
      const native = new Set(manifest.nativeClassNames)
      const known = new Map<string, boolean>()
      knows = (className) => {
        if (native.has(className)) return true
        let result = known.get(className)
        if (result === undefined) {
          try {
            // A rule browsers drop, such as that of `flex:col` with its unknown pseudo-class, styles nothing.
            result = session.inspectClassName(className).matchStatus === 'matched' && !lintClassName(session, className).problems.length
          } catch { result = false }
          known.set(className, result)
        }
        return result
      }
    }
    const strict = Boolean(knows)
    const { skippedFiles, read } = createCheckInputs(context, options)
    const partial = options.content !== undefined || options.patterns !== undefined
    const byFile = new Map<string, ContractDiagnostic[]>()
    for (const { library, contracts } of groups) {
      const checker = await startChecker({ name: library.name, checkPath: library.checkPath! }, contracts, knows)
      checkers.push(checker)
      const files = await read(checker.patterns.length ? checker.patterns : DEFAULT_CHECK_PATTERNS)
      for (const { filePath } of files) if (!byFile.has(filePath)) byFile.set(filePath, [])
      const sources = Object.fromEntries(discovery.contracts.map(({ contract, source }) => [contract.name, source]))
      const results = files.length ? await checker.check(files.map(({ path, content }) => ({ path, content })), { root: context.root, strict, partial, sources }) : []
      for (const { path, diagnostics } of results) {
        // A project checker can report a file it was not given, such as the settings it reads.
        const filePath = resolve(context.root, path)
        byFile.set(filePath, [...byFile.get(filePath) ?? [], ...diagnostics.flatMap(diagnostic => normalizeDiagnostic(diagnostic, library.name))])
      }
      for (const { filePath } of files) checked.add(filePath)
    }
    const reported = [...byFile]
      .filter(([, diagnostics]) => diagnostics.length)
      .map(([filePath, diagnostics]) => ({ filePath, diagnostics: diagnostics.sort((a, b) => a.line - b.line || a.column - b.column) }))
    const flat = reported.flatMap(file => file.diagnostics)
    const { files, checkedFiles, omitted } = limitReport({ files: reported, checkedFiles: [...checked].sort() })
    return {
      ...report,
      manifest: manifestMetadata(manifest),
      checkers: groups.map(({ library, contracts }) => ({ package: library.name, version: library.version, contracts: contracts.length })),
      classValidation: knows ? 'project-manifest' as const : 'none' as const,
      strict,
      files,
      diagnostics: discovery.warnings,
      coverage: {
        status: checkedFiles.length ? 'complete' as const : 'no-inputs' as const,
        checkedFiles,
        skippedFiles,
        description: checkedFiles.length
          ? 'Every matched file was read by the checkers listed in checkers. The files array lists only files with diagnostics. A checker reads markup as written: classes built at run time, parts whose root lives in another file, and browser behavior are not checked.' + omittedNote(omitted)
          : 'No markup inputs matched, so no checker ran. Zero diagnostics does not verify any source.'
      },
      ...(omitted ? { omitted } : {}),
      summary: {
        checkedFiles: checked.size,
        filesWithDiagnostics: reported.length,
        diagnostics: flat.length,
        errors: flat.filter(diagnostic => diagnostic.severity === 'error').length,
        warnings: flat.filter(diagnostic => diagnostic.severity === 'warning').length
      },
      ...(knows ? {} : { note: `The project manifest could not be loaded (${manifest.status === 'error' ? manifest.error : 'unknown'}), so the checker cannot tell a utility from a misspelled class and ran without strict mode.` })
    }
  } finally {
    await Promise.all(checkers.map(checker => checker.dispose()))
    session?.dispose()
  }
}
