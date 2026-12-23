import { MasterCSSError } from '@master/css-schema'

interface GeneratedToolingWasmModule {
  default(input: {
    module_or_path: RequestInfo | URL | Response | BufferSource | WebAssembly.Module
  }): Promise<WebAssembly.Exports>
  bindingInfo(): unknown
  cssGrammarVersion(): string
  cssSyntaxStatus(text: string): string
  cssValueStatus(property: string, value: string, atRule?: string): string
  cssRuleDeclarationsJSON(text: string): string
  validateCSSJSON(text: string): string
  parseCSSDeclarationsJSON(text: string): string
  extractClassCandidates(content: string): string[]
  extractOxcClasses(source: string, content: string): string[]
  extractHTMLClasses(source: string, content: string): string[]
  extractAstroClasses(source: string, content: string): string[]
  createInspectionReport(input: unknown): unknown
  ToolingLanguageSession: new (manifestJSON: string) => {
    prepareDocument(request: unknown): unknown
  finishDocument(id: number, nativeSupport: boolean[]): unknown
  cancelDocument(id: number): void
  analyzeDocument(request: unknown): unknown
    formatDirectives(request: unknown): unknown
    nativeDeclarationCompletion(request: unknown): unknown
    nativeDeclarationCandidates(classNames: string[]): unknown
    classifyClassNames(classNames: string[], nativeSupport: boolean[]): unknown
    inspectClassName(className: string, nativeSupport: boolean[], mode?: string): unknown
    tokenFamilies(): unknown
  completionIndex(): unknown
    colorPresentation(colorToken: string): unknown
    colorTokens(candidates: unknown[]): unknown
    dispose(): void
    free(): void
  }
  ToolingLexerSession: new () => {
    analyze(request: unknown): unknown
    dispose(): void
    free(): void
  }
  ToolingSourceSession: new () => {
    extract(request: unknown): unknown
    dispose(): void
    free(): void
  }
  ToolingScannerSession: new (manifestJSON: string) => {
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
    free(): void
  }
  ToolingValidatorSession: new (manifestJSON: string) => {
    nativeDeclarationCandidates(classNames: string[]): unknown
    generateClasses(classNames: string[], nativeSupport?: boolean[]): unknown
    dispose(): void
    free(): void
  }
  ToolingLintSession: new (manifestJSON: string) => {
    suggestClasses(declarations: string): unknown
    inspectDesignSystem(requestJSON: string): unknown
    nativeDeclarationCandidates(classNames: string[]): unknown
    resolveValidation(batch: unknown, ruleErrors: string[][][]): unknown
    canonicalClassNames(classNames: string[], nativeSupport: boolean[] | undefined, options: unknown): unknown
    canonicalClassGroups(classNames: string[], nativeSupport: boolean[] | undefined, options: unknown): unknown
    rawValueCandidates(
      classNames: string[],
      nativeSupport: boolean[] | undefined,
      invalidGeneratedClasses: string[]
    ): unknown
    analyze(classNames: string[], nativeSupport: boolean[] | undefined, invalidGeneratedClasses: string[]): unknown
    analyzeClassList(
      classList: string,
      classNames: string[],
      nativeSupport: boolean[] | undefined,
      invalidGeneratedClasses: string[]
    ): unknown
    analyzeClassListPolicy(requestJSON: string): unknown
    dispose(): void
    free(): void
  }
}

const defaultWasmURL = new URL('../artifacts/mastercss_binding_wasm_tooling_bg.wasm', import.meta.url)

type ToolingWasmInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module

export interface InitToolingWasmOptions {
  module?: object
  input?: ToolingWasmInput
}

/** The input each module was given, and its initialization. */
const initializations = new WeakMap<object, { input: ToolingWasmInput, ready: Promise<unknown> }>()

function inputBytes(input: ToolingWasmInput) {
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
}

function inputURL(input: ToolingWasmInput) {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  if ('url' in input) return input.url
}

