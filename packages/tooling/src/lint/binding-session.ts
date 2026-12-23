import {
  createToolingBinding,
  type MasterCSSLintBindingSession,
  type MasterCSSLanguageBindingSession,
  type MasterCSSValidatorBindingSession
} from '@master/css-binding/tooling'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import type {
  MasterCSSLintCanonicalClassGroupSuggestions,
  MasterCSSLintCanonicalClassSuggestions,
  MasterCSSLintRawValueCandidates,
  MasterCSSValidatorBatch
} from '@master/css-binding/tooling'
import { MASTER_CSS_LINT_BATCH_VERSION } from '@master/css-binding/tooling'
import { validateRuleDeclarations } from '../value-validation'
import type { MasterCSSDocumentAnalysisSettings } from '../language/contracts'
import type {
  CanonicalClassNameOptions,
  RawValuePolicyOptions
} from './contracts'
import type {
  MasterCSSLintAnalysis,
  MasterCSSLintCanonicalClassGroupSuggestion,
  MasterCSSLintCanonicalClassSuggestion,
  MasterCSSLintClassListAnalysis,
  MasterCSSLintClassListOptions,
  MasterCSSLintDiagnosticInput,
  MasterCSSLintDocumentAnalysis,
  MasterCSSLintRawValueCandidate,
  MasterCSSLintToken
} from './analysis'

export interface LintSession {
  suggestClasses: MasterCSSLintBindingSession['suggestClasses']
  inspectDesignSystem: MasterCSSLintBindingSession['inspectDesignSystem']
  tokenizeClassList(classList: string, unescape?: string | false): readonly MasterCSSLintToken[]
  analyzeDocument(source: string, languageId: string, settings?: MasterCSSDocumentAnalysisSettings): MasterCSSLintDocumentAnalysis
  analyze(classNames: string[]): MasterCSSLintAnalysis
  canonicalClassGroups(
    classNames: string[],
    options?: CanonicalClassNameOptions
  ): readonly MasterCSSLintCanonicalClassGroupSuggestion[]
  canonicalClassNames(
    classNames: string[],
    options?: CanonicalClassNameOptions
  ): readonly MasterCSSLintCanonicalClassSuggestion[]
  rawValueCandidates(classNames: string[]): readonly MasterCSSLintRawValueCandidate[]
  analyzeClassList(
    classList: string,
    classNames: string[],
    options?: MasterCSSLintClassListOptions
  ): MasterCSSLintClassListAnalysis
  dispose(): void
}

function resolveRawValuePolicy(
  options: RawValuePolicyOptions | undefined
) {
  if (!options) return
  if (options.allowRawValues) {
    return {
      allowRawValues: true,
      allowProperties: options.allowProperties || [],
    requireProperties: options.requireProperties || [],
      allowedPatterns: []
    }
  }
  return {
    allowRawValues: false,
    allowProperties: options.allowProperties || [],
    requireProperties: options.requireProperties || [],
    allowedPatterns: options.allowedPatterns || []
  }
}

interface BindingLintValidation {
  invalidGeneratedClasses: string[]
  validationErrors: string[][]
}

function collectHostRuleErrors(batch: MasterCSSValidatorBatch): string[][][] {
  return batch.classes.map((
    { rules }: MasterCSSValidatorBatch['classes'][number]
  ) => rules.map((
    { text }: MasterCSSValidatorBatch['classes'][number]['rules'][number]
  ) => validateRuleDeclarations(text).filter((declaration) => declaration.status === 'invalid').map((declaration) =>
    `Invalid CSS value: ${declaration.property}:${declaration.value}`
  )))
}

/**
 * Classes with a value that CSS does not define, such as the pre-2.0 token name in
 * `(border:1px_solid_gray-60)`. Authors may write a value the grammar cannot confirm; a
 * correction may not, apart from a substitution such as `var()`, which is resolved later.
 */
