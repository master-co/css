import {
  createToolingBinding
} from '@master/css-binding/tooling'
import type { MasterCSSBinding } from '@master/css-binding'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import {
  bindLexerSession,
  type LexerSession
} from './lexer/session'
import type {
  MasterCSSClassListAnalysis,
  MasterCSSClassListAnalysisRequest
} from './lexer/contracts'
import {
  bindLanguageSession,
  type LanguageSession
} from './language/session'
import { defaultClassLintSettings } from './lint/constants'
import {
  bindLintSession,
  type LintSession
} from './lint/binding-session'
import type {
  MasterCSSLintAnalysis,
  MasterCSSLintCanonicalClassGroupSuggestion,
  MasterCSSLintCanonicalClassSuggestion,
  MasterCSSLintClassListAnalysis,
  MasterCSSLintClassListOptions,
  MasterCSSLintDocumentAnalysis,
  MasterCSSLintRawValueCandidate,
  MasterCSSLintToken
} from './lint/analysis'
import {
  bindSourceExtractor,
  type SourceExtractor
} from './source/session'
import type {
  MasterCSSDecodedHTMLAttribute,
  MasterCSSSourceExtraction,
  MasterCSSSourceExtractionRequest
} from './source/contracts'
import {
  bindValidatorSession,
  type ValidatorSession
} from './validator/binding-session'
import type { MasterCSSClassValidationResult } from './validator/contracts'
import type { CanonicalClassNameOptions } from './lint/contracts'
import type {
  MasterCSSDocumentAnalysis,
  MasterCSSDocumentAnalysisRequest,
  MasterCSSDocumentAnalysisSettings,
  MasterCSSFormatDirectivesRequest,
  MasterCSSFormatDirectivesResult,
  MasterCSSLanguageClassifications,
  MasterCSSLanguageColorCandidate,
  MasterCSSLanguageColorPresentation,
  MasterCSSLanguageColorTokens,
  MasterCSSLanguageCompletionIndex,
  MasterCSSLanguageTokenFamilies,
  MasterCSSLanguageInspection,
  MasterCSSNativeDeclarationCompletion,
  MasterCSSNativeDeclarationCompletionRequest
} from './language/contracts'
import { freezeToolingResult } from './immutable'
import type { MasterCSSClassSuggestions, MasterCSSDesignSystemRequest, MasterCSSDesignSystemReport } from '@master/css-binding/tooling'

export interface ToolingSessionParts {
  readonly lexer: LexerSession
  readonly source: SourceExtractor
  readonly validator: ValidatorSession
  readonly lint: LintSession
  readonly language: LanguageSession
}

let bindToolingSession: (parts: ToolingSessionParts) => MasterCSSToolingSession

export interface MasterCSSToolingSessionOptions {
  readonly manifest: MasterCSSManifest
  /** Classes the project defines in native CSS; they report no diagnostics while they generate no rules. */
  readonly nativeClassNames?: readonly string[]
  readonly binding?: MasterCSSBinding
}

export class MasterCSSToolingSession implements Disposable {
  private disposed = false

  private constructor(private readonly parts: ToolingSessionParts) { }

  get binding(): 'native' | 'wasm' {
    this.assertActive()
    return this.parts.language.binding
  }

  /** Advisory declaration conversion; does not prove surrounding cascade or browser behavior. */
  suggestClasses(declarations: string): MasterCSSClassSuggestions {
    this.assertActive()
    const result = this.parts.lint.suggestClasses(declarations)
    if (result.version !== 1) throw new Error(`Unsupported class suggestions version: ${String(result.version)}`)
    return freezeToolingResult(result)
  }

  analyzeClassList(request: MasterCSSClassListAnalysisRequest): MasterCSSClassListAnalysis {
    this.assertActive()
    return freezeToolingResult(this.parts.lexer.analyze({
      classLists: request.classLists?.map((input) => ({
        source: input.source,
        ...(input.unescape ? { unescape: [...input.unescape] } : {})
      })),
      cssSources: request.cssSources ? [...request.cssSources] : undefined,
      escapeIdentifiers: request.escapeIdentifiers ? [...request.escapeIdentifiers] : undefined
    }))
  }

