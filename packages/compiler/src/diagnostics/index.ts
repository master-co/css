import {
  MasterCSSScanner
} from '@master/css-tooling/scanner/node'
import {
  createExtractedCSSResult,
  registerStylesheetSource,
  type StylesheetSources
} from '../stylesheet'
import { SourcePolicy } from '@master/css-tooling/scanner/node'
import { validateClassNames } from '@master/css-tooling/validator'
import { discoverManifestEntries, loadProjectManifest } from '../project/manifest'
import { globSync } from 'tinyglobby'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { MasterCSSProjectSnapshot } from '@master/css-binding/compiler'
import {
  createCompilerBindingSession,
  MASTER_CSS_DIAGNOSTICS_REPORT_VERSION,
  type MasterCSSDiagnosticsReportInput
} from '@master/css-binding/compiler'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import type {
  MasterCSSDiscoveredClasses,
  MasterCSSInspectionReport,
  MasterCSSSourceInspection,
  MasterCSSStylesheetError,
  MasterCSSStylesheetInspection
} from './contracts'
import {
  inspectResolvedProjectDesignSystem,
  type MasterCSSDesignSystemOptions,
  type MasterCSSProjectDesignSystemReport
} from './design-system'

export type {
  MasterCSSDiscoveredClasses,
  MasterCSSInspectionDiagnostic,
  MasterCSSInspectionDiagnosticCode,
  MasterCSSInspectionDiagnosticSeverity,
  MasterCSSInspectionDiagnosticSourceKind,
  MasterCSSInspectionReport,
  MasterCSSMissingCSSReason,
  MasterCSSMissingCSSResult,
  MasterCSSMissingCSSStatus,
  MasterCSSSourceInspection,
  MasterCSSStylesheetError,
  MasterCSSStylesheetInspection
} from './contracts'

export const MASTER_CSS_INSPECTION_REPORT_VERSION = MASTER_CSS_DIAGNOSTICS_REPORT_VERSION

export { createMasterCSSDesignSystemReport } from './design-system'
export type {
  CreateMasterCSSDesignSystemReportOptions,
  MasterCSSDesignSystemOptions,
  MasterCSSDesignSystemReport,
  MasterCSSProjectDesignSystemReport
} from './design-system'

const DEFAULT_SOURCE_PATTERNS = ['**/*.{html,htm,js,jsx,mjs,cjs,ts,tsx,mts,cts,svelte,astro,vue,md,mdx,pug,php}']
const DEFAULT_IGNORE_PATTERNS = ['**/node_modules/**', 'node_modules']

export interface CreateMasterCSSInspectionReportOptions {
  manifest: MasterCSSManifest
  cwd?: string
  patterns?: readonly string[]
  classes?: readonly string[] | string
  includeCss?: boolean
  /** Inspect authored CSS using the same project manifest as the class scan. */
  designSystem?: MasterCSSDesignSystemOptions
  /** Route and component stylesheets the design-system inspection adds to the managed CSS graph. */
  routeStylesheets?: readonly string[]
  ignore?: readonly string[]
  resolveExistingFile?: (filePath: string) => string | Promise<string>
  validatePatterns?: (patterns: readonly string[]) => void
}

async function createBindingInspectionReport(
  input: MasterCSSDiagnosticsReportInput
): Promise<MasterCSSInspectionReport> {
  using compiler = await createCompilerBindingSession()
  return await compiler.createInspectionReport(input)
}

function normalizeSourcePatterns(specifiedSourcePaths?: readonly string[]) {
  return specifiedSourcePaths?.length ? specifiedSourcePaths : DEFAULT_SOURCE_PATTERNS
}

function normalizeGlobPatterns(patterns: readonly string[]) {
  return patterns.map((pattern) => pattern.replace(/\\/g, '/'))
}

function resolveSourcePaths(cwd: string, sourcePatterns: readonly string[], ignore: readonly string[] = []) {
  return globSync(new SourcePolicy(cwd).globPatterns(sourcePatterns), {
    cwd,
    expandDirectories: false,
    ignore: normalizeGlobPatterns(ignore),
    onlyFiles: true,
    // Dot directories such as `.vitepress` hold sources, as the source policy reads them.
    dot: true,
    // Linked directories can loop back into the project or walk the whole filesystem.
    followSymbolicLinks: false
  }).filter(Boolean)
}

