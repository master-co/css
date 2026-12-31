import { SourcePolicy } from '@master/css-tooling/scanner/node'
import { extname } from 'node:path'
import { glob } from 'tinyglobby'
import { renderClassNamesSync } from '@master/css/node'
import { createMasterCSSInspectionReport, captureMasterCSSProject, type MasterCSSDesignSystemOptions } from '@master/css-compiler/diagnostics'
import { createToolingSessionSync } from '@master/css-tooling/node'
import type MasterCSSMCPContext from './context'
import { loadWorkspaceManifest, requireWorkspaceManifest, manifestMetadata, type SemanticContext } from './project'
import { compactClassInspection, createMCPToolingSession, lintClassName, summarizeClassInspection } from './tooling-session'

const DEFAULT_SOURCE_PATTERNS = ['**/*.{html,htm,js,jsx,mjs,cjs,ts,tsx,mts,cts,svelte,astro,vue,md,mdx,pug,php}']
const DEFAULT_IGNORE_PATTERNS = ['**/node_modules/**', 'node_modules']

export interface ScanProjectOptions {
  context?: SemanticContext
  patterns?: string[]
  classes?: string[]
  includeCss?: boolean
  includeSnapshot?: boolean
  designSystem?: MasterCSSDesignSystemOptions
  /** Globs for route and component stylesheets imported from JavaScript; requires designSystem. */
  routeStylesheets?: string[]
}

export interface RenderCSSOptions {
  context?: SemanticContext
  html?: string
  classList?: string
}

export interface InspectClassOptions {
  context?: SemanticContext
  className: string
}

/**
 * Resolve source files for a tool. Default patterns follow the source policy, which
 * skips ignored build output such as `dist/`; only patterns the caller was given
 * select ignored files explicitly.
 */
export async function resolveSourceFiles(context: MasterCSSMCPContext, explicitPatterns?: readonly string[], ignore = DEFAULT_IGNORE_PATTERNS, defaultPatterns: readonly string[] = DEFAULT_SOURCE_PATTERNS) {
  const patterns = [...(explicitPatterns ?? defaultPatterns)]
  context.validateGlobPatterns(patterns)
  const policy = new SourcePolicy(context.root, { exclude: ignore })
  const sources = await glob(policy.globPatterns(patterns), {
    cwd: context.root,
    expandDirectories: false,
    ignore,
    onlyFiles: true,
    // Dot directories such as `.vitepress` hold sources, as a project scan reads them.
    dot: true,
    // Linked directories can loop back into the workspace or walk the whole filesystem.
    followSymbolicLinks: false
  })
  return Promise.all(sources.filter(source => policy.accepts(source, explicitPatterns !== undefined)).map((source) => context.resolveExistingFile(source)))
}

export async function scanProject(context: MasterCSSMCPContext, options: ScanProjectOptions = {}) {
  if (options.designSystem && options.context === 'preset') {
    throw new Error('designSystem inspection requires project context; omit context or select "project".')
  }
  if (options.routeStylesheets?.length && !options.designSystem) throw new Error('routeStylesheets requires designSystem.')
  let routeStylesheets: string[] | undefined
  if (options.routeStylesheets?.length) {
    context.validateGlobPatterns(options.routeStylesheets)
    const sources = await glob(options.routeStylesheets, { cwd: context.root, expandDirectories: false, ignore: DEFAULT_IGNORE_PATTERNS, onlyFiles: true, followSymbolicLinks: false })
    if (sources.some(source => !source.endsWith('.css'))) throw new Error('routeStylesheets must match .css files only.')
    routeStylesheets = await Promise.all(sources.sort().map(source => context.resolveExistingFile(source)))
  }
  const manifest = await loadWorkspaceManifest(context, options.context)
  const inspectionOptions = {
    manifest: requireWorkspaceManifest(manifest),
    cwd: context.root,
    patterns: options.patterns,
    classes: options.classes,
    includeCss: options.includeCss,
    designSystem: options.designSystem,
    routeStylesheets,
    resolveExistingFile: (filePath: string) => context.resolveExistingFile(filePath),
    validatePatterns: (patterns: readonly string[]) => context.validateGlobPatterns(patterns)
  }
  if (options.includeSnapshot) {
    const { report, snapshot } = await captureMasterCSSProject(inspectionOptions)
    return { ...report, root: context.root, manifest: manifestMetadata(manifest), snapshot }
  }
  const report = await createMasterCSSInspectionReport(inspectionOptions)
  return { ...report, root: context.root, manifest: manifestMetadata(manifest) }
}

