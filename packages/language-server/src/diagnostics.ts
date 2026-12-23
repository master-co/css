import { DiagnosticSeverity } from 'vscode-languageserver/node'
import { TextDocument } from 'vscode-languageserver-textdocument'
import { CSSDirectiveError } from '@master/css-schema/css-directives'
import { MasterCSSError, type MasterCSSDiagnostic } from '@master/css-schema'
import { collectStyleElements } from '@master/css-tooling/language'

const CSS_DIAGNOSTIC_LANGUAGE_IDS = new Set(['css', 'scss', 'less'])
const SFC_DIAGNOSTIC_LANGUAGE_IDS = new Set(['vue', 'svelte', 'astro'])
const PREPROCESSOR_LANGUAGE_IDS = new Set(['scss', 'less'])
/** Strings, block comments and URLs (kept), then line comments, variables and Sass mixins that would stop the CSS compiler. */
const PREPROCESSOR_STATEMENT_RE = /("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\*[\s\S]*?\*\/|\burl\([^)]*\))|\/\/.*|(?<=^[ \t]*|[;{}]\s*)(?:\$[\w-]+|@(?!page\b)[\w-]+)\s*:(?:[^;{}()]|\([^;{}()]*\))*;|@mixin\b(?!\s+--)/gm
/** Variables, interpolations, at-rules that CSS and Master CSS do not define, and LESS mixin calls. */
const PREPROCESSOR_SYNTAX_RE = /\$[\w-]|[#@]\{|@(?!(?:media|supports|container|layer|scope|starting-style|theme|utility|mixin|apply|contents|safelist|blocklist|source|reference|preserve|prune|custom-media|custom-container)\b)[\w-]+|(?:^|[;{}])\s*[.#][\w-]+\s*(?:\([^()]*\)\s*)?;/

interface CSSDiagnosticSource {
  source: string
  offset: number
  /** SCSS or LESS, whose own syntax only the preprocessor can check. */
  preprocessed: boolean
}

export function getMasterCSSDiagnostics(error: unknown): readonly MasterCSSDiagnostic[] | undefined {
  if (error instanceof MasterCSSError) return error.diagnostics
  if (
    !error
    || typeof error !== 'object'
    || (error as { name?: unknown }).name !== 'MasterCSSError'
  ) return
  const diagnostics = (error as { diagnostics?: unknown }).diagnostics
  if (!Array.isArray(diagnostics)) return
  return diagnostics as readonly MasterCSSDiagnostic[]
}

export function toLSPDiagnosticSeverity(severity: MasterCSSDiagnostic['severity']) {
  switch (severity) {
    case 'warning':
      return DiagnosticSeverity.Warning
    case 'information':
      return DiagnosticSeverity.Information
    default:
      return DiagnosticSeverity.Error
  }
}

export function isCSSDiagnosticDocument(textDocument: TextDocument) {
  return CSS_DIAGNOSTIC_LANGUAGE_IDS.has(textDocument.languageId)
    || SFC_DIAGNOSTIC_LANGUAGE_IDS.has(textDocument.languageId)
}

function createCSSDiagnosticSource(source: string, offset: number, language: string): CSSDiagnosticSource {
  const preprocessed = PREPROCESSOR_LANGUAGE_IDS.has(language)
  return {
    // Replacements keep every offset. The compiler skips the body of an at-rule it does not know.
    source: preprocessed
      ? source.replace(PREPROCESSOR_STATEMENT_RE, (statement, kept?: string) => kept
        ?? (statement === '@mixin' ? '@-sass' : statement.replace(/[^\r\n]/g, ' ')))
      : source,
    offset,
    preprocessed
  }
}

/** Whether the statement at `offset`, or a block around it, depends on what the preprocessor generates. */
export function usesPreprocessorSyntax(source: string, offset: number) {
  let depth = 0
  let end = offset
  for (; end < source.length; end++) {
    if (source[end] === '{') depth++
    else if (source[end] === '}' && --depth <= 0) break
    else if (source[end] === ';' && !depth) break
  }
  if (PREPROCESSOR_SYNTAX_RE.test(source.slice(offset, end + 1))) return true
  depth = 0
  for (let index = offset - 1; index > 0; index--) {
    if (source[index] === '}') depth++
    if (source[index] !== '{') continue
    if (depth) {
      depth--
      continue
    }
    const start = Math.max(...[';', '{', '}'].map((delimiter) => source.lastIndexOf(delimiter, index - 1))) + 1
    if (PREPROCESSOR_SYNTAX_RE.test(source.slice(start, index))) return true
  }
  return false
}

export function getCSSDiagnosticSources(textDocument: TextDocument): CSSDiagnosticSource[] {
  const text = textDocument.getText()
  if (CSS_DIAGNOSTIC_LANGUAGE_IDS.has(textDocument.languageId)) {
    return [createCSSDiagnosticSource(text, 0, textDocument.languageId)]
  }
  if (!SFC_DIAGNOSTIC_LANGUAGE_IDS.has(textDocument.languageId)) return []
  return collectStyleElements(text)
    .filter(({ language }) => CSS_DIAGNOSTIC_LANGUAGE_IDS.has(language))
    .map(({ language, start, end }) => createCSSDiagnosticSource(text.slice(start, end), start, language))
}

function isCSSDirectiveError(error: unknown): error is CSSDirectiveError {
  return error instanceof CSSDirectiveError
    || (
      !!error
      && typeof error === 'object'
      && (error as { name?: unknown }).name === 'CSSDirectiveError'
      && typeof (error as { code?: unknown }).code === 'string'
    )
}

export function toCSSDirectiveError(error: unknown): CSSDirectiveError | undefined {
  if (isCSSDirectiveError(error)) return error
  if (!error || typeof error !== 'object') return
  const diagnostic = error as {
    code?: unknown
    message?: unknown
    source?: unknown
    range?: unknown
  }
  if (typeof diagnostic.code !== 'string' || typeof diagnostic.message !== 'string') return
  const range = diagnostic.range
  if (!range || typeof range !== 'object') return
  const { start, end } = range as { start?: unknown, end?: unknown }
  if (typeof start !== 'number' || typeof end !== 'number') return
  return new CSSDirectiveError(
    diagnostic.code,
    diagnostic.message,
    {
      ...(typeof diagnostic.source === 'string' && diagnostic.source ? { file: diagnostic.source } : {}),
      range: { start, end }
    }
  )
}
