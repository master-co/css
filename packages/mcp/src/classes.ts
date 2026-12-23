import { readFile } from 'node:fs/promises'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import type MasterCSSMCPContext from './context'
import { createMCPTextDocument, getLanguageId } from './document'
import { loadWorkspaceManifest, requireWorkspaceManifest, manifestMetadata, type SemanticContext } from './project'
import { compactClassInspection, createMCPToolingSession } from './tooling-session'
import { resolveSourceFiles, scanProject } from './scan'

const CLASS_EXTRACTION_VERSION = 1
const CLASS_TRACE_VERSION = 1

export interface ExtractClassesOptions {
  context?: SemanticContext
  content?: string
  filePath?: string
  patterns?: string[]
  includeRules?: boolean
}

export interface TraceClassOptions {
  context?: SemanticContext
  className: string
  patterns?: string[]
  includeCss?: boolean
}

async function createClassInspectionState(context: MasterCSSMCPContext, options: { context?: SemanticContext } = {}) {
  const manifest = await loadWorkspaceManifest(context, options.context)
  const activeManifest = requireWorkspaceManifest(manifest)
  return {
    manifest,
    session: await createMCPToolingSession(activeManifest, manifest.nativeClassNames)
  }
}

function classifyExtractedClass(
  token: string,
  inspection: ReturnType<typeof compactClassInspection>,
  discovered?: {
    readonly latent: readonly string[]
    readonly valid: readonly string[]
    readonly invalid: readonly string[]
    readonly usedNative: readonly string[]
  }
) {
  if (discovered?.valid.includes(token)) return 'generated'
  if (discovered?.usedNative.includes(token)) return 'native-css'
  if (discovered?.invalid.includes(token)) return 'invalid'
  if (discovered?.latent.includes(token)) return 'latent'
  return (inspection.matchStatus === 'matched') ? 'generated' : 'unknown'
}

type Inspect = (token: string) => ReturnType<typeof compactClassInspection>

/** A project repeats its classes; inspect each one once. */
function createInspector(session: Awaited<ReturnType<typeof createMCPToolingSession>>, includeRules: boolean): Inspect {
  const inspections = new Map<string, ReturnType<Inspect>>()
  return (token) => {
    let inspection = inspections.get(token)
    if (!inspection) inspections.set(token, inspection = compactClassInspection(session, token, includeRules))
    return inspection
  }
}

function extractFromContent(
  session: Awaited<ReturnType<typeof createMCPToolingSession>>,
  inspect: Inspect,
  filePath: string,
  content: string,
  includeRules: boolean,
  discovered?: Parameters<typeof classifyExtractedClass>[2]
) {
  const document = createMCPTextDocument(filePath, content)
  const extracted = session.extractSource({ files: [{ source: filePath, content }] }).files[0]
  if (extracted.diagnostics.length) throw Object.assign(new Error(extracted.diagnostics[0].message), { code: 'SOURCE_PARSE_ERROR', diagnostics: extracted.diagnostics })
  const classes = extracted.occurrences.filter(occurrence => occurrence.included).map(occurrence => {
    const position = { token: occurrence.candidate, range: occurrence.range, raw: content.slice(occurrence.range.start, occurrence.range.end), contextRange: occurrence.contextRange }
    const inspection = inspect(position.token)
    return {
      raw: position.raw,
      token: position.token,
      range: position.range,
      loc: {
        start: document.positionAt(position.range.start),
        end: document.positionAt(position.range.end)
      },
      contextRange: position.contextRange,
      sourceKind: occurrence.contentKind,
      provenance: occurrence,
      status: classifyExtractedClass(position.token, inspection, discovered),
      matchStatus: inspection.matchStatus,
      cssSyntaxStatus: inspection.cssSyntaxStatus,
      cssValueStatus: inspection.cssValueStatus,
      browserSupport: inspection.browserSupport,
      ...(includeRules ? { inspection } : {})
    }
  })
  return { classes, occurrences: extracted.occurrences }
}