export async function renderCSS(context: MasterCSSMCPContext, options: RenderCSSOptions) {
  const manifest = await loadWorkspaceManifest(context, options.context)
  let classes: string[]
  if (options.html) {
    const tooling = createToolingSessionSync({
      manifest: requireWorkspaceManifest(manifest),
      nativeClassNames: manifest.nativeClassNames
    })
    try {
      classes = [...tooling.extractSource({
        files: [{
          source: 'index.html',
          content: options.html,
          kind: 'html'
        }]
      }).files[0]?.candidates ?? []]
    } finally {
      tooling.dispose()
    }
  } else {
    classes = (options.classList ?? '')
      .split(/\s+/)
      .map((className) => className.trim())
      .filter(Boolean)
  }
  const rendered = renderClassNamesSync(classes, {
    manifest: requireWorkspaceManifest(manifest)
  })
  const tooling = createMCPToolingSession(requireWorkspaceManifest(manifest), manifest.nativeClassNames)
  let inspections: ReturnType<typeof summarizeClassInspection>[]
  try { inspections = classes.map(className => summarizeClassInspection(tooling, className, manifest.nativeClassNames)) }
  finally { tooling.dispose() }
  return {
    manifest: manifestMetadata(manifest),
    classes,
    inspections: inspections.map(({ diagnostics: _diagnostics, ...inspection }) => inspection),
    diagnostics: inspections.flatMap(({ className, diagnostics }) => diagnostics.map(diagnostic => ({ ...diagnostic, className }))),
    invalid: rendered.invalidClassNames,
    css: {
      bytes: Buffer.byteLength(rendered.cssText, 'utf8'),
      text: rendered.cssText
    }
  }
}

export async function inspectClass(context: MasterCSSMCPContext, options: InspectClassOptions) {
  const manifest = await loadWorkspaceManifest(context, options.context)
  const session = createMCPToolingSession(
    requireWorkspaceManifest(manifest), manifest.nativeClassNames
  )
  try {
    const inspection = session.inspectClassName(options.className)
    const compact = compactClassInspection(
      session,
      options.className,
      true,
      inspection
    )
    // `css` holds the rules of the class; `text` would repeat them after every theme token.
    const { text: _text, ...details } = compact
    const { suggestions } = lintClassName(session, options.className, manifest.nativeClassNames)
    return {
      manifest: manifestMetadata(manifest),
      ...details,
      ...(suggestions.length ? { suggestions } : {}),
      css: inspection.rules.map((rule) => rule.text).join('')
    }
  } finally {
    session.dispose?.()
  }
}

export async function previewGeneratedCSS(
  context: MasterCSSMCPContext,
  options: ScanProjectOptions & { outputPath: string, ttlMs?: number }
) {
  // Generated CSS replaces the whole file, and the preview diff shows its current text.
  if (extname(options.outputPath).toLowerCase() !== '.css') throw new Error('outputPath must name a .css file.')
  const report = await scanProject(context, {
    patterns: options.patterns,
    classes: options.classes,
    includeCss: true,
    context: options.context
  })
  // A failed scan has no stylesheet to offer: an empty one would replace the last good output.
  if (report.css.text === undefined) {
    throw Object.assign(new Error('Generated CSS is unavailable because the project scan failed.'), {
      code: 'GENERATED_CSS_UNAVAILABLE',
      manifest: report.manifest,
      diagnostics: report.diagnostics.filter(diagnostic => diagnostic.severity === 'error')
    })
  }
  const outputPath = await context.resolveWritableFile(options.outputPath)
  if ([...report.manifest.entries, ...report.manifest.dependencies].includes(outputPath)) {
    throw new Error(`Refusing to overwrite the project stylesheet ${outputPath}; choose another outputPath.`)
  }
  const preview = await context.createPreview([{ filePath: outputPath, afterText: report.css.text }], options.ttlMs)
  return {
    manifest: report.manifest,
    diagnostics: report.diagnostics,
    mode: 'generated-css',
    outputPath,
    preview,
    scan: {
      summary: report.summary,
      css: {
        bytes: report.css.bytes,
        emittedGlobals: report.css.emittedGlobals
      }
    }
  }
}
