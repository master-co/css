import {
  type MasterCSSToolingSession,
  createToolingSessionSync
} from '@master/css-tooling/node'
import type {
  MasterCSSLanguageInspection
} from '@master/css-tooling/language'
import type { MasterCSSManifest } from '@master/css-schema/manifest'

export function createMCPToolingSession(manifest: MasterCSSManifest, nativeClassNames: readonly string[] = []) {
  return createToolingSessionSync({ manifest, nativeClassNames })
}

export function compactClassInspection(
  session: MasterCSSToolingSession,
  className: string,
  includeRules = false,
  resolvedInspection?: MasterCSSLanguageInspection
) {
  const inspection = resolvedInspection ?? session.inspectClassName(className)
  return {
    ...inspection,
    variables: inspection.variables.map(({ key, variable }) => ({
      key,
      variable: { ...variable, dependencies: [...(variable.dependencies ?? [])] }
    })),
    rules: inspection.rules.map((rule) => {
      if (includeRules) return rule
      const { text: _text, ...metadata } = rule
      return metadata
    })
  }
}

/** Verified spellings for a class that styles nothing, closest first, and the reasons lint gives. */
export function lintClassName(session: MasterCSSToolingSession, className: string, nativeClassNames: readonly string[] = []) {
  if (nativeClassNames.includes(className)) return { problems: [], suggestions: [] }
  const problems = session.analyzeLintClassList(className, [className], { disallowUnknownClass: true }).diagnostics
    .filter(({ ruleId }) => ruleId === 'no-invalid-classes')
  const suggestions = [...new Set(problems.flatMap(({ data }) => Array.isArray(data?.suggestions) ? data.suggestions : []))]
  return { problems, suggestions }
}

/** What a class list needs to know about one class: its statuses, and what to write when it styles nothing. */
export function summarizeClassInspection(session: MasterCSSToolingSession, className: string, nativeClassNames: readonly string[] = []) {
  const { matchStatus, cssSyntaxStatus, cssValueStatus, browserSupport, diagnostics = [] } = session.inspectClassName(className)
  const { problems, suggestions } = lintClassName(session, className, nativeClassNames)
  const reported = diagnostics.filter(({ severity }) => severity !== 'info')
  return {
    className, matchStatus, cssSyntaxStatus, cssValueStatus, browserSupport,
    // Defined by a stylesheet of the project rather than by a utility.
    ...(matchStatus !== 'matched' && nativeClassNames.includes(className) ? { native: true } : {}),
    ...(suggestions.length ? { suggestions } : {}),
    diagnostics: reported.length ? reported : problems.map(({ code, message }) => ({ code, severity: 'error' as const, message }))
  }
}