function parseClassChecks(value: readonly string[] | string | undefined) {
  return typeof value === 'string'
    ? value.split(/\s+/).map((item) => item.trim()).filter(Boolean)
    : (value ?? []).map((item) => item.trim()).filter(Boolean)
}

async function resolveFilePath(cwd: string, filePath: string, resolver?: CreateMasterCSSInspectionReportOptions['resolveExistingFile']) {
  return resolver
    ? await resolver(filePath)
    : path.resolve(cwd, filePath)
}

function preserveWorkspacePath(cwd: string, filePath: string) {
  let realCwd: string
  try {
    realCwd = fs.realpathSync.native(cwd)
  } catch {
    return filePath
  }
  if (realCwd === cwd || (filePath !== realCwd && !filePath.startsWith(`${realCwd}${path.sep}`))) return filePath
  return path.join(cwd, path.relative(realCwd, filePath))
}

async function registerManagedCSSEntries(
  scanner: MasterCSSScanner,
  stylesheetSources: StylesheetSources,
  baseManifest: MasterCSSManifest,
  resolveExistingFile?: CreateMasterCSSInspectionReportOptions['resolveExistingFile']
) {
  const entries: MasterCSSStylesheetInspection[] = []
  const warnings: string[] = []
  const errors: MasterCSSStylesheetError[] = []
  stylesheetSources.clear()
  for (const entry of await discoverManifestEntries({ root: scanner.cwd })) {
    const filePath = preserveWorkspacePath(
      scanner.cwd,
      await resolveFilePath(scanner.cwd, entry, resolveExistingFile)
    )
    try {
      const result = await registerStylesheetSource(scanner, stylesheetSources, filePath, fs.readFileSync(filePath, 'utf8'), {
        baseManifest,
        projectDir: scanner.cwd
      })
      const styleSource = stylesheetSources.get(filePath)
      entries.push({
        filePath,
        masterCSS: Boolean(styleSource?.masterCSS),
        pruneNativeCSS: Boolean(styleSource?.pruneNativeCSS),
        dependencies: [...(styleSource?.dependencies ?? [])].map((dependency) => preserveWorkspacePath(scanner.cwd, dependency)),
        sourceDependencies: [...(styleSource?.sourceDependencies ?? [])].map((dependency) => preserveWorkspacePath(scanner.cwd, dependency)),
        warnings: result.warnings ?? [],
        errors: []
      })
      warnings.push(...(result.warnings ?? []))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      entries.push({
        filePath,
        masterCSS: false,
        pruneNativeCSS: false,
        dependencies: [],
        sourceDependencies: [],
        warnings: [],
        errors: [message]
      })
      errors.push({
        filePath,
        message
      })
    }
  }
  scanner.resetDependencies = Array.from(stylesheetSources.values()).flatMap((source) => source.dependencies)
  return {
    entries,
    warnings,
    errors
  }
}

function inspectSourceFile(
  classes: Readonly<Record<keyof MasterCSSDiscoveredClasses, ReadonlySet<string>>>,
  source: string,
  filePath: string,
  scan: Awaited<ReturnType<MasterCSSScanner['scanSource']>>,
  firstSourceByClass: Map<string, string>
): MasterCSSSourceInspection {
  const candidates = [...new Set(scan.candidates)]
  const latent = candidates.filter((value) => classes.latent.has(value))
  const valid = candidates.filter((value) => classes.valid.has(value))
  const invalid = candidates.filter((value) => classes.invalid.has(value))
  const usedNative = candidates.filter((value) => classes.usedNative.has(value))
  for (const className of [...latent, ...valid, ...invalid, ...usedNative]) {
    if (!firstSourceByClass.has(className)) firstSourceByClass.set(className, filePath)
  }
  return {
    filePath,
    source,
    scanned: true,
    changed: scan.changed,
    discovered: {
      latent,
      valid,
      invalid,
      usedNative
    }
  }
}

