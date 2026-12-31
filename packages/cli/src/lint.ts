import {
  fixMasterCSSContent,
  formatClassSuggestions,
  lintMasterCSSContent,
  resolveMasterCSSLintRules,
  separateUnrecognizedClasses,
  summarizeMasterCSSLintFiles,
  type MasterCSSLintFileResult,
  type MasterCSSLintRuleId,
  type MasterCSSLintSourceDiagnostic,
  type MasterCSSLintSummary,
  type MasterCSSUnrecognizedClass
} from '@master/css-tooling/lint'
import type { MasterCSSToolingSession } from '@master/css-tooling'
import { createToolingSessionSync } from '@master/css-tooling/node'
import { SourcePolicy } from '@master/css-tooling/scanner/node'
import { loadProjectManifest } from '@master/css-compiler/project'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { globSync } from 'tinyglobby'
import fs from 'node:fs'
import path from 'node:path'
import { parseMaxWarnings } from './options'

const REPORT_VERSION = 5
const defaultManifest = defaultManifestJSON as unknown as MasterCSSManifest
const DEFAULT_SOURCE_PATTERNS = ['**/*.{html,htm,js,mjs,jsx,cjs,ts,tsx,mts,cts,svelte,astro,vue,md,mdx,pug,php,css,scss,less}']
const DEFAULT_IGNORE_PATTERNS = ['**/node_modules/**', 'node_modules']

export interface LintOptions {
  fix?: boolean
  fixDryRun?: boolean
  format?: 'stylish' | 'json'
  maxWarnings?: string | number
  cwd?: string
  stdin?: boolean
  stdinFilepath?: string
  exitCode?: 'diagnostics' | 'never'
  rules?: string
}

interface CLILintReport {
  version: typeof REPORT_VERSION
  cwd: string
  manifest: {
    status: 'loaded' | 'error'
    entries: string[]
    diagnostics: MasterCSSLintSourceDiagnostic[]
  }
  files: MasterCSSLintFileResult[]
  /** Classes without generated CSS that no loaded project stylesheet defines. They never change the exit code. */
  unrecognizedClasses: MasterCSSUnrecognizedClass[]
  coverage: { status: 'complete' | 'no-inputs' | 'not-run', checkedFiles: string[], description: string }
  summary: Omit<MasterCSSLintSummary, 'files'> & { checkedFiles: number, filesWithDiagnostics: number, unrecognizedClasses: number }
}

interface SourceInput {
  filePath: string
  content: string
  stdin?: boolean
  /** The file is not UTF-8: writing `content` back would replace its other bytes. */
  lossy?: boolean
}

const strictDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function readSource(filePath: string): SourceInput {
  const bytes = fs.readFileSync(filePath)
  try {
    return { filePath, content: strictDecoder.decode(bytes) }
  } catch {
    return { filePath, content: bytes.toString('utf8'), lossy: true }
  }
}

function normalizeSourcePatterns(specifiedSourcePaths?: string[]) {
  return specifiedSourcePaths?.length ? specifiedSourcePaths : DEFAULT_SOURCE_PATTERNS
}

function resolveSourcePaths(policy: SourcePolicy, sourcePatterns: string[], ignore: string[] = []) {
  return globSync(policy.globPatterns(sourcePatterns), {
    cwd: policy.projectDir,
    expandDirectories: false,
    ignore,
    onlyFiles: true,
    // As the source policy and the build integrations do: dot directories such as
    // `.vitepress` hold sources, and links can loop back into the project.
    dot: true,
    followSymbolicLinks: false
  }).filter(Boolean)
}

function createManifestDiagnostic(cwd: string, error: unknown): MasterCSSLintSourceDiagnostic {
  const range = { start: 0, end: 0 }
  return {
    ruleId: 'manifest',
    code: 'manifest-loading-error',
    severity: 'error',
    message: `Failed to load Master CSS manifest: ${error instanceof Error ? error.message : String(error)}`,
    range,
    loc: {
      start: { line: 1, column: 1 },
      end: { line: 1, column: 1 }
    },
    source: 'Master CSS',
    sourceKind: 'manifest',
    data: {
      cwd
    }
  }
}

