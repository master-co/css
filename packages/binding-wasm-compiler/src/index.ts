import { MasterCSSError } from '@master/css-schema'

interface GeneratedCompilerWasmModule {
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
  compareProjectSnapshots(request: unknown): unknown
  inspectCSS(source: string): unknown
  hasLocalStyleDirectives(source: string, from: string): boolean
  compileNativeCSS(source: string, options?: unknown): unknown
  compileCSSDirectives(source: string, options?: unknown): unknown
  analyzeCSSDependencies(source: string): unknown
  analyzeStandaloneDirectives(source: string): unknown
  mergeCSSExtractionPolicies(policies: unknown): unknown
  filterCSSExtractionCandidates(candidates: string[], blocklist: unknown): string[]
  compileManifestInput(input: unknown, options?: unknown): unknown
  lowerCSSDirectives(request: unknown, options?: unknown): unknown
  normalizeManifestForJSON(manifest: unknown): unknown
  normalizeDefaultManifestForJSON(manifest: unknown): unknown
  compileDefaultPresetManifest(request: unknown): unknown
  resolveCSSImportGraph(request: unknown): unknown
  resolveCSSStylesheetGraph(request: unknown): unknown
  prepareCSSStylesheetBundle(request: unknown): unknown
  renderCSSStylesheetBundle(request: unknown): unknown
  compileCSSStylesheetGraph(requestJSON: string): string
  registerManifestJSON(manifestJSON: string): string
  manifestJSON(key: string): string | undefined
  CompilerRenderSession: new (manifestJSON: string, emittedGlobalsJSON?: string) => {
    nativeDeclarationCandidates(classNames: string[]): unknown
    ensureClasses(classNames: string[]): void
    ensureStylesheetResources(nativeCSS: string): void
    emittedGlobals(): unknown
    snapshot(): unknown
    dispose(): void
    free(): void
  }
}

const defaultWasmURL = new URL('../artifacts/mastercss_binding_wasm_compiler_bg.wasm', import.meta.url)

type CompilerWasmInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module

export interface InitCompilerWasmOptions {
  module?: object
  input?: CompilerWasmInput
}

async function importGeneratedModule(): Promise<GeneratedCompilerWasmModule> {
  return await import('../artifacts/mastercss_binding_wasm_compiler.js') as unknown as GeneratedCompilerWasmModule
}

/** The input each module was given, and its initialization. */
const initializations = new WeakMap<object, { input: CompilerWasmInput, ready: Promise<unknown> }>()

function inputBytes(input: CompilerWasmInput) {
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
}

function inputURL(input: CompilerWasmInput) {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  if ('url' in input) return input.url
}

function sameInput(left: CompilerWasmInput, right: CompilerWasmInput) {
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
  module: GeneratedCompilerWasmModule,
  input: CompilerWasmInput
): Promise<GeneratedCompilerWasmModule> {
  const initialization = initializations.get(module)
  if (!initialization) {
    const ready = module.default({ module_or_path: input }).then(() => compilerBindingInfo(module))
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
    message: 'A Master CSS compiler Wasm module cannot be initialized with two different inputs.'
  })
}

export async function initCompilerWasm(options: InitCompilerWasmOptions = {}) {
  try {
    const module = options.module as GeneratedCompilerWasmModule | undefined
    return await initializeModule(module ?? await importGeneratedModule(), options.input ?? defaultWasmURL)
  } catch (cause) {
    if (cause instanceof MasterCSSError) throw cause
    throw new MasterCSSError({
      code: 'WASM_LOAD_FAILED',
      domain: 'binding',
      message: cause instanceof Error
        ? cause.message
        : 'Cannot load the Master CSS compiler Wasm artifact.'
    }, { cause })
  }
}

function compilerBindingInfo(module: GeneratedCompilerWasmModule) {
  return module.bindingInfo()
}

export interface CompilerWasmSession {
  readonly info: unknown
  compareProjectSnapshots<T = unknown>(request: unknown): T
  inspectCSS<T = unknown>(source: string): T
  hasLocalStyleDirectives(source: string, from: string): boolean
  compileNativeCSS<T = unknown>(source: string, options?: unknown): T
  compileCSSDirectives<T = unknown>(source: string, options?: unknown): T
  analyzeCSSDependencies<T = unknown>(source: string): T
  analyzeStandaloneDirectives<T = unknown>(source: string): T
  mergeCSSExtractionPolicies<T = unknown>(policies: unknown): T
  filterCSSExtractionCandidates(candidates: string[], blocklist: unknown): string[]
  compileManifestInput<T = unknown>(input: unknown, options?: unknown): T
  lowerCSSDirectives<T = unknown>(request: unknown, options?: unknown): T
  normalizeManifestForJSON<T = unknown>(manifest: unknown): T
  normalizeDefaultManifestForJSON<T = unknown>(manifest: unknown): T
  compileDefaultPresetManifest<T = unknown>(request: unknown): T
  resolveCSSImportGraph<T = unknown>(request: unknown): T
  resolveCSSStylesheetGraph<T = unknown>(request: unknown): T
  prepareCSSStylesheetBundle<T = unknown>(request: unknown): T
  renderCSSStylesheetBundle<T = unknown>(request: unknown): T
  compileCSSStylesheetGraph<T = unknown>(request: unknown): T
  /** The manifests this Wasm instance stores; one object per instance. */
  readonly manifestStore: CompilerWasmManifestStore
}

