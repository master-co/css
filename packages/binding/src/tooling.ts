import { MasterCSSError } from '@master/css-schema'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { serializeMasterCSSManifest } from '@master/css-schema/manifest'
import type {
  MasterCSSLexerBindingSession,
  MasterCSSLintBindingSession,
  MasterCSSLanguageBindingSession,
  MasterCSSScannerBindingSession,
  MasterCSSSourceBindingSession,
  MasterCSSToolingBindingSession,
  MasterCSSToolingBindingSync,
  MasterCSSValidatorBindingSession
} from './tooling-binding-contract'
import type { MasterCSSNativeModuleOptions } from './engine-contract'
import { NativeBindingError } from './errors'
import { loadNativeBinding } from './native-loader'

export type { MasterCSSNativeModuleOptions } from './engine-contract'

export type MasterCSSNativeToolingSession = MasterCSSToolingBindingSession
export type MasterCSSNativeLexerSession = MasterCSSLexerBindingSession
export type MasterCSSNativeSourceSession = MasterCSSSourceBindingSession
export type MasterCSSNativeValidatorSession = MasterCSSValidatorBindingSession
export type MasterCSSNativeLanguageSession = MasterCSSLanguageBindingSession
export type MasterCSSNativeLintSession = MasterCSSLintBindingSession
export type MasterCSSNativeScannerSession = MasterCSSScannerBindingSession
export type MasterCSSNativeToolingBinding = Omit<MasterCSSToolingBindingSync, 'binding'>

function parse<T>(value: string): T {
  return JSON.parse(value) as T
}

function request(value: unknown) {
  if (typeof value === 'string') return value
  const json = JSON.stringify(value)
  // `JSON.stringify` escapes a lone surrogate, which a Rust string cannot hold. Its
  // replacement has the same length, so offsets into the text stay valid.
  return json?.includes('\\ud')
    ? JSON.stringify(value, (_key, item) => typeof item === 'string' ? item.toWellFormed() : item)
    : json
}

function disposable<T extends { dispose(): void }>(session: T) {
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    session.dispose()
  }
}

function bindingError(cause: unknown): MasterCSSError {
  if (cause instanceof MasterCSSError) return cause
  const code = cause instanceof NativeBindingError ? cause.code : 'NATIVE_LOAD_FAILED'
  return new MasterCSSError({
    code,
    domain: 'binding',
    message: cause instanceof Error ? cause.message : String(cause)
  }, { cause })
}