function collectUnverifiedClasses(batch: MasterCSSValidatorBatch): string[] {
  return batch.classes.filter(({ rules }) => rules.some(({ text }) =>
    validateRuleDeclarations(text).some(({ status, value }) =>
      status === 'invalid' || (status !== 'valid' && !/\b(?:var|env|attr)\(/i.test(value)))
  )).map(({ className }) => className)
}

export function bindLintSession(
  lint: MasterCSSLintBindingSession,
  validator: MasterCSSValidatorBindingSession,
  language: MasterCSSLanguageBindingSession
): LintSession {
  const resolveInputs = (classNames: string[]) => {
    const validation = validator.generateClassRules(classNames) as MasterCSSValidatorBatch
    const resolvedValidation = lint.resolveValidation(
      validation,
      collectHostRuleErrors(validation)
    ) as BindingLintValidation
    return {
      nativeSupport: undefined,
      ...resolvedValidation
    }
  }
  /** Classes that a correction may not propose: Rust verifies that they generate, the values they emit are a host check. */
  const rejectedCorrections = (classNames: string[]) => new Set([
    ...resolveInputs(classNames).invalidGeneratedClasses,
    ...collectUnverifiedClasses(validator.generateClassRules(classNames) as MasterCSSValidatorBatch)
  ])
  const withValidSuggestions = (result: MasterCSSLintClassListAnalysis): MasterCSSLintClassListAnalysis => {
    const suggestionsOf = ({ data }: MasterCSSLintDiagnosticInput) => Array.isArray(data?.suggestions) ? data.suggestions : []
    const classNames = [...new Set(result.diagnostics.flatMap(suggestionsOf).flatMap((suggestion) => suggestion.split(' ')))]
    if (!classNames.length) return result
    const rejected = rejectedCorrections(classNames)
    if (!rejected.size) return result
    return {
      ...result,
      diagnostics: result.diagnostics.map((diagnostic) => {
        if (!diagnostic.data?.suggestions) return diagnostic
        const { suggestions: _suggestions, ...data } = diagnostic.data
        const valid = suggestionsOf(diagnostic).filter((suggestion) => !suggestion.split(' ').some((className) => rejected.has(className)))
        return { ...diagnostic, data: { ...data, ...(valid.length ? { suggestions: valid } : {}) } }
      })
    }
  }
  return {
    inspectDesignSystem: (request) => lint.inspectDesignSystem(request),
    suggestClasses: (declarations) => lint.suggestClasses(declarations),
    tokenizeClassList(classList, unescape) {
      // The host range is a class list by definition, but an empty one holds no class.
      if (/^[\t\n\f\r ]*$/.test(classList)) return []
      return (language.analyzeDocument({
        source: classList,
        languageId: 'class-list',
        hostRanges: [{
          start: 0,
          end: classList.length,
          unescape: unescape ? [unescape] : []
        }]
      }) as ReturnType<LintSession['analyzeDocument']>).classPositions
    },
    analyzeDocument(source, languageId, settings) {
      return language.analyzeDocument({ source, languageId, settings }) as ReturnType<LintSession['analyzeDocument']>
    },
    analyze(classNames) {
      const inputs = resolveInputs(classNames)
      return lint.analyze(
        classNames,
        inputs.nativeSupport,
        inputs.invalidGeneratedClasses
      ) as MasterCSSLintAnalysis
    },
    canonicalClassNames(classNames, options) {
      const inputs = resolveInputs(classNames)
      return (lint.canonicalClassNames(
        classNames,
        inputs.nativeSupport,
        options
      ) as MasterCSSLintCanonicalClassSuggestions).suggestions
    },
    canonicalClassGroups(classNames, options) {
      const inputs = resolveInputs(classNames)
      return (lint.canonicalClassGroups(
        classNames,
        inputs.nativeSupport,
        options
      ) as MasterCSSLintCanonicalClassGroupSuggestions).suggestions
    },
    rawValueCandidates(classNames) {
      const inputs = resolveInputs(classNames)
      return (lint.rawValueCandidates(
        classNames,
        inputs.nativeSupport,
        inputs.invalidGeneratedClasses
      ) as MasterCSSLintRawValueCandidates).candidates
    },
    analyzeClassList(classList, classNames, options) {
      const inputs = resolveInputs(classNames)
      const elementClassNames = options?.elementClassNames?.length ? [...options.elementClassNames] : undefined
      const invalidGeneratedClasses = elementClassNames
        ? [...new Set([...inputs.invalidGeneratedClasses, ...resolveInputs(elementClassNames).invalidGeneratedClasses])]
        : inputs.invalidGeneratedClasses
      const analyze = (invalid: string[]) => lint.analyzeClassListPolicy({
        version: MASTER_CSS_LINT_BATCH_VERSION,
        classList,
        classNames,
        nativeSupport: inputs.nativeSupport,
        invalidGeneratedClasses: invalid,
        validationErrors: inputs.validationErrors,
        disallowUnknownClass: options?.disallowUnknownClass,
        canonicalOptions: options?.canonicalOptions,
        rawValuePolicy: resolveRawValuePolicy(options?.rawValuePolicy),
        remoteStylingPolicy: options?.remoteStylingPolicy && { ...options.remoteStylingPolicy },
        ...(elementClassNames ? { elementClassNames, conditional: Boolean(options?.conditional) } : {}),
        ...(options?.legacyClasses ? { legacyClasses: true } : {})
      }) as MasterCSSLintClassListAnalysis
      const result = withValidSuggestions(analyze(invalidGeneratedClasses))
      if (!options?.legacyClasses) return result
      // CSS value validity is a host check: re-run once without replacements it rejects.
      const replacements = [...new Set(result.diagnostics.flatMap(({ ruleId, data }) =>
        ruleId === 'no-legacy-classes' && typeof data?.replacement === 'string' ? [data.replacement] : []))]
      const rejected = replacements.length ? [...rejectedCorrections(replacements)] : []
      return rejected.length ? withValidSuggestions(analyze([...invalidGeneratedClasses, ...rejected])) : result
    },
    dispose() {
      lint.dispose()
      validator.dispose()
      language.dispose()
    }
  }
}

export async function createLintSession(
  manifest: MasterCSSManifest,
  options: { readonly binding?: 'auto' | 'native' | 'wasm' } = {}
): Promise<LintSession> {
  const tooling = await createToolingBinding({ binding: options.binding })
  const [lint, validator, language] = await Promise.all([
    tooling.createLintSession(manifest),
    tooling.createValidatorSession(manifest),
    tooling.createLanguageSession(manifest)
  ])
  return bindLintSession(lint, validator, language)
}