export async function extractClasses(context: MasterCSSMCPContext, options: ExtractClassesOptions = {}) {
  const { manifest, session } = await createClassInspectionState(context, options)
  const includeRules = Boolean(options.includeRules)
  const inspect = createInspector(session, includeRules)

  try {
    if (options.content !== undefined) {
      const filePath = context.resolveVirtualPath(options.filePath || 'index.html')
      const extracted = extractFromContent(session, inspect, filePath, options.content, includeRules)
      const { classes } = extracted
      return {
        version: CLASS_EXTRACTION_VERSION,
        root: context.root,
        manifest: manifestMetadata(manifest),
        inputs: {
          mode: 'content',
          filePath
        },
        files: [
          {
            filePath,
            languageId: getLanguageId(filePath),
            ...extracted
          }
        ],
        summary: {
          files: 1,
          classes: classes.length,
          matched: classes.filter((className) => className.matchStatus === 'matched').length,
          unmatched: classes.filter((className) => className.matchStatus !== 'matched').length
        }
      }
    }

    const filePaths = await resolveSourceFiles(context, options.patterns)
    const scan = await scanProject(context, {
      context: options.context,
      patterns: options.patterns,
      includeCss: false
    })
    const scanFileByPath = new Map(scan.files.map((file) => [file.filePath, file]))
    const files = await Promise.all(filePaths.map(async (filePath) => {
      const content = await readFile(filePath, 'utf8')
      const discovered = scanFileByPath.get(filePath)?.discovered
      return {
        filePath,
        languageId: getLanguageId(filePath),
        ...extractFromContent(session, inspect, filePath, content, includeRules, discovered)
      }
    }))
    const classes = files.flatMap((file) => file.classes)
    return {
      version: CLASS_EXTRACTION_VERSION,
      root: context.root,
      manifest: manifestMetadata(manifest),
      inputs: {
        mode: 'project',
        patterns: options.patterns ?? scan.inputs.patterns,
        files: filePaths
      },
      files,
      scanner: {
        counts: scan.scanner.counts
      },
      diagnostics: scan.diagnostics,
      summary: {
        files: files.length,
        classes: classes.length,
        matched: classes.filter((className) => className.matchStatus === 'matched').length,
        unmatched: classes.filter((className) => className.matchStatus !== 'matched').length,
        diagnostics: scan.summary.diagnostics
      }
    }
  } finally {
    session.dispose?.()
  }
}

function findClassOccurrences(
  report: Awaited<ReturnType<typeof scanProject>>,
  className: string
) {
  return report.files.flatMap((file) => {
    const discovered = file.discovered
    const statuses = [
      discovered.valid.includes(className) ? 'valid' : undefined,
      discovered.invalid.includes(className) ? 'invalid' : undefined,
      discovered.usedNative.includes(className) ? 'used-native' : undefined,
      discovered.latent.includes(className) ? 'latent' : undefined
    ].filter((status): status is string => Boolean(status))
    return statuses.length
      ? [{
        filePath: file.filePath,
        source: file.source,
        statuses
      }]
      : []
  })
}

export async function traceClass(context: MasterCSSMCPContext, options: TraceClassOptions) {
  const [scan, state] = await Promise.all([
    scanProject(context, {
      patterns: options.patterns,
      classes: [options.className],
      includeCss: options.includeCss,
      context: options.context
    }),
    createClassInspectionState(context, options)
  ])
  try {
    const inspection = compactClassInspection(state.session, options.className, true)
    const missingResult = [...scan.missingCSS.present, ...scan.missingCSS.missing]
      .find((result) => result.className === options.className)
    const occurrences = findClassOccurrences(scan, options.className)
    const status = missingResult?.status ?? ((inspection.matchStatus === 'matched') ? 'present' : 'missing')
    const reason = missingResult?.reason ?? ((inspection.matchStatus === 'matched') ? 'generated' : 'not-detected')
    const diagnostics = scan.diagnostics.filter((diagnostic) => {
      const data = diagnostic.data as { className?: string } | undefined
      if (data?.className !== undefined) return data.className === options.className
      // A source or stylesheet that failed can be why the class was not found.
      return diagnostic.severity === 'error' || diagnostic.message.includes(options.className)
    })
    return {
      version: CLASS_TRACE_VERSION,
      root: context.root,
      manifest: manifestMetadata(state.manifest),
      inputs: {
        className: options.className,
        patterns: options.patterns ?? scan.inputs.patterns,
      },
      className: options.className,
      status,
      reason,
      detected: occurrences.length > 0,
      occurrences,
      inspection,
      scanner: {
        counts: scan.scanner.counts,
        safelist: scan.scanner.classes.safelist.includes(options.className),
        blocklist: scan.scanner.classes.blocklist.includes(options.className)
      },
      css: {
        included: scan.css.included,
        bytes: scan.css.bytes,
        emittedGlobals: scan.css.emittedGlobals,
        ...(scan.css.text !== undefined ? { text: scan.css.text } : {})
      },
      diagnostics,
      summary: {
        status,
        reason,
        detected: occurrences.length > 0,
        matchStatus: inspection.matchStatus,
        cssSyntaxStatus: inspection.cssSyntaxStatus,
        cssValueStatus: inspection.cssValueStatus,
        browserSupport: inspection.browserSupport,
        rules: inspection.rules.length,
        diagnostics: diagnostics.length
      }
    }
  } finally {
    state.session.dispose?.()
  }
}
