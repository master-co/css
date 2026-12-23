import type { MasterCSSSourceRange as SourceRange } from '@master/css-binding/tooling'
import {
  type MasterCSSCanonicalClassesReportOptions,
  type MasterCSSInvalidClassesReportOptions,
  type MasterCSSLintDiagnostic,
  type MasterCSSLintDiagnosticData,
  type MasterCSSLintDiagnosticSeverity,
  type MasterCSSLintFix,
  type MasterCSSLintRange,
  type MasterCSSLintRuleId,
  type MasterCSSUnapprovedRawValueClassesReportOptions,
  type MasterCSSComponentClassesReportOptions
} from './diagnostics'
import type { MasterCSSDocumentAnalysisSettings } from '../language/contracts'
import type { MasterCSSToolingSession } from '../tooling-session'

const MAX_FIX_PASSES = 10

export const masterCSSLintRuleIds: readonly MasterCSSLintRuleId[] = Object.freeze([
  'sort-classes',
  'no-invalid-classes',
  'no-conflicting-classes',
  'prefer-canonical-classes',
  'no-unapproved-raw-values',
  'prefer-component-classes',
  'no-legacy-classes'
])

export const defaultMasterCSSLintRules: Readonly<Record<MasterCSSLintRuleId, boolean>> = Object.freeze({
  'sort-classes': true,
  'no-invalid-classes': true,
  'no-conflicting-classes': true,
  'prefer-canonical-classes': true,
  'no-unapproved-raw-values': false,
  'prefer-component-classes': false,
  'no-legacy-classes': false
})

export type MasterCSSLintFileSourceKind = 'source' | 'stylesheet' | 'manifest'
export type MasterCSSLintDiagnosticSourceKind = 'class-attribute' | 'class-expression' | 'manifest'
export type MasterCSSLintSourceFixKind = 'class-list'
export type MasterCSSLintSourceFixSafety = 'safe'

export interface MasterCSSLintSourceLocation {
  line: number
  column: number
}

export interface MasterCSSLintSourceLocationRange {
  start: MasterCSSLintSourceLocation
  end: MasterCSSLintSourceLocation
}

export interface MasterCSSLintSourceFix {
  kind: MasterCSSLintSourceFixKind
  safety: MasterCSSLintSourceFixSafety
  range: MasterCSSLintRange
  text: string
  description: string
  requiresFormatting: boolean
}

export interface MasterCSSLintSourceDiagnostic {
  ruleId?: MasterCSSLintRuleId | 'manifest'
  code: string
  severity: MasterCSSLintDiagnosticSeverity
  message: string
  range: MasterCSSLintRange
  loc: MasterCSSLintSourceLocationRange
  source: 'Master CSS'
  sourceKind: MasterCSSLintDiagnosticSourceKind
  data?: MasterCSSLintDiagnosticData
  fixes?: MasterCSSLintSourceFix[]
}

export interface MasterCSSLintFileResult {
  filePath: string
  languageId: string
  sourceKind: MasterCSSLintFileSourceKind
  diagnostics: MasterCSSLintSourceDiagnostic[]
}

export interface MasterCSSLintSummary {
  files: number
  diagnostics: number
  errors: number
  warnings: number
  fixable: number
  safeFixes: number
}

export interface MasterCSSLintContentOptions {
  content: string
  filePath: string
  rules?: Partial<Record<MasterCSSLintRuleId, boolean>>
  ruleOptions?: MasterCSSLintContentRuleOptions
  severities?: Partial<Record<MasterCSSLintRuleId, MasterCSSLintDiagnosticSeverity>>
  /** The attributes, functions and declarations that hold class lists. */
  settings?: MasterCSSDocumentAnalysisSettings
  lintSession: Pick<
    MasterCSSToolingSession,
    'analyzeLintClassList' | 'analyzeLintDocument' | 'tokenizeClassList'
  >
}

export type MasterCSSFixContentOptions = MasterCSSLintContentOptions

export interface MasterCSSLintContentRuleOptions {
  'no-invalid-classes'?: MasterCSSInvalidClassesReportOptions
  'prefer-canonical-classes'?: MasterCSSCanonicalClassesReportOptions
  'no-unapproved-raw-values'?: MasterCSSUnapprovedRawValueClassesReportOptions
  'prefer-component-classes'?: MasterCSSComponentClassesReportOptions
}