function sameInput(left: ToolingWasmInput, right: ToolingWasmInput) {
  if (left === right) return true
  const bytes = inputBytes(left)
  const otherBytes = inputBytes(right)
  if (bytes && otherBytes) {
    if (bytes.length !== otherBytes.length) return false
    for (let index = 0; index < bytes.length; index++) {
      if (bytes[index] !== otherBytes[index]) return false
    }
    return true
  }
  const url = inputURL(left)
  return Boolean(url) && url === inputURL(right)
}

async function initializeModule(
  module: GeneratedToolingWasmModule,
  input: ToolingWasmInput
): Promise<GeneratedToolingWasmModule> {
  const initialization = initializations.get(module)
  if (!initialization) {
    const ready = module.default({ module_or_path: input })
    // Set before it settles: a second instantiation would replace the memory that
    // sessions of the first point into.
    initializations.set(module, { input, ready })
    try {
      await ready
    } catch (cause) {
      initializations.delete(module)
      throw cause
    }
    return module
  }
  if (sameInput(initialization.input, input)) {
    await initialization.ready
    return module
  }
  // A failed attempt leaves the module free for another input.
  if (!await initialization.ready.then(() => true, () => false)) return await initializeModule(module, input)
  throw new MasterCSSError({
    code: 'WASM_INPUT_CONFLICT',
    domain: 'binding',
    message: 'A Master CSS tooling Wasm module cannot be initialized with two different inputs.'
  })
}

async function importGeneratedModule(): Promise<GeneratedToolingWasmModule> {
  return await import('../artifacts/mastercss_binding_wasm_tooling.js') as unknown as GeneratedToolingWasmModule
}

export async function initToolingWasm(options: InitToolingWasmOptions = {}) {
  try {
    const module = options.module as GeneratedToolingWasmModule | undefined
    return await initializeModule(module ?? await importGeneratedModule(), options.input ?? defaultWasmURL)
  } catch (cause) {
    if (cause instanceof MasterCSSError) throw cause
    throw new MasterCSSError({
      code: 'WASM_LOAD_FAILED',
      domain: 'binding',
      message: cause instanceof Error
        ? cause.message
        : 'Cannot load the Master CSS tooling Wasm artifact.'
    }, { cause })
  }
}

export async function createToolingScannerSession(
  manifestJSON: string,
  options: InitToolingWasmOptions = {}
) {
  const module = await initToolingWasm(options)
  const session = new module.ToolingScannerSession(manifestJSON)
  return {
    scan: (source: string, content: string) => session.scan(source, content),
    extractCandidates: (source: string, content: string, options: unknown = {}) => session.extractCandidates(source, content, options),
    collectCandidates: (candidates: string[]) => session.collectCandidates(candidates),
    filterCandidates: (candidates: string[], blocklist: unknown) => session.filterCandidates(candidates, blocklist),
    scanCandidates: (source: string, content: string, candidates: string[], blocklist: unknown, options: unknown = {}) => session.scanCandidates(source, content, candidates, blocklist, options),
    removeSource: (source: string, options: unknown = {}) => session.removeSource(source, options),
    reconcileSources: (owner: string, inputs: unknown) => session.reconcileSources(owner, inputs),
    removeOwner: (owner: string) => session.removeOwner(owner),
    ensureClasses: (classNames: string[]) => session.ensureClasses(classNames),
    registerNativeClasses: (owner: string, classNames: string[]) => session.registerNativeClasses(owner, classNames),
    reset: () => session.reset(),
    state: () => session.state(),
    dispose() {
      session.dispose()
      session.free()
    }
  }
}

export async function createToolingValidatorSession(
  manifestJSON: string,
  options: InitToolingWasmOptions = {}
) {
  const module = await initToolingWasm(options)
  const session = new module.ToolingValidatorSession(manifestJSON)
  return {
    nativeDeclarationCandidates: (classNames: string[]) => session.nativeDeclarationCandidates(classNames),
    generateClasses: (classNames: string[], nativeSupport?: boolean[]) => session.generateClasses(classNames, nativeSupport),
    dispose() {
      session.dispose()
      session.free()
    }
  }
}