export function loadNativeToolingBinding(
  moduleOptions: MasterCSSNativeModuleOptions = {}
): MasterCSSNativeToolingBinding | undefined {
  try {
    const loaded = loadNativeBinding(moduleOptions)
    if (!loaded) return
    const nativeBinding = loaded.binding
    const toolingBinding: MasterCSSNativeToolingBinding = {
      info: loaded.info,
      createLexerSession() {
        const session = new nativeBinding.LexerSession()
        const dispose = disposable(session)
        return {
          analyze: (input) => parse(session.analyze(request(input))),
          dispose,
          [Symbol.dispose]: dispose
        }
      },
      createSourceSession() {
        const session = new nativeBinding.SourceSession()
        const dispose = disposable(session)
        return {
          extract: (input) => parse(session.extract(request(input))),
          dispose,
          [Symbol.dispose]: dispose
        }
      },
      createValidatorSession(manifest) {
        const session = new nativeBinding.ValidatorSession(serializeMasterCSSManifest(manifest))
        const dispose = disposable(session)
        return {
          nativeDeclarationCandidates: (classNames) =>
            parse(session.nativeDeclarationCandidates([...classNames])),
          generateClassRules: (classNames, nativeSupport) =>
            parse(session.generateClasses(
              [...classNames],
              nativeSupport ? [...nativeSupport] : undefined
            )),
          dispose,
          [Symbol.dispose]: dispose
        }
      },
      createLanguageSession(manifest) {
        const session = new nativeBinding.LanguageSession(serializeMasterCSSManifest(manifest))
        const dispose = disposable(session)
        return {
          prepareDocument: (input) => parse(session.prepareDocument(request(input))),
          finishDocument: (id, support) => {
            try {
              return parse(session.finishDocument(id, [...support]))
            } finally {
              session.cancelDocument(id)
            }
          },
          cancelDocument: (id) => session.cancelDocument(id),
          analyzeDocument: (input) => parse(session.analyzeDocument(request(input))),
          formatDirectives: (input) => parse(session.formatDirectives(request(input))),
          nativeDeclarationCompletion: (input) => parse(session.nativeDeclarationCompletion(request(input))),
          nativeDeclarationCandidates: (classNames) =>
            parse(session.nativeDeclarationCandidates([...classNames])),
          classifyClassNames: (classNames, nativeSupport) =>
            parse(session.classifyClassNames(
              [...classNames],
              nativeSupport ? [...nativeSupport] : undefined
            )),
          inspectClassName: (className, nativeSupport) =>
            parse(session.inspectClassName(
              className,
              nativeSupport ? [...nativeSupport] : undefined
            )),
          tokenFamilies: () => parse(session.tokenFamilies()),
          completionIndex: () => parse(session.completionIndex()),
          colorPresentation: (colorToken) => parse(session.colorPresentation(colorToken)),
          colorTokens: (candidates) => parse(session.colorTokens(request(candidates))),
          dispose,
          [Symbol.dispose]: dispose
        }
      },
      createLintSession(manifest) {
        const session = new nativeBinding.LintSession(serializeMasterCSSManifest(manifest))
        const dispose = disposable(session)
        return {
          suggestClasses: (declarations) => {
            if (typeof session.suggestClasses !== 'function') throw new Error('The native binding does not support suggestClasses. Rebuild or update the Master CSS binding to match the tooling package.')
            return parse(session.suggestClasses(declarations))
          },
          inspectDesignSystem: (input) => parse(session.inspectDesignSystem(request(input))),
          nativeDeclarationCandidates: (classNames) =>
            parse(session.nativeDeclarationCandidates([...classNames])),
          resolveValidation: (batch, ruleErrors) =>
            parse(session.resolveValidation(request(batch), request(ruleErrors))),
          canonicalClassNames: (classNames, nativeSupport, options) =>
            parse(session.canonicalClassNames(
              [...classNames],
              nativeSupport ? [...nativeSupport] : undefined,
              options === undefined ? undefined : request(options)
            )),
          canonicalClassGroups: (classNames, nativeSupport, options) =>
            parse(session.canonicalClassGroups(
              [...classNames],
              nativeSupport ? [...nativeSupport] : undefined,
              options === undefined ? undefined : request(options)
            )),
          rawValueCandidates: (classNames, nativeSupport, invalidGeneratedClasses) =>
            parse(session.rawValueCandidates(
              [...classNames],
              nativeSupport ? [...nativeSupport] : undefined,
              [...invalidGeneratedClasses]
            )),
          analyze: (classNames, nativeSupport, invalidGeneratedClasses) =>
            parse(session.analyze(
              [...classNames],
              nativeSupport ? [...nativeSupport] : undefined,
              [...invalidGeneratedClasses]
            )),
          analyzeClassList: (classList, classNames, nativeSupport, invalidGeneratedClasses) =>
            parse(session.analyzeClassList(
              classList,
              [...classNames],
              nativeSupport ? [...nativeSupport] : undefined,
              [...invalidGeneratedClasses]
            )),
          analyzeClassListPolicy: (input) =>
            parse(session.analyzeClassListPolicy(request(input))),
          dispose,
          [Symbol.dispose]: dispose
        }
      },
      createScannerSession(manifest) {
        const session = new nativeBinding.ScannerSession(serializeMasterCSSManifest(manifest))
        const dispose = disposable(session)
        return {
          scan: (source, content) => parse(session.scan(source, content)),
          extractCandidates: (source, content, options = {}) => session.extractCandidates(source, content, request(options)),
          collectCandidates: (candidates) => session.collectCandidates([...candidates]),
          filterCandidates: (candidates, blocklist) => session.filterCandidates([...candidates], request(blocklist)),
          scanCandidates: (source, content, candidates, blocklist, options = {}) => parse(session.scanCandidates(source, content, [...candidates], request(blocklist), request(options))),
          removeSource: (source, options = {}) => parse(session.removeSource(source, request(options))),
          reconcileSources: (owner, inputs) => parse(session.reconcileSources(owner, request(inputs))),
          removeOwner: (owner) => parse(session.removeOwner(owner)),
          ensureClassRules: (classNames) => parse(session.ensureClasses([...classNames])),
          registerNativeClassNames: (owner, classNames) => session.registerNativeClasses(owner, [...classNames]),
          reset: () => session.reset(),
          snapshot: () => parse(session.state()),
          dispose,
          [Symbol.dispose]: dispose
        }
      },
      extractClassCandidates: (content) => nativeBinding.extractClassCandidates(content),
      extractOxcClasses: (source, content) => nativeBinding.extractOxcClasses(source, content),
      extractHTMLClasses: (source, content) => nativeBinding.extractHtmlClasses(source, content),
      extractAstroClasses: (source, content) => nativeBinding.extractAstroClasses(source, content),
      createInspectionReport: (input) =>
        parse(nativeBinding.createInspectionReportJson(request(input)))
    }
    return Object.freeze(toolingBinding)
  } catch (cause) {
    throw bindingError(cause)
  }
}