  extractSource(request: MasterCSSSourceExtractionRequest): MasterCSSSourceExtraction {
    this.assertActive()
    return freezeToolingResult(this.parts.source.extract({
      files: request.files.map((file) => ({ ...file }))
    }))
  }

  /** Decode HTML attribute contents without delimiters, preserving UTF-16 spans. */
  decodeHTMLAttribute(source: string): MasterCSSDecodedHTMLAttribute {
    this.assertActive()
    const result = this.parts.source.extract({ files: [], htmlAttributes: [source] }).htmlAttributes?.[0]
    if (!result) throw new Error('The loaded Master CSS source binding does not support HTML attribute mapping. Rebuild or update the binding.')
    return freezeToolingResult(result)
  }

  extractClassCandidates(content: string) {
    this.assertActive()
    return Object.freeze([...this.parts.source.extractClassCandidates(content)])
  }

  validateClassNames(classNames: readonly string[]): MasterCSSClassValidationResult {
    this.assertActive()
    return freezeToolingResult(this.parts.validator.generate(classNames))
  }

  lintClassNames(classNames: readonly string[]): MasterCSSLintAnalysis {
    this.assertActive()
    return freezeToolingResult(this.parts.lint.analyze([...classNames]))
  }

  /** Inspect authored CSS and tool-only definition information without generating CSS. */
  inspectDesignSystem(request: MasterCSSDesignSystemRequest): MasterCSSDesignSystemReport {
    this.assertActive()
    return freezeToolingResult(this.parts.lint.inspectDesignSystem(request))
  }

  tokenizeClassList(
    classList: string,
    unescape?: string | false
  ): readonly MasterCSSLintToken[] {
    this.assertActive()
    return freezeToolingResult(this.parts.lint.tokenizeClassList(classList, unescape))
  }

  /** `settings` names the places that hold class lists; the defaults are those of the editor. */
  analyzeLintDocument(
    source: string,
    languageId: string,
    settings: MasterCSSDocumentAnalysisSettings = defaultClassLintSettings
  ): MasterCSSLintDocumentAnalysis {
    this.assertActive()
    return freezeToolingResult(this.parts.lint.analyzeDocument(source, languageId, {
      classAttributes: settings.classAttributes,
      classFunctions: settings.classFunctions,
      classDeclarations: settings.classDeclarations,
      classAttributeBindings: settings.classAttributeBindings,
      // A fix must not rewrite the key or message another function receives.
      knownCallsOnly: settings.knownCallsOnly ?? true
    }))
  }

  analyzeLintClassList(
    classList: string,
    classNames: readonly string[],
    options?: MasterCSSLintClassListOptions
  ): MasterCSSLintClassListAnalysis {
    this.assertActive()
    return freezeToolingResult(
      this.parts.lint.analyzeClassList(classList, [...classNames], options)
    )
  }

  canonicalClassNames(
    classNames: readonly string[],
    options?: CanonicalClassNameOptions
  ): readonly MasterCSSLintCanonicalClassSuggestion[] {
    this.assertActive()
    return freezeToolingResult(
      this.parts.lint.canonicalClassNames([...classNames], options)
    )
  }

  canonicalClassGroups(
    classNames: readonly string[],
    options?: CanonicalClassNameOptions
  ): readonly MasterCSSLintCanonicalClassGroupSuggestion[] {
    this.assertActive()
    return freezeToolingResult(
      this.parts.lint.canonicalClassGroups([...classNames], options)
    )
  }

  rawValueCandidates(classNames: readonly string[]): readonly MasterCSSLintRawValueCandidate[] {
    this.assertActive()
    return freezeToolingResult(this.parts.lint.rawValueCandidates([...classNames]))
  }

