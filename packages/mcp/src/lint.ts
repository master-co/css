import {
  fixMasterCSSContent,
  lintMasterCSSContent,
  resolveMasterCSSLintRules,
  separateUnrecognizedClasses,
  summarizeMasterCSSLintFiles
} from '@master/css-tooling/lint'
import { createToolingSessionSync } from '@master/css-tooling/node'
import type MasterCSSMCPContext from './context'
import { resolveSourceFiles } from './scan'
import { lossySourceDiagnostic, readSourceFile, type SourceFile } from './source-file'
import { loadWorkspaceManifest, requireWorkspaceManifest, manifestMetadata, type SemanticContext } from './project'
import { limitReport, omittedNote } from './report-limits'

const DEFAULT_LINT_SOURCE_PATTERNS = ['**/*.{html,htm,js,mjs,jsx,cjs,ts,tsx,mts,cts,svelte,astro,vue,md,mdx,pug,php,css,scss,less}']
const DEFAULT_IGNORE_PATTERNS = ['**/node_modules/**', 'node_modules']
const LINT_REPORT_VERSION = 6

export interface LintProjectOptions {
  context?: SemanticContext
  patterns?: string[]
  rules?: string
}

export interface LintContentOptions {
  context?: SemanticContext
  content: string
  filePath: string
  rules?: string
}

export interface PreviewFixesOptions extends LintProjectOptions {
  ttlMs?: number
}

async function loadLintState(context: MasterCSSMCPContext, options: LintProjectOptions = {}) {
  const rules = resolveMasterCSSLintRules(options.rules)
  const manifest = await loadWorkspaceManifest(context, options.context)
  const lintSession = createToolingSessionSync({ manifest: requireWorkspaceManifest(manifest), nativeClassNames: manifest.nativeClassNames })
  const files = await resolveSourceFiles(
    context,
    options.patterns,
    options.patterns ? [] : DEFAULT_IGNORE_PATTERNS,
    DEFAULT_LINT_SOURCE_PATTERNS
  )
  const inputs = await Promise.all(files.map(readSourceFile))
  return { rules, manifest, lintSession, inputs }
}

type LintState = Pick<Awaited<ReturnType<typeof loadLintState>>, 'rules' | 'manifest' | 'lintSession' | 'inputs'>

function createLintReport(context: MasterCSSMCPContext, { rules, manifest, lintSession, inputs }: LintState) {
  const separated = separateUnrecognizedClasses(inputs.map(({ content, filePath }) => lintMasterCSSContent({
    content,
    filePath,
    rules,
    ruleOptions: { 'no-invalid-classes': { disallowUnknownClass: true } },
    lintSession
  })), { nativeClassNames: manifest.nativeClassNames, sources: inputs })
  const reported = separated.files.filter(file => file.diagnostics.length)
  const { files: _files, ...summary } = summarizeMasterCSSLintFiles(reported)
  const { files, unrecognizedClasses, checkedFiles, omitted } = limitReport({
    files: reported,
    unrecognizedClasses: separated.unrecognizedClasses,
    checkedFiles: inputs.map(input => input.filePath)
  })
  return {
    version: LINT_REPORT_VERSION,
    root: context.root,
    manifest: manifestMetadata(manifest),
    files,
    unrecognizedClasses,
    coverage: {
      status: inputs.length ? 'complete' as const : 'no-inputs' as const,
      checkedFiles,
      description: inputs.length
        ? 'Source lint ran on every matched file with the enabled rules. files lists only inputs with diagnostics. unrecognizedClasses lists classes that generate no CSS and that no loaded project stylesheet defines: replace each one that has suggestions, and keep only names a script or another stylesheet uses. Browser behavior is not checked.' + omittedNote(omitted)
        : 'No source inputs matched, so source lint did not run. Zero diagnostics does not verify any source file or browser behavior.'
    },
    ...(omitted ? { omitted } : {}),
    summary: { ...summary, checkedFiles: inputs.length, filesWithDiagnostics: reported.length, unrecognizedClasses: separated.unrecognizedClasses.length }
  }
}

export async function lintProject(context: MasterCSSMCPContext, options: LintProjectOptions = {}) {
  const state = await loadLintState(context, options)
  try {
    return createLintReport(context, state)
  } finally {
    state.lintSession.dispose()
  }
}

export async function lintContent(context: MasterCSSMCPContext, options: LintContentOptions) {
  const rules = resolveMasterCSSLintRules(options.rules)
  const filePath = context.resolveVirtualPath(options.filePath)
  const manifest = await loadWorkspaceManifest(context, options.context)
  const lintSession = createToolingSessionSync({ manifest: requireWorkspaceManifest(manifest), nativeClassNames: manifest.nativeClassNames })
  try {
    return createLintReport(context, { rules, manifest, lintSession, inputs: [{ content: options.content, filePath }] })
  } finally {
    lintSession.dispose()
  }
}

export async function previewLintFixes(context: MasterCSSMCPContext, options: PreviewFixesOptions = {}) {
  const state = await loadLintState(context, options)
  try {
    const changes = []
    const diagnostics = []
    const inputs = []
    for (const input of state.inputs) {
      const fixed = fixMasterCSSContent({
        content: input.content,
        filePath: input.filePath,
        rules: state.rules,
        lintSession: state.lintSession,
      })
      const changed = fixed !== input.content
      // A file that cannot be written back keeps its content, so the report below still covers it.
      const applied = changed && !input.lossy
      inputs.push(applied ? { ...input, content: fixed } : input)
      if (changed && input.lossy) diagnostics.push(lossySourceDiagnostic(input.filePath))
      if (applied) {
        changes.push({
          filePath: input.filePath,
          beforeText: input.content,
          afterText: fixed
        })
      }
    }
    const preview = await context.createPreview(changes, options.ttlMs)
    // What the fixes leave: the classes and conflicts that need a decision.
    const { files, unrecognizedClasses, omitted, summary } = createLintReport(context, { ...state, inputs })
    return {
      manifest: manifestMetadata(state.manifest),
      mode: 'lint-fixes',
      diagnostics,
      preview,
      remaining: { files, unrecognizedClasses, ...(omitted ? { omitted } : {}), summary }
    }
  } finally {
    state.lintSession.dispose()
  }
}