export {
  MASTER_CSS_LANGUAGE_BATCH_VERSION,
  MASTER_CSS_LEXER_BATCH_VERSION,
  MASTER_CSS_LINT_BATCH_VERSION,
  MASTER_CSS_SOURCE_BATCH_VERSION,
  MASTER_CSS_VALIDATOR_BATCH_VERSION,
  type MasterCSSEngineSnapshot,
  type MasterCSSEngineTransition,
  type MasterCSSLexerBatch,
  type MasterCSSLexerBatchRequest,
  type MasterCSSLexerClassListInput,
  type MasterCSSLexerClassListItem,
  type MasterCSSLexerCSSAnalysis,
  type MasterCSSLexerCSSDirective,
  type MasterCSSLexerCSSImport,
  type MasterCSSLintBatch,
  type MasterCSSLintCanonicalClassGroupSuggestion,
  type MasterCSSLintCanonicalClassGroupSuggestions,
  type MasterCSSLintCanonicalClassNameOptions,
  type MasterCSSLintCanonicalClassSuggestion,
  type MasterCSSLintCanonicalClassSuggestions,
  type MasterCSSLintClassConflict,
  type MasterCSSLintClassList,
  type MasterCSSLintDiagnostic,
  type MasterCSSLintEdit,
  type MasterCSSLintPartialClassConflict,
  type MasterCSSLintRawValueCandidate,
  type MasterCSSLintRawValueCandidates,
  type MasterCSSLanguageClassifications,
  type MasterCSSLanguageClass,
  type MasterCSSLanguageClassKind,
  type MasterCSSLanguageClassVariable,
  type MasterCSSLanguageColorCandidateInput,
  type MasterCSSLanguageColorExpression,
  type MasterCSSLanguageColorFormat,
  type MasterCSSLanguageColorPresentation,
  type MasterCSSLanguageColorToken,
  type MasterCSSLanguageColorTokens,
  type MasterCSSLanguageCompletionEntry,
  type MasterCSSLanguageCompletionIndex,
  type MasterCSSLanguageCompletionKind,
  type MasterCSSLanguageInspection,
  type MasterCSSLanguageVariable,
  type MasterCSSNativeDeclarationCandidate,
  type MasterCSSRegex,
  type MasterCSSSourceBatch,
  type MasterCSSSourceBatchRequest,
  type MasterCSSSourceExtractionInput,
  type MasterCSSSourceExtraction,
  type MasterCSSSourceExtractorKind,
  type MasterCSSSourceRange,
  type MasterCSSValidatorBatch,
  type MasterCSSValidatorClass
} from './protocol'
export type {
  MasterCSSDesignTokenMetadata,
  MasterCSSDesignSystemStylesheet,
  MasterCSSDesignSystemRequest,
  MasterCSSStylesheetAncestor,
  MasterCSSStylesheetTokenReference,
  MasterCSSDesignSystemDiagnostic,
  MasterCSSDesignSystemCollision,
  MasterCSSDesignSystemComponent,
  MasterCSSDesignSystemReport
} from './protocol'