export async function createToolingInspectionReport(
  input: unknown,
  options: InitToolingWasmOptions = {}
) {
  const module = await initToolingWasm(options)
  return module.createInspectionReport(input)
}

export async function createToolingLanguageSession(
  manifestJSON: string,
  options: InitToolingWasmOptions = {}
) {
  const module = await initToolingWasm(options)
  const session = new module.ToolingLanguageSession(manifestJSON)
  return {
    prepareDocument: (request: unknown) => session.prepareDocument(request),
    finishDocument: (id: number, support: boolean[]) => session.finishDocument(id, support),
    cancelDocument: (id: number) => session.cancelDocument(id),
    analyzeDocument: (request: unknown) => session.analyzeDocument(request),
    formatDirectives: (request: unknown) => session.formatDirectives(request),
    nativeDeclarationCompletion: (request: unknown) => session.nativeDeclarationCompletion(request),
    nativeDeclarationCandidates: (classNames: string[]) => session.nativeDeclarationCandidates(classNames),
    classifyClassNames: (classNames: string[], nativeSupport?: boolean[]) =>
      session.classifyClassNames(classNames, nativeSupport || []),
    inspectClassName: (className: string, nativeSupport?: boolean[], mode?: string) =>
      session.inspectClassName(className, nativeSupport || [], mode),
    tokenFamilies: () => session.tokenFamilies(),
        completionIndex: () => session.completionIndex(),
    colorPresentation: (colorToken: string) => session.colorPresentation(colorToken),
    colorTokens: (candidates: unknown[]) => session.colorTokens(candidates),
    dispose() {
      session.dispose()
      session.free()
    }
  }
}

export async function createToolingLintSession(
  manifestJSON: string,
  options: InitToolingWasmOptions = {}
) {
  const module = await initToolingWasm(options)
  const session = new module.ToolingLintSession(manifestJSON)
  return {
    inspectDesignSystem: (request: unknown) => session.inspectDesignSystem(JSON.stringify(request)),
    suggestClasses: (declarations: string) => {
      if (typeof session.suggestClasses !== 'function') throw new Error('The Wasm binding does not support suggestClasses. Rebuild or update the Master CSS binding to match the tooling package.')
      return session.suggestClasses(declarations)
    },
    nativeDeclarationCandidates: (classNames: string[]) => session.nativeDeclarationCandidates(classNames),
    resolveValidation: (batch: unknown, ruleErrors: string[][][]) => session.resolveValidation(batch, ruleErrors),
    canonicalClassNames: (
      classNames: string[],
      nativeSupport: boolean[] | undefined,
      options?: unknown
    ) => session.canonicalClassNames(classNames, nativeSupport, options),
    canonicalClassGroups: (
      classNames: string[],
      nativeSupport: boolean[] | undefined,
      options?: unknown
    ) => session.canonicalClassGroups(classNames, nativeSupport, options),
    rawValueCandidates: (
      classNames: string[],
      nativeSupport: boolean[] | undefined,
      invalidGeneratedClasses: string[]
    ) => session.rawValueCandidates(classNames, nativeSupport, invalidGeneratedClasses),
    analyze: (classNames: string[], nativeSupport: boolean[] | undefined, invalidGeneratedClasses: string[]) =>
      session.analyze(classNames, nativeSupport, invalidGeneratedClasses),
    analyzeClassList: (
      classList: string,
      classNames: string[],
      nativeSupport: boolean[] | undefined,
      invalidGeneratedClasses: string[]
    ) => session.analyzeClassList(classList, classNames, nativeSupport, invalidGeneratedClasses),
    analyzeClassListPolicy: (requestJSON: string) => session.analyzeClassListPolicy(requestJSON),
    dispose() {
      session.dispose()
      session.free()
    }
  }
}