interface ClassListContext {
  range: SourceRange
  text: string
  sourceKind: Exclude<MasterCSSLintDiagnosticSourceKind, 'manifest'>
  unescape?: string | false
  classNames: string[]
  transformed: boolean
  /** Classes the same element always receives from its other class lists. */
  elementClassNames?: string[]
  conditional?: boolean
}

const languageByExtension: Record<string, string> = {
  '.astro': 'astro',
  '.css': 'css',
  '.htm': 'html',
  '.html': 'html',
  '.js': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.jsx': 'javascriptreact',
  '.less': 'less',
  '.md': 'markdown',
  '.mdx': 'mdx',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.php': 'html',
  '.pug': 'pug',
  '.rs': 'rust',
  '.scss': 'scss',
  '.svelte': 'svelte',
  '.ts': 'typescript',
  '.tsx': 'typescriptreact',
  '.vue': 'vue'
}

const stylesheetLanguageIds = new Set(['css', 'scss', 'less'])

export function resolveMasterCSSLintRules(option: string | undefined): Record<MasterCSSLintRuleId, boolean> {
  if (!option) return { ...defaultMasterCSSLintRules }
  const resolved = Object.fromEntries(masterCSSLintRuleIds.map((ruleId) => [ruleId, false])) as Record<MasterCSSLintRuleId, boolean>
  for (const rule of option.split(',').map((item) => item.trim()).filter(Boolean)) {
    if (rule === 'recommended') {
      Object.assign(resolved, defaultMasterCSSLintRules)
      continue
    }
    if (rule === 'all') {
      for (const ruleId of masterCSSLintRuleIds) resolved[ruleId] = true
      continue
    }
    if (!masterCSSLintRuleIds.includes(rule as MasterCSSLintRuleId)) {
      throw new Error(`Unknown Master CSS lint rule "${rule}".`)
    }
    resolved[rule as MasterCSSLintRuleId] = true
  }
  return resolved
}

function resolveRules(rules: Partial<Record<MasterCSSLintRuleId, boolean>> | undefined) {
  return {
    ...defaultMasterCSSLintRules,
    ...rules
  }
}

function getLanguageId(filePath: string) {
  const separator = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  const dot = filePath.lastIndexOf('.')
  const extension = dot > separator ? filePath.slice(dot).toLowerCase() : ''
  return languageByExtension[extension] || 'html'
}

function getFileSourceKind(languageId: string): MasterCSSLintFileSourceKind {
  return stylesheetLanguageIds.has(languageId) ? 'stylesheet' : 'source'
}

function detectClassListUnescape(content: string, range: SourceRange) {
  const quote = content[range.start - 1]
  return quote === '"' || quote === '\'' || quote === '`' ? quote : false
}

