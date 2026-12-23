import {
  createToolingInspectionReport,
  createToolingLanguageSession,
  createToolingLintSession,
  createToolingScannerSession,
  createToolingValidatorSession,
  initToolingWasm
} from './index'

export type MasterCSSWasmToolingInput =
  | RequestInfo
  | URL
  | Response
  | BufferSource
  | WebAssembly.Module

export interface MasterCSSWasmToolingLoadOptions {
  readonly module?: object
  readonly input?: MasterCSSWasmToolingInput
}

interface MasterCSSToolingWasmScannerProviderSession {
  scan(source: string, content: string): unknown
  extractCandidates(source: string, content: string, options: unknown): string[]
  collectCandidates(candidates: string[]): string[]
  filterCandidates(candidates: string[], blocklist: unknown): string[]
  scanCandidates(source: string, content: string, candidates: string[], blocklist: unknown, options: unknown): unknown
  removeSource(source: string, options: unknown): unknown
  reconcileSources(owner: string, inputs: unknown): unknown
  removeOwner(owner: string): unknown
  ensureClasses(classNames: string[]): unknown
  registerNativeClasses(owner: string, classNames: string[]): boolean
  reset(): void
  state(): unknown
  dispose(): void
}

interface MasterCSSToolingWasmValidatorProviderSession {
  nativeDeclarationCandidates(classNames: string[]): unknown
  generateClasses(classNames: string[], nativeSupport?: boolean[]): unknown
  dispose(): void
}

interface MasterCSSToolingWasmLanguageProviderSession {
  prepareDocument(request: unknown): unknown
  finishDocument(id: number, nativeSupport: boolean[]): unknown
  cancelDocument(id: number): void
  analyzeDocument(request: unknown): unknown
  formatDirectives(request: unknown): unknown
  nativeDeclarationCompletion(request: unknown): unknown
  nativeDeclarationCandidates(classNames: string[]): unknown
  classifyClassNames(classNames: string[], nativeSupport?: boolean[]): unknown
  inspectClassName(className: string, nativeSupport?: boolean[], mode?: string): unknown
  tokenFamilies(): unknown
  completionIndex(): unknown
  colorPresentation(colorToken: string): unknown
  colorTokens(candidates: unknown[]): unknown
  dispose(): void
}

interface MasterCSSToolingWasmLintProviderSession {
  inspectDesignSystem(request: unknown): unknown
  suggestClasses(declarations: string): unknown
  nativeDeclarationCandidates(classNames: string[]): unknown
  resolveValidation(batch: unknown, ruleErrors: string[][][]): unknown
  canonicalClassNames(classNames: string[], nativeSupport: boolean[] | undefined, options: unknown): unknown
  canonicalClassGroups(classNames: string[], nativeSupport: boolean[] | undefined, options: unknown): unknown
  rawValueCandidates(
    classNames: string[],
    nativeSupport: boolean[] | undefined,
    invalidGeneratedClasses: string[]
  ): unknown
  analyze(
    classNames: string[],
    nativeSupport: boolean[] | undefined,
    invalidGeneratedClasses: string[]
  ): unknown
  analyzeClassList(
    classList: string,
    classNames: string[],
    nativeSupport: boolean[] | undefined,
    invalidGeneratedClasses: string[]
  ): unknown
  analyzeClassListPolicy(requestJSON: string): unknown
  dispose(): void
}

interface MasterCSSWasmGrammarProvider {
  cssGrammarVersion(): string
  cssSyntaxStatus(text: string): string
  cssValueStatus(property: string, value: string, atRule?: string): string
  cssRuleDeclarationsJSON(text: string): string
  validateCSSJSON(text: string): string
  parseCSSDeclarationsJSON(text: string): string
}

interface MasterCSSToolingWasmProvider {
  readonly info: unknown
  readonly cssGrammar: MasterCSSWasmGrammarProvider
  createLexerSession(): Promise<Readonly<{
    analyze(request: unknown): unknown
    dispose(): void
  }>>
  createSourceSession(): Promise<Readonly<{
    extract(request: unknown): unknown
    dispose(): void
  }>>
  createScannerSession(
    manifestJSON: string
  ): Promise<MasterCSSToolingWasmScannerProviderSession>
  createValidatorSession(
    manifestJSON: string
  ): Promise<MasterCSSToolingWasmValidatorProviderSession>
  createLanguageSession(
    manifestJSON: string
  ): Promise<MasterCSSToolingWasmLanguageProviderSession>
  createLintSession(
    manifestJSON: string
  ): Promise<MasterCSSToolingWasmLintProviderSession>
  createInspectionReport(input: unknown): Promise<unknown>
  extractClassCandidates(content: string): readonly string[]
  extractOxcClasses(source: string, content: string): readonly string[]
  extractHTMLClasses(source: string, content: string): readonly string[]
  extractAstroClasses(source: string, content: string): readonly string[]
}

/** Reports a request the module cannot read as the native binding does: it throws the bare message. */
function sendRequest<T>(send: () => T): T {
  try {
    return send()
  } catch (cause) {
    if (typeof cause !== 'string') throw cause
    throw Object.assign(new Error(cause), { code: 'InvalidArg' })
  }
}

export async function createMasterCSSToolingWasmProvider(
  options: MasterCSSWasmToolingLoadOptions = {}
): Promise<object> {
  const module = await initToolingWasm(options)
  const provider: MasterCSSToolingWasmProvider = Object.freeze({
    info: module.bindingInfo(),
    cssGrammar: Object.freeze({
      cssGrammarVersion: () => module.cssGrammarVersion(),
      cssSyntaxStatus: (text: string) => module.cssSyntaxStatus(text),
      cssValueStatus: (property: string, value: string, atRule?: string) =>
        module.cssValueStatus(property, value, atRule),
      cssRuleDeclarationsJSON: (text: string) => module.cssRuleDeclarationsJSON(text),
      validateCSSJSON: (text: string) => module.validateCSSJSON(text),
      parseCSSDeclarationsJSON: (text: string) => module.parseCSSDeclarationsJSON(text)
    }),
    async createLexerSession() {
      const session = new module.ToolingLexerSession()
      let disposed = false
      return Object.freeze({
        analyze: (request: unknown) => sendRequest(() => session.analyze(request)),
        dispose() {
          if (disposed) return
          disposed = true
          session.dispose()
          session.free()
        }
      })
    },
    async createSourceSession() {
      const session = new module.ToolingSourceSession()
      let disposed = false
      return Object.freeze({
        extract: (request: unknown) => sendRequest(() => session.extract(request)),
        dispose() {
          if (disposed) return
          disposed = true
          session.dispose()
          session.free()
        }
      })
    },
    createScannerSession: (manifestJSON) =>
      createToolingScannerSession(manifestJSON, options),
    createValidatorSession: (manifestJSON) =>
      createToolingValidatorSession(manifestJSON, options),
    createLanguageSession: (manifestJSON) =>
      createToolingLanguageSession(manifestJSON, options),
    createLintSession: (manifestJSON) =>
      createToolingLintSession(manifestJSON, options),
    createInspectionReport: (input) => createToolingInspectionReport(input, options),
    extractClassCandidates: (content) => module.extractClassCandidates(content),
    extractOxcClasses: (source, content) => module.extractOxcClasses(source, content),
    extractHTMLClasses: (source, content) => module.extractHTMLClasses(source, content),
    extractAstroClasses: (source, content) => module.extractAstroClasses(source, content)
  })
  return provider
}