export interface CompilerWasmManifestHandle {
  readonly key: string
  json(): string | undefined
}

/** Wasm handles name entries without holding them, so the store may drop one. */
export interface CompilerWasmManifestStore {
  register(manifestJSON: string): CompilerWasmManifestHandle
  handle(key: string): CompilerWasmManifestHandle
  readonly retains: false
}

const manifestStores = new WeakMap<object, CompilerWasmManifestStore>()

function wasmManifestStore(module: GeneratedCompilerWasmModule) {
  let store = manifestStores.get(module)
  if (!store) {
    const handle = (key: string) => Object.freeze({ key, json: () => module.manifestJSON(key) ?? undefined })
    store = Object.freeze({
      register: (manifestJSON: string) => handle(module.registerManifestJSON(manifestJSON)),
      handle,
      retains: false as const
    })
    manifestStores.set(module, store)
  }
  return store
}

export async function createCompilerWasmSession(
  options: InitCompilerWasmOptions = {}
): Promise<CompilerWasmSession> {
  const module = await initCompilerWasm(options)
  return {
    info: compilerBindingInfo(module),
    compareProjectSnapshots: <T>(request: unknown) => module.compareProjectSnapshots(request) as T,
    inspectCSS: <T>(source: string) => module.inspectCSS(source) as T,
    hasLocalStyleDirectives: (source: string, from: string) => module.hasLocalStyleDirectives(source, from),
    compileNativeCSS: <T>(source: string, compileOptions?: unknown) => module.compileNativeCSS(source, compileOptions) as T,
    compileCSSDirectives: <T>(source: string, compileOptions?: unknown) => module.compileCSSDirectives(source, compileOptions) as T,
    analyzeCSSDependencies: <T>(source: string) => module.analyzeCSSDependencies(source) as T,
    analyzeStandaloneDirectives: <T>(source: string) => module.analyzeStandaloneDirectives(source) as T,
    mergeCSSExtractionPolicies: <T>(policies: unknown) => module.mergeCSSExtractionPolicies(policies) as T,
    filterCSSExtractionCandidates: (candidates: string[], blocklist: unknown) =>
      module.filterCSSExtractionCandidates(candidates, blocklist),
    compileManifestInput: <T>(input: unknown, compileOptions?: unknown) => module.compileManifestInput(input, compileOptions) as T,
    lowerCSSDirectives: <T>(request: unknown, compileOptions?: unknown) => module.lowerCSSDirectives(request, compileOptions) as T,
    normalizeManifestForJSON: <T>(manifest: unknown) => module.normalizeManifestForJSON(manifest) as T,
    normalizeDefaultManifestForJSON: <T>(manifest: unknown) => module.normalizeDefaultManifestForJSON(manifest) as T,
    compileDefaultPresetManifest: <T>(request: unknown) => module.compileDefaultPresetManifest(request) as T,
    resolveCSSImportGraph: <T>(request: unknown) => module.resolveCSSImportGraph(request) as T,
    resolveCSSStylesheetGraph: <T>(request: unknown) => module.resolveCSSStylesheetGraph(request) as T,
    prepareCSSStylesheetBundle: <T>(request: unknown) => module.prepareCSSStylesheetBundle(request) as T,
    renderCSSStylesheetBundle: <T>(request: unknown) => module.renderCSSStylesheetBundle(request) as T,
    compileCSSStylesheetGraph: <T>(request: unknown) => JSON.parse(module.compileCSSStylesheetGraph(JSON.stringify(request))) as T,
    manifestStore: wasmManifestStore(module)
  }
}

export async function createCompilerRenderSession(
  manifestJSON: string,
  emittedGlobalsJSON?: string,
  options: InitCompilerWasmOptions = {}
) {
  const module = await initCompilerWasm(options)
  const session = new module.CompilerRenderSession(manifestJSON, emittedGlobalsJSON)
  let disposed = false
  return {
    nativeDeclarationCandidates: (classNames: string[]) => session.nativeDeclarationCandidates(classNames),
    ensureClasses: (classNames: string[]) => session.ensureClasses(classNames),
    ensureStylesheetResources: (nativeCSS: string) => session.ensureStylesheetResources(nativeCSS),
    emittedGlobals: () => session.emittedGlobals(),
    snapshot: () => session.snapshot(),
    dispose() {
      if (disposed) return
      disposed = true
      session.dispose()
      session.free()
    }
  }
}
