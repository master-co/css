import type { MasterCSSLintFileResult, MasterCSSLintSourceDiagnostic } from './source'

const MAX_LOCATIONS = 5
const unrecognizedCodes = new Set(['unknown-class', 'UNKNOWN_TOKEN'])

/** A class that generates no CSS and that no loaded project stylesheet defines. */
export interface MasterCSSUnrecognizedClass {
  className: string
  /** Why a registered utility rejects this spelling, such as an unknown token. */
  reason?: string
  /** Spellings that generate CSS, closest first. One can be several classes separated by spaces. */
  suggestions: string[]
  count: number
  /** The first occurrences. */
  locations: { filePath: string, line: number, column: number }[]
}

export interface MasterCSSLintFileSource {
  readonly filePath: string
  readonly content: string
}

/** The verified spellings of a diagnostic as one sentence part, such as `Use "p-md" or "p(16)".` */
export function formatClassSuggestions(suggestions: unknown) {
  return Array.isArray(suggestions) && suggestions.length
    ? `Use ${suggestions.map((suggestion) => `"${suggestion}"`).join(' or ')}.`
    : ''
}

/** Class names selected in the `<style>` elements of a document or component. */
function styledClassNames(content: string) {
  return [...content.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .flatMap(([, css]) => [...css.matchAll(/\.(-?[_a-z][\w-]*)/gi)].map(([, className]) => className))
}

/**
 * Moves classes that can belong to author CSS or scripts out of the lint
 * diagnostics, grouped by name. Lint with `disallowUnknownClass` to collect them.
 */
export function separateUnrecognizedClasses(
  files: readonly MasterCSSLintFileResult[],
  options: {
    /** Classes that loaded project stylesheets define. */
    readonly nativeClassNames?: Iterable<string>
    /** Linted sources, whose `<style>` elements define classes for the same file. */
    readonly sources?: readonly MasterCSSLintFileSource[]
  } = {}
): { files: MasterCSSLintFileResult[], unrecognizedClasses: MasterCSSUnrecognizedClass[] } {
  const nativeClassNames = new Set(options.nativeClassNames)
  const contents = new Map(options.sources?.map(({ filePath, content }) => [filePath, content]))
  const unrecognized = new Map<string, MasterCSSUnrecognizedClass>()
  const collect = (filePath: string, diagnostic: MasterCSSLintSourceDiagnostic, styled: ReadonlySet<string>) => {
    const className = String(diagnostic.data?.className)
    if (nativeClassNames.has(className) || styled.has(className)) return
    const entry = unrecognized.get(className) ?? {
      className,
      ...(diagnostic.code === 'unknown-class' ? {} : { reason: diagnostic.message }),
      suggestions: Array.isArray(diagnostic.data?.suggestions) ? diagnostic.data.suggestions : [],
      count: 0,
      locations: []
    }
    entry.count++
    if (entry.locations.length < MAX_LOCATIONS) entry.locations.push({ filePath, ...diagnostic.loc.start })
    unrecognized.set(className, entry)
  }
  const remaining = files.map((file) => {
    const diagnostics = file.diagnostics.filter(({ code }) => !unrecognizedCodes.has(code))
    if (diagnostics.length === file.diagnostics.length) return file
    const styled = new Set(styledClassNames(contents.get(file.filePath) ?? ''))
    for (const diagnostic of file.diagnostics) {
      if (unrecognizedCodes.has(diagnostic.code)) collect(file.filePath, diagnostic, styled)
    }
    return { ...file, diagnostics }
  })
  return {
    files: remaining,
    // Fixable names first: the rest can be hooks for scripts or other stylesheets.
    unrecognizedClasses: [...unrecognized.values()]
      .sort((a, b) => Number(b.suggestions.length > 0) - Number(a.suggestions.length > 0))
  }
}