function createManifestFileResult(cwd: string, diagnostics: MasterCSSLintSourceDiagnostic[]): MasterCSSLintFileResult {
  return {
    filePath: cwd,
    languageId: 'manifest',
    sourceKind: 'manifest',
    diagnostics
  }
}

function createReport(cwd: string, manifest: CLILintReport['manifest'], files: MasterCSSLintFileResult[], checkedFiles: string[], unrecognizedClasses: MasterCSSUnrecognizedClass[] = []): CLILintReport {
  const { files: _files, ...summary } = summarizeMasterCSSLintFiles(files)
  return {
    version: REPORT_VERSION,
    cwd,
    manifest,
    files,
    unrecognizedClasses,
    coverage: {
      status: manifest.status === 'error' ? 'not-run' : checkedFiles.length ? 'complete' : 'no-inputs',
      checkedFiles,
      description: manifest.status === 'error'
        ? 'Source lint did not run because manifest loading failed. Manifest diagnostics are not checked source files.'
        : checkedFiles.length
          ? 'Source lint ran on every path in checkedFiles with the enabled rules. The files array lists only diagnostic results; an empty files array means those inputs produced no diagnostics. unrecognizedClasses lists classes that generate no CSS and that no loaded project stylesheet defines. manifest.entries lists stylesheet entries used to load the manifest, not linted source inputs. Browser behavior is not checked.'
          : 'No source inputs matched, so source lint did not run. Zero diagnostics does not verify any source file or browser behavior.'
    },
    summary: { ...summary, checkedFiles: checkedFiles.length, filesWithDiagnostics: files.filter(file => file.sourceKind !== 'manifest' && file.diagnostics.length).length, unrecognizedClasses: unrecognizedClasses.length }
  }
}

function formatStylish(report: CLILintReport) {
  const lines: string[] = [report.coverage.status === 'not-run'
    ? 'Source lint checks did not run because the manifest could not be loaded.'
    : report.coverage.status === 'no-inputs'
      ? 'No source inputs matched; no source lint checks ran.'
      : `Checked ${report.summary.checkedFiles} source inputs; ${report.summary.filesWithDiagnostics} with diagnostics.`]
  for (const result of report.files) {
    if (!result.diagnostics.length) continue
    lines.push(result.filePath)
    for (const diagnostic of result.diagnostics) {
      const hint = formatClassSuggestions(diagnostic.data?.suggestions)
      lines.push(`  ${diagnostic.loc.start.line}:${diagnostic.loc.start.column}  ${diagnostic.severity}  ${diagnostic.message}${hint && ` ${hint}`}  ${diagnostic.ruleId ? `@master/css/${diagnostic.ruleId}` : diagnostic.code}`)
    }
  }
  if (report.unrecognizedClasses.length) {
    lines.push('Classes that generate no CSS and that no loaded project stylesheet defines:')
    for (const { className, reason, suggestions, count, locations: [first] } of report.unrecognizedClasses) {
      const hint = formatClassSuggestions(suggestions) || reason
      lines.push(`  ${className}${count > 1 ? ` (${count} times)` : ''}${hint ? `  ${hint}` : ''}  ${first.filePath}:${first.line}:${first.column}`)
    }
  }
  return lines.length ? `${lines.join('\n')}\n` : ''
}

function outputReport(report: CLILintReport, format: 'stylish' | 'json') {
  if (format === 'stylish') {
    const output = formatStylish(report)
    if (output) process.stderr.write(output)
  } else {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  }
}