function inferClassSourceKind(content: string, range: SourceRange): Exclude<MasterCSSLintDiagnosticSourceKind, 'manifest'> {
  const prefix = content.slice(Math.max(0, range.start - 80), range.start)
  return /(?:^|[\s{<])(?:class|className|class:list|:class|v-bind:class|\[class\]|\[className\]|\[ngClass\])\s*=\s*(?:"|'|`|\{[^]*$)/.test(prefix)
    ? 'class-attribute'
    : 'class-expression'
}

function collectClassListContexts(
  content: string,
  filePath: string,
  lintSession: Pick<MasterCSSToolingSession, 'analyzeLintDocument' | 'tokenizeClassList'>,
  analysis = lintSession.analyzeLintDocument(content, getLanguageId(filePath))
): ClassListContext[] {
  const positions = analysis.classPositions
  const contexts = new Map<string, ClassListContext>()
  for (const position of positions) {
    const contextRange = position.contextRange
    const key = `${contextRange.start}:${contextRange.end}`
    const existing = contexts.get(key)
    if (existing) {
      existing.classNames.push(position.token)
      existing.transformed ||= position.raw !== position.token
      continue
    }
    contexts.set(key, {
      range: contextRange,
      text: content.slice(contextRange.start, contextRange.end),
      sourceKind: inferClassSourceKind(content, contextRange),
      unescape: detectClassListUnescape(content, contextRange),
      classNames: [position.token],
      transformed: position.raw !== position.token,
    })
  }
  for (const group of analysis.classListGroups ?? []) {
    const lists = group.lists.flatMap(({ range, conditional }) => {
      const context = contexts.get(`${range.start}:${range.end}`)
      return context ? [{ context, conditional }] : []
    })
    for (const list of lists) {
      const elementClassNames = [...new Set(lists
        .filter((other) => other !== list && !other.conditional)
        .flatMap((other) => other.context.classNames))]
      if (!elementClassNames.length) continue
      list.context.elementClassNames = elementClassNames
      list.context.conditional = list.conditional
    }
  }
  return [...contexts.values()].map(context => {
    const tokens = lintSession.tokenizeClassList(context.text, context.unescape).map(item => item.token)
    context.transformed ||= tokens.length !== context.classNames.length || tokens.some((token, index) => token !== context.classNames[index])
    return context
  }).sort((a, b) => a.range.start - b.range.start || a.range.end - b.range.end)
}

function offsetToLocation(content: string, offset: number): MasterCSSLintSourceLocation {
  let line = 1
  let lineStart = 0
  for (let index = 0; index < offset; index++) {
    if (content[index] === '\n') {
      line++
      lineStart = index + 1
    }
  }
  return {
    line,
    column: offset - lineStart + 1
  }
}

function toLocationRange(content: string, range: SourceRange): MasterCSSLintSourceLocationRange {
  return {
    start: offsetToLocation(content, range.start),
    end: offsetToLocation(content, range.end)
  }
}

function createContextLintDiagnostics(
  context: ClassListContext,
  rules: Record<MasterCSSLintRuleId, boolean>,
  options: MasterCSSLintContentOptions
) {
  const shouldAnalyze = Object.values(rules).some(Boolean)
  // Escapes and character references are not class syntax; check the classes they write.
  const text = context.transformed ? context.classNames.join(' ') : context.text
  const diagnostics = shouldAnalyze
    ? options.lintSession.analyzeLintClassList(text, context.classNames, {
      disallowUnknownClass: options.ruleOptions?.['no-invalid-classes']?.disallowUnknownClass,
      rawValuePolicy: rules['no-unapproved-raw-values']
        ? options.ruleOptions?.['no-unapproved-raw-values'] || {}
        : undefined,
      canonicalOptions: rules['prefer-canonical-classes']
        ? options.ruleOptions?.['prefer-canonical-classes'] || {}
        : undefined,
      remoteStylingPolicy: rules['prefer-component-classes']
        ? { max: options.ruleOptions?.['prefer-component-classes']?.max }
        : undefined,
      ...(rules['no-legacy-classes'] ? { legacyClasses: true } : {}),
      ...(rules['no-conflicting-classes'] && context.elementClassNames
        ? { elementClassNames: context.elementClassNames, conditional: context.conditional }
        : {}),
    }).diagnostics
      .filter(({ ruleId }) => rules[ruleId])
      .map((diagnostic): MasterCSSLintDiagnostic => ({
        ...diagnostic,
        severity: options.severities?.[diagnostic.ruleId]
          || (diagnostic.ruleId === 'no-invalid-classes' ? 'error' : 'warning'),
        fix: diagnostic.fix
      }))
    : []
  return diagnostics
}

function toSourceFix(context: ClassListContext, fix: MasterCSSLintFix): MasterCSSLintSourceFix | undefined {
  if (context.transformed) return

  return {
    kind: 'class-list',
    safety: 'safe',
    range: {
      start: context.range.start + fix.range.start,
      end: context.range.start + fix.range.end
    },
    text: fix.text,
    description: 'Replace the class list text.',
    requiresFormatting: false
  }
}

function toSourceDiagnostic(
  content: string,
  context: ClassListContext,
  diagnostic: MasterCSSLintDiagnostic
): MasterCSSLintSourceDiagnostic {
  const range = context.transformed ? context.range : {
    start: context.range.start + diagnostic.range.start,
    end: context.range.start + diagnostic.range.end
  }
  const fix = diagnostic.fix && toSourceFix(context, diagnostic.fix)

  return {
    ruleId: diagnostic.ruleId,
    code: diagnostic.code,
    severity: diagnostic.severity,
    message: diagnostic.message,
    range,
    loc: toLocationRange(content, range),
    source: 'Master CSS',
    sourceKind: context.sourceKind,
    ...(diagnostic.data ? { data: diagnostic.data } : {}),
    ...(fix ? { fixes: [fix] } : {})
  }
}

export function lintMasterCSSContent(options: MasterCSSLintContentOptions): MasterCSSLintFileResult {
  const diagnostics: MasterCSSLintSourceDiagnostic[] = []
  const rules = resolveRules(options.rules)
  const document = options.lintSession.analyzeLintDocument(options.content, getLanguageId(options.filePath), options.settings)
  for (const diagnostic of document.diagnostics ?? []) {
    if (diagnostic.severity === 'info') continue
    const range = diagnostic.range ?? { start: 0, end: 0 }
    diagnostics.push({
      code: diagnostic.code,
      severity: diagnostic.severity,
      message: diagnostic.message,
      range,
      loc: toLocationRange(options.content, range),
      source: 'Master CSS',
      sourceKind: 'class-expression'
    })
  }
  for (const context of collectClassListContexts(options.content, options.filePath, options.lintSession, document)) {
    diagnostics.push(...createContextLintDiagnostics(context, rules, options).map((diagnostic) => toSourceDiagnostic(options.content, context, diagnostic)))
  }
  const languageId = getLanguageId(options.filePath)
  return {
    filePath: options.filePath,
    languageId,
    sourceKind: getFileSourceKind(languageId),
    diagnostics
  }
}

function applyReplacement(content: string, range: SourceRange, text: string) {
  return content.slice(0, range.start) + text + content.slice(range.end)
}

function uniqueFixes(fixes: MasterCSSLintSourceFix[]) {
  const seen = new Set<string>()
  return fixes.filter((fix) => {
    const key = `${fix.kind}:${fix.range.start}:${fix.range.end}:${fix.text}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}


function applyFixes(content: string, fixes: MasterCSSLintSourceFix[]) {
  let fixed = content
  for (const fix of fixes) {
    fixed = applyReplacement(fixed, fix.range, fix.text)
  }
  return fixed
}

function fixClassListText(context: ClassListContext, rules: Record<MasterCSSLintRuleId, boolean>, options: MasterCSSLintContentOptions) {
  if (context.transformed) return context.text
  let fixed = context.text
  for (let pass = 0; pass < MAX_FIX_PASSES; pass++) {
    const nextContext: ClassListContext = {
      ...context,
      range: { start: 0, end: fixed.length },
      text: fixed,
      classNames: options.lintSession.tokenizeClassList(fixed, context.unescape).map(({ token }) => token),
      // Element conflicts carry no fix, so fix passes skip that analysis.
      elementClassNames: undefined
    }
    const fix = createContextLintDiagnostics(nextContext, rules, options)
      .map((diagnostic) => diagnostic.fix)
      .find((fix): fix is MasterCSSLintFix => Boolean(fix))
    if (!fix) return fixed
    const next = applyReplacement(fixed, fix.range, fix.text)
    if (next === fixed) return fixed
    fixed = next
  }
  return fixed
}

function fixSafeClassLists(content: string, filePath: string, rules: Record<MasterCSSLintRuleId, boolean>, options: MasterCSSLintContentOptions) {
  const replacements = collectClassListContexts(content, filePath, options.lintSession)
    .map((context) => ({
      range: context.range,
      text: fixClassListText(context, rules, options)
    }))
    .filter((replacement) => content.slice(replacement.range.start, replacement.range.end) !== replacement.text)
    .sort((a, b) => b.range.start - a.range.start || b.range.end - a.range.end)

  return applyFixes(content, replacements.map((replacement) => ({
    kind: 'class-list',
    safety: 'safe',
    range: replacement.range,
    text: replacement.text,
    description: 'Replace the class list text.',
    requiresFormatting: false
  })))
}

export function fixMasterCSSContent(options: MasterCSSFixContentOptions) {
  return fixSafeClassLists(options.content, options.filePath, resolveRules(options.rules), options)
}

export function summarizeMasterCSSLintFiles(files: MasterCSSLintFileResult[]): MasterCSSLintSummary {
  const diagnostics = files.flatMap((file) => file.diagnostics)
  const fixes = diagnostics.flatMap((diagnostic) => diagnostic.fixes ?? [])
  return {
    files: files.length,
    diagnostics: diagnostics.length,
    errors: diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length,
    warnings: diagnostics.filter((diagnostic) => diagnostic.severity === 'warning').length,
    fixable: diagnostics.filter((diagnostic) => diagnostic.fixes?.length).length,
    safeFixes: fixes.filter((fix) => fix.safety === 'safe').length,
  }
}