  analyzeDocument(request: MasterCSSDocumentAnalysisRequest): MasterCSSDocumentAnalysis {
    this.assertActive()
    return freezeToolingResult(this.parts.language.analyzeDocument(request))
  }

  formatDirectives(request: MasterCSSFormatDirectivesRequest): MasterCSSFormatDirectivesResult {
    this.assertActive()
    return freezeToolingResult(this.parts.language.formatDirectives(request))
  }

  nativeDeclarationCompletion(request: MasterCSSNativeDeclarationCompletionRequest): MasterCSSNativeDeclarationCompletion | undefined {
    this.assertActive()
    const completion = this.parts.language.nativeDeclarationCompletion(request)
    return completion && freezeToolingResult(completion)
  }

  classifyClassNames(classNames: readonly string[]): MasterCSSLanguageClassifications {
    this.assertActive()
    return freezeToolingResult(this.parts.language.classifyClassNames(classNames))
  }

  inspectClassName(className: string): MasterCSSLanguageInspection {
    this.assertActive()
    return freezeToolingResult(this.parts.language.inspectClassName(className))
  }

  tokenFamilies(): MasterCSSLanguageTokenFamilies {
    this.assertActive()
    return freezeToolingResult(this.parts.language.tokenFamilies())
  }

  completionIndex(): MasterCSSLanguageCompletionIndex {
    this.assertActive()
    return freezeToolingResult(this.parts.language.completionIndex())
  }

  colorPresentation(colorToken: string): MasterCSSLanguageColorPresentation {
    this.assertActive()
    return freezeToolingResult(this.parts.language.colorPresentation(colorToken))
  }

  colorTokens(candidates: readonly MasterCSSLanguageColorCandidate[]): MasterCSSLanguageColorTokens {
    this.assertActive()
    return freezeToolingResult(this.parts.language.colorTokens(candidates))
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    const sessions = new Set<{ dispose(): void }>([
      this.parts.lexer,
      this.parts.source,
      this.parts.validator,
      this.parts.lint,
      this.parts.language
    ])
    for (const session of sessions) session.dispose()
  }

  [Symbol.dispose]() {
    this.dispose()
  }

  private assertActive() {
    if (this.disposed) {
      throw new TypeError('The Master CSS tooling session has been disposed.')
    }
  }

  static {
    bindToolingSession = (parts) => new MasterCSSToolingSession(parts)
  }
}

export async function createToolingSession(
  options: MasterCSSToolingSessionOptions
): Promise<MasterCSSToolingSession> {
  const binding = await createToolingBinding({ binding: options.binding })
  const created: { dispose(): void }[] = []
  try {
    const lexerBinding = await binding.createLexerSession()
    created.push(lexerBinding)
    const sourceBinding = await binding.createSourceSession()
    created.push(sourceBinding)
    const validatorBinding = await binding.createValidatorSession(options.manifest)
    created.push(validatorBinding)
    const languageBinding = await binding.createLanguageSession(options.manifest)
    created.push(languageBinding)
    const lintBinding = await binding.createLintSession(options.manifest)
    created.push(lintBinding)
    const lintValidatorBinding = await binding.createValidatorSession(options.manifest)
    created.push(lintValidatorBinding)
    const lintLanguageBinding = await binding.createLanguageSession(options.manifest)
    created.push(lintLanguageBinding)
    const session = bindToolingSession({
      lexer: bindLexerSession(binding.binding, lexerBinding),
      source: bindSourceExtractor(binding.binding, sourceBinding),
      validator: bindValidatorSession(binding.binding, validatorBinding, options.nativeClassNames),
      lint: bindLintSession(lintBinding, lintValidatorBinding, lintLanguageBinding),
      language: bindLanguageSession(binding.binding, languageBinding, options.nativeClassNames)
    })
    created.length = 0
    return session
  } catch (cause) {
    for (const session of new Set(created)) session.dispose()
    throw cause
  }
}

/** @internal */
export function bindToolingSessionInternal(parts: ToolingSessionParts) {
  return bindToolingSession(parts)
}