function resolveSourceInputs(cwd: string, specifiedSourcePaths: string[], options: LintOptions): SourceInput[] {
  if (options.stdin) {
    const filePath = path.resolve(cwd, options.stdinFilepath || 'stdin.html')
    return [{
      filePath,
      content: fs.readFileSync(0, 'utf8'),
      stdin: true
    }]
  }
  const sourcePatterns = normalizeSourcePatterns(specifiedSourcePaths)
  const explicit = specifiedSourcePaths.length > 0
  const policy = new SourcePolicy(cwd)
  return resolveSourcePaths(policy, sourcePatterns, explicit ? [] : DEFAULT_IGNORE_PATTERNS).filter(source => policy.accepts(source, explicit)).map(source => readSource(path.resolve(cwd, source)))
}

function lintInputs(
  inputs: SourceInput[],
  rules: Record<MasterCSSLintRuleId, boolean>,
  lintSession: MasterCSSToolingSession
) {
  return inputs.map((input) => lintMasterCSSContent({
    content: input.content,
    filePath: input.filePath,
    rules,
    ruleOptions: { 'no-invalid-classes': { disallowUnknownClass: true } },
    lintSession
  }))
}

function applyFileFixes(
  inputs: SourceInput[],
  rules: Record<MasterCSSLintRuleId, boolean>,
  lintSession: MasterCSSToolingSession
) {
  for (const input of inputs) {
    if (input.stdin) continue
    const fixed = fixMasterCSSContent({
      content: input.content,
      filePath: input.filePath,
      rules,
      lintSession
    })
    if (fixed !== input.content) {
      if (input.lossy) {
        process.stderr.write(`Cannot fix ${input.filePath}: it is not valid UTF-8.\n`)
        continue
      }
      fs.writeFileSync(input.filePath, fixed)
      input.content = fixed
    }
  }
}

export default async function runLint(specifiedSourcePaths: string[] = [], options: LintOptions = {}) {
  const cwd = path.resolve(options.cwd || process.cwd())
  const format = options.format || 'json'
  const exitCode = options.exitCode || 'diagnostics'
  const rules = resolveMasterCSSLintRules(options.rules)
  const inputs = resolveSourceInputs(cwd, specifiedSourcePaths, options)
  let manifestResult: Awaited<ReturnType<typeof loadProjectManifest>>

  try {
    manifestResult = await loadProjectManifest({
      root: cwd,
      baseManifest: defaultManifest
    })
  } catch (error) {
    const diagnostic = createManifestDiagnostic(cwd, error)
    const manifest: CLILintReport['manifest'] = {
      status: 'error',
      entries: [],
      diagnostics: [diagnostic]
    }
    const report = createReport(cwd, manifest, [createManifestFileResult(cwd, [diagnostic])], [])
    outputReport(report, format)
    if (exitCode !== 'never') process.exitCode = 1
    return report
  }

  const lintSession = createToolingSessionSync({
    manifest: manifestResult.manifest
  })
  let results: MasterCSSLintFileResult[]
  try {
    results = lintInputs(inputs, rules, lintSession)
    if (options.fix && !options.fixDryRun) {
      applyFileFixes(inputs, rules, lintSession)
      results = lintInputs(inputs, rules, lintSession)
    }
  } finally {
    lintSession.dispose()
  }

  const { files, unrecognizedClasses } = separateUnrecognizedClasses(results, {
    nativeClassNames: manifestResult.nativeClassNames,
    sources: inputs
  })
  const manifest: CLILintReport['manifest'] = {
    status: 'loaded',
    entries: [...manifestResult.entries],
    diagnostics: []
  }
  const report = createReport(
    cwd,
    manifest,
    files.filter((file) => file.diagnostics.length),
    inputs.map(input => input.filePath),
    unrecognizedClasses
  )
  outputReport(report, format)

  if (exitCode !== 'never' && (report.summary.errors || report.summary.warnings > parseMaxWarnings(options.maxWarnings))) {
    process.exitCode = 1
  }
  return report
}