async function inspectProject(options: CreateMasterCSSInspectionReportOptions, capture: boolean) {
  const cwd = path.resolve(options.cwd || process.cwd())
  const classChecks = parseClassChecks(options.classes)
  const specifiedPatterns = options.patterns
  const sourcePatterns = normalizeSourcePatterns(specifiedPatterns)
  options.validatePatterns?.(sourcePatterns)
  const scanner = new MasterCSSScanner({
    manifest: options.manifest,
    exclude: specifiedPatterns?.length
      ? undefined
      : DEFAULT_IGNORE_PATTERNS,
    verbose: 0
  }, cwd)
  const stylesheetSources: StylesheetSources = new Map()
  const firstSourceByClass = new Map<string, string>()
  let reportInput: MasterCSSDiagnosticsReportInput
  let stylesheetInspection: Awaited<ReturnType<typeof registerManagedCSSEntries>> | undefined
  let snapshot: MasterCSSProjectSnapshot | undefined
  let designSystem: MasterCSSProjectDesignSystemReport | undefined

  try {
    let projectManifest = options.manifest
    let projectError: unknown
    try {
      const project = await loadProjectManifest({
        root: cwd,
        baseManifest: options.manifest,
        includeSourceGraph: Boolean(options.designSystem)
      })
      projectManifest = project.manifest
      if (options.designSystem) designSystem = await inspectResolvedProjectDesignSystem(project, cwd, options)
    } catch (error) { projectError = error }
    if (projectError && options.designSystem) throw projectError
    await scanner.init({ ...scanner.customOptions, manifest: projectManifest })
    stylesheetInspection = await registerManagedCSSEntries(
      scanner,
      stylesheetSources,
      options.manifest,
      options.resolveExistingFile
    )
    if (projectError) throw projectError
    const sourcePaths = resolveSourcePaths(
      cwd,
      sourcePatterns,
      options.ignore ?? (specifiedPatterns?.length ? [] : scanner.options.exclude)
    ).filter(source => scanner.isSourceAllowed(source, { explicit: Boolean(specifiedPatterns?.length) }))
    const resolvedSourcePaths = await Promise.all(sourcePaths.map((source) => resolveFilePath(cwd, source, options.resolveExistingFile)))
    const scans = await Promise.all(sourcePaths.map((source, index) => scanner.scanSource(
      source, fs.readFileSync(resolvedSourcePaths[index], 'utf8')
    )))
    const classes = {
      latent: new Set(scanner.latentClasses),
      valid: new Set(scanner.validClasses),
      invalid: new Set(scanner.invalidClasses),
      usedNative: new Set(scanner.usedNativeClasses)
    }
    const files = sourcePaths.map((source, index) => inspectSourceFile(
      classes, source, resolvedSourcePaths[index], scans[index], firstSourceByClass
    ))
    const entry = pathToFileURL(path.join(cwd, 'master.snapshot.css')).href
    const delivery = {
      entryURL: entry,
      stylesheetURL: (file: string, variant?: string) => `${pathToFileURL(file).href}${variant ? `?variant=${encodeURIComponent(variant)}` : ''}`,
      resourceURL: (file: string) => pathToFileURL(file).href,
      // Inspection reads one stylesheet text. Inline what Rust can inline and
      // keep resources such as fonts as file URLs, rather than failing on them.
      ...(capture ? {} : { inlineImports: true })
    }
    const cssResult = await createExtractedCSSResult({
      scanner,
      stylesheetSources,
      baseManifest: options.manifest,
      projectDir: scanner.cwd,
      delivery
    })
    const safelist = scanner.options.safelist ?? []
    const blocklist = scanner.options.blocklist ?? []
    if (capture) {
      if (stylesheetInspection.errors.length) throw new Error('Cannot capture a project with stylesheet errors.')
      // Reuse the resolved scanner and delivery pipeline; do not infer CSS semantics here.
      const delivered = cssResult
      const native = await createExtractedCSSResult({ scanner, stylesheetSources, baseManifest: options.manifest, projectDir: cwd, delivery, includeGeneratedCSS: false })
      const resolvedSources = new Map(files.map(file => [file.source, file.filePath]))
      const consumers = new Map<string, Set<string>>()
      for (const source of scanner.sources) {
        const identity = source.parentSource ?? source.source
        const file = resolvedSources.get(identity) ?? identity
        const candidates = consumers.get(file) ?? new Set<string>()
        for (const name of source.candidates) {
          if (Object.values(classes).some(group => group.has(name))) candidates.add(name)
        }
        consumers.set(file, candidates)
      }
      snapshot = {
        version: 1,
        manifest: scanner.manifest,
        sources: [
          ...[...consumers].map(([path, classes]) => ({ path, classes: [...classes] })),
          { path: 'master:safelist', classes: [...safelist] }
        ],
        stylesheets: [{ path: entry, css: native.css }, ...(native.stylesheets ?? []).map(asset => ({ path: asset.href, css: asset.css }))],
        outputs: [{ path: entry, css: delivered.css }, ...(delivered.stylesheets ?? []).map(asset => ({ path: asset.href, css: asset.css }))],
        excluded: [...(options.ignore ?? scanner.options.exclude ?? []), ...blocklist.map(String)],
        unresolved: [
          'Class names constructed dynamically and remote content are not exhaustively enumerated.',
          `Only source patterns ${JSON.stringify(sourcePatterns)} and discovered stylesheet entries are included.`
        ]
      }
    }
    reportInput = {
      version: MASTER_CSS_DIAGNOSTICS_REPORT_VERSION,
      cwd,
      patterns: sourcePatterns,
      files,
      classes: classChecks,
      inspections: (await validateClassNames([...new Set([...scanner.latentClasses, ...scanner.validClasses, ...scanner.invalidClasses, ...classChecks])].filter(name => !scanner.usedNativeClasses.has(name)), { manifest: scanner.manifest })).classes,
      scanner: {
        latent: [...scanner.latentClasses],
        valid: [...scanner.validClasses],
        invalid: [...scanner.invalidClasses],
        native: [...scanner.nativeClassNames],
        usedNative: [...scanner.usedNativeClasses],
        safelist,
        blocklist: blocklist.map((entry) => entry instanceof RegExp
          ? { source: entry.source, flags: entry.flags }
          : entry),
        resetDependencies: scanner.resetDependencies
      },
      stylesheets: stylesheetInspection,
      css: {
        included: Boolean(options.includeCss),
        // Boundaries Rust must retain, such as remote imports, stay sidecars.
        text: capture ? cssResult.css : [cssResult.css, ...(cssResult.stylesheets ?? []).map(asset => asset.css)].join('\n'),
        variables: Object.keys(cssResult.emittedGlobals.variables),
        keyframes: Object.keys(cssResult.emittedGlobals.keyframes)
      },
      firstSourceByClass: Object.fromEntries(firstSourceByClass)
    }
  } catch (error) {
    // An explicitly requested design-system report must not disappear on failure.
    if (options.designSystem && !designSystem) throw error
    snapshot = undefined
    reportInput = {
      version: MASTER_CSS_DIAGNOSTICS_REPORT_VERSION,
      cwd,
      patterns: sourcePatterns,
      files: [],
      classes: classChecks,
      scanner: {},
      stylesheets: stylesheetInspection ?? {},
      css: {},
      fatalError: error instanceof Error ? error.message : String(error)
    }
  } finally {
    await scanner.dispose()
  }
  const report = await createBindingInspectionReport(reportInput)
  return { report: designSystem ? { ...report, designSystem } : report, snapshot }
}

export async function createMasterCSSInspectionReport(options: CreateMasterCSSInspectionReportOptions): Promise<MasterCSSInspectionReport> {
  return (await inspectProject(options, false)).report
}

/** Capture known project consumers and resolved CSS assets in one inspection session. */
export async function captureMasterCSSProject(options: CreateMasterCSSInspectionReportOptions) {
  const { report, snapshot } = await inspectProject(options, true)
  // Class diagnostics are evidence for comparison, including consumers of deleted
  // definitions. Only a failed project resolution or extraction prevents capture.
  if (!snapshot) {
    throw new Error(`Cannot capture project snapshot: ${report.diagnostics.map(item => item.message).join('; ')}`)
  }
  return { report, snapshot }
}

export { compareProjectSnapshots } from './project-comparison'
export type { MasterCSSProjectSnapshot, MasterCSSProjectComparisonRequest, MasterCSSProjectComparison } from '../index'
