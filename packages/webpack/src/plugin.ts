import {
  MasterCSSScanner,
  type MasterCSSScannerConfiguration
} from '@master/css-tooling/scanner/node'
import type { MasterCSSEmittedGlobals } from '@master/css-schema/emitted-globals'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { toManifestJSON, toProductionManifestJSON } from '@master/css-internal/manifest-module'
import {
  toBrowserManifestFacadeModule,
  toInlineManifestModule
} from '@master/css-internal/manifest-facade'
import {
  toBrowserProgramFacadeModule,
  toInlineProgramModule
} from '@master/css-internal/program-module'
import { toClassHeadsModule } from '@master/css-internal/class-heads'
import { compileRuntimeProgram } from '@master/css/node'
import {
  toHashedManifestAssetFileName,
  toHashedProgramAssetFileName,
  toVirtualCSSModulePath,
  toVirtualClassHeadsModulePath,
  toVirtualDefaultManifestModulePath,
  toVirtualDefaultProgramModulePath,
  toVirtualEmittedGlobalsModulePath
} from '@master/css-internal/node'
import { loadMasterCSSVirtualManifest } from '@master/css-internal/manifest-loader'
import {
  discoverManifestEntries,
  loadProjectManifest
} from '@master/css-compiler/project'
import { defaultBuildManifest } from '@master/css-internal/project'
import {
  createStylesheetCollection,
  type MasterCSSStylesheetComposition,
  type MasterCSSStylesheetCollection,
  type MasterCSSStylesheetDeliveryOptions
} from '@master/css-compiler/stylesheet'
import {
  collectStylesheetDependenciesSync,
  resolveStylesheetSync
} from '@master/css-compiler/node'
import { toEmittedGlobalsModule } from '@master/css-internal/emitted-globals-module'
import {
  cleanStylesheetModuleRequest,
  isStylesheetModuleRequest
} from '@master/css-internal/style-module'
import type { Compiler } from 'webpack'
import type VirtualModulesPlugin from 'webpack-virtual-modules'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { normalizePath } from './utils/path'
import ScannerLifecyclePlugin from './plugins/scanner-lifecycle'
import VirtualModuleRegistryPlugin, { usesRspackCSSExtraction } from './plugins/virtual-modules'
import ManifestVirtualModulePlugin from './plugins/manifest-virtual-module'
import ManifestJSONAssetsPlugin from './plugins/manifest-json-assets'
import ProgramAssetsPlugin from './plugins/program-assets'
import VirtualCSSImportPlugin from './plugins/virtual-css-import'
import ManifestLoaderPlugin from './plugins/manifest-loader'
import UsageGraphPlugin from './plugins/usage-graph'
import StyleEntryPlugin from './plugins/style-entry'
import RuntimeEntryPlugin from './plugins/runtime-entry'
import RuntimeHTMLAssetsPlugin from './plugins/runtime-html-assets'
import GeneratedCSSAssetsPlugin from './plugins/generated-css-assets'
import RuntimeMetadataPlugin, { finalEmittedGlobalsModule } from './plugins/runtime-metadata'
import { getBuildStylesheetDelivery } from './utils/build-stylesheet-delivery'
import { stylesheetSlot } from './utils/stylesheet-slot'
import {
  resolveMasterCSSWebpackPluginOptions,
  shouldInjectRuntime,
  shouldPreloadRuntime,
  type MasterCSSWebpackPluginOptions,
  type ResolvedMasterCSSWebpackPluginOptions
} from './options'

const NAME = 'MasterCSSWebpackPlugin'
const RUNTIME_ENTRY_NAME = 'master-css-runtime'
const manifestHost = {
  discoverManifestEntries,
  loadProjectManifest,
  collectStylesheetDependencies(entry: string, options: { root?: string }) {
    return collectStylesheetDependenciesSync(entry, undefined, {
      projectDir: options.root
    })
  }
}

export interface WebpackSubPlugin {
  apply(compiler: Compiler): void
}

export interface MasterCSSWebpackContext {
  name: string
  cwd: string
  compilerContext: string
  virtualCSSImportModuleId: string
  virtualManifestModuleId: string
  virtualProgramModuleId: string
  virtualClassHeadsModuleId: string
  virtualEmittedGlobalsModuleId: string
  runtimeEntryName: string
  slotCSSRule: string
  mode: ResolvedMasterCSSWebpackPluginOptions['mode']
  backfill: boolean
  virtualModule?: Pick<VirtualModulesPlugin, 'writeModule'>
  shouldInjectRuntime(): boolean
  shouldPreloadRuntime(): boolean
  on(...args: Parameters<MasterCSSScanner['on']>): unknown
  init(customOptions?: MasterCSSScannerConfiguration): Promise<unknown>
  reset(customOptions?: MasterCSSScannerConfiguration): Promise<unknown>
  dispose(): Promise<void>
  getOptions(): MasterCSSScannerConfiguration
  getPluginInitialized(): boolean
  setPluginInitialized(pluginInitialized: boolean): void
  getDefaultManifestDependencyPaths(): string[]
  getResetDependencyPaths(): string[]
  recordCompilationError(error: unknown): void
  takeCompilationErrors(): Error[]
  reconcileModuleContents(entries: [string, string][], rebuiltPaths: ReadonlySet<string>): Promise<[string, string][] | undefined>
  writeVirtualModule(modulePath: string, moduleContent: string): void
  setManifestJSONAsset(assetFileName: string, json: string): void
  getManifestJSONAssets(): [string, string][]
  /** A compiled program that a production program module fetches, by its asset name. */
  getProgramAsset(assetFileName: string): Uint8Array | undefined
  createDefaultManifestModule(): Promise<string>
  createDefaultProgramModule(): Promise<string>
  createClassHeadsModule(): Promise<string>
  /** Inlines the program in development; otherwise records its asset and returns a fetching facade. */
  createProgramModule(manifest: MasterCSSManifest): Promise<string>
  createEmittedGlobalsModule(): Promise<string>
  createGeneratedCSSModule(): Promise<string>
  createGeneratedCSSResult(): Promise<MasterCSSStylesheetComposition>
  createStylesheetCSSResults(delivery?: MasterCSSStylesheetDeliveryOptions): Promise<{ slot: string, result: MasterCSSStylesheetComposition }[]>
  processModuleContents(
    entries: [string, string][],
    isGeneratedCSSModulePath: (modulePath: string) => boolean
  ): Promise<void>
  writeGeneratedCSSModule(): Promise<void>
  /** Rewrites the default manifest and, once a build imports it, the default program. */
  writeDefaultManifestModules(): Promise<void>
  writeEmittedGlobalsModule(): Promise<void>
  replayModuleContents(): Promise<void>
  queueResetReplay(): Promise<unknown>
  waitForResetReplay(): Promise<unknown>
  isGeneratedCSSModulePath(modulePath: string): boolean
}

export class MasterCSSWebpackPlugin {

  readonly scanner: MasterCSSScanner
  readonly pluginOptions: ResolvedMasterCSSWebpackPluginOptions
  pluginInitialized = false
  moduleContentByPath: Record<string, unknown> = {}
  manifestJSONAssets = new Map<string, string>()
  programAssets = new Map<string, Uint8Array>()
  /** Only builds that import `virtual:master-css-program` compile the default program. */
  private defaultManifestRequested = false
  private defaultProgramRequested = false
  private classHeadsRequested = false
  defaultManifestDependencies: string[] = []
  emittedGlobals: MasterCSSEmittedGlobals = {}
  resetReplayChain: Promise<unknown> = Promise.resolve()
  private resetReplayFailure: { error: unknown } | undefined
  private compilationErrors: Error[] = []
  stylesheets: MasterCSSStylesheetCollection = createStylesheetCollection()
  stylesheetDependencyFallbacks = new Map<string, string[]>()
  development = false
  private processingModuleContents = 0

  private get usesStylesheetDelivery() {
    return !this.development
  }

  constructor(
    customOptions: MasterCSSWebpackPluginOptions = {},
    public cwd = process.cwd()
  ) {
    this.pluginOptions = resolveMasterCSSWebpackPluginOptions(customOptions)
    this.scanner = new MasterCSSScanner({
      manifest: defaultBuildManifest,
      ...this.pluginOptions.scanner
    }, cwd)
  }

  get customOptions() {
    return this.scanner.customOptions
  }

  set customOptions(customOptions: MasterCSSScannerConfiguration) {
    this.pluginOptions.scanner = customOptions
    this.scanner.customOptions = {
      manifest: this.scanner.manifest,
      ...customOptions
    }
  }

  get options(): MasterCSSScanner['options'] {
    return this.scanner.options
  }

  get css(): MasterCSSScanner['css'] {
    return this.scanner.css
  }

  get manifest(): MasterCSSManifest {
    return this.scanner.manifest
  }

  get slotCSSRule() {
    return this.scanner.slotCSSRule
  }

  get latentClasses(): MasterCSSScanner['latentClasses'] {
    return this.scanner.latentClasses
  }

  get validClasses(): MasterCSSScanner['validClasses'] {
    return this.scanner.validClasses
  }

  get invalidClasses(): MasterCSSScanner['invalidClasses'] {
    return this.scanner.invalidClasses
  }

  get nativeClassNames(): MasterCSSScanner['nativeClassNames'] {
    return this.scanner.nativeClassNames
  }

  get usedNativeClasses(): MasterCSSScanner['usedNativeClasses'] {
    return this.scanner.usedNativeClasses
  }

  on(...args: Parameters<MasterCSSScanner['on']>) {
    this.scanner.on(...args)
    return this
  }

  emit(...args: Parameters<MasterCSSScanner['emit']>) {
    return this.scanner.emit(...args)
  }

  async init(customOptions: MasterCSSScannerConfiguration = this.customOptions) {
    await this.scanner.init({
      manifest: this.scanner.manifest,
      ...customOptions
    })
    return this
  }

  async reset(customOptions: MasterCSSScannerConfiguration = this.customOptions) {
    await this.scanner.reset({
      manifest: this.scanner.manifest,
      ...customOptions
    })
    return this
  }

  scanModule(source: string, content: string) {
    return this.scanner.scanModule(source, content)
  }

  private async loadDefaultManifest() {
    const dependencies = new Set<string>()
    const result = await loadMasterCSSVirtualManifest({
      host: manifestHost,
      root: this.cwd,
      onDependency: (dependency) => {
        dependencies.add(dependency)
        this.defaultManifestDependencies = [...dependencies]
      }
    })
    this.scanner.customOptions = {
      ...this.scanner.customOptions,
      manifest: result.manifest
    }
    this.defaultManifestDependencies = [...result.dependencies]
    return result.manifest
  }

  private toManifestModule(manifest: MasterCSSManifest) {
    if (this.development) return toInlineManifestModule(toManifestJSON(manifest))

    const json = toProductionManifestJSON(manifest)
    const assetFileName = toHashedManifestAssetFileName(json)
    this.manifestJSONAssets.set(assetFileName, json)
    return toBrowserManifestFacadeModule(`__webpack_public_path__ + ${JSON.stringify(assetFileName)}`)
  }

  private async createDefaultManifestModule() {
    this.defaultManifestRequested = true
    return this.toManifestModule(await this.loadDefaultManifest())
  }

  private async createProgramModule(manifest: MasterCSSManifest) {
    if (this.development) return toInlineProgramModule(await compileRuntimeProgram(manifest))

    // Emitted programs must not carry build-host source paths.
    const program = await compileRuntimeProgram(JSON.parse(toProductionManifestJSON(manifest)) as MasterCSSManifest)
    const assetFileName = toHashedProgramAssetFileName(program)
    this.programAssets.set(assetFileName, program)
    return toBrowserProgramFacadeModule(`__webpack_public_path__ + ${JSON.stringify(assetFileName)}`)
  }

  private async createDefaultProgramModule() {
    this.defaultProgramRequested = true
    return this.createProgramModule(await this.loadDefaultManifest())
  }

  private async createClassHeadsModule() {
    this.classHeadsRequested = true
    return toClassHeadsModule(await this.loadDefaultManifest())
  }

  private getDefaultManifestDependencyPaths() {
    return this.defaultManifestDependencies
  }

  private getResetDependencyPaths() {
    return [...new Set([
      ...this.defaultManifestDependencies,
      ...this.stylesheets.snapshot().dependencies,
      ...Array.from(this.stylesheetDependencyFallbacks.values()).flat(),
      ...this.scanner.sourcePolicyDependencies,
      ...this.scanner.resetDependencies
    ])]
  }

  private getScannerClasses() {
    return [...new Set([
      ...(this.scanner.latentClasses || []),
      ...(this.scanner.validClasses || []),
      ...(this.scanner.usedNativeClasses || []),
      ...(this.options.safelist || [])
    ])]
  }

  private async createExtractedCSSResult(options: { includeNativeCSS?: boolean, includeMasterBaseCSS?: boolean, sourceIds?: readonly string[], delivery?: MasterCSSStylesheetDeliveryOptions } = {}) {
    const result = await this.stylesheets.compose({
      scanner: this.scanner,
      baseManifest: this.scanner.css.manifest,
      classes: this.getScannerClasses(),
      projectDir: this.cwd,
      pruneNativeCSS: this.pluginOptions.pruneNativeCSS,
      includeNativeCSS: options.includeNativeCSS,
      includeMasterBaseCSS: options.includeMasterBaseCSS,
      includeGeneratedCSS: this.pluginOptions.mode !== 'runtime' && this.pluginOptions.mode !== 'progressive',
      sourceIds: options.sourceIds,
      delivery: this.usesStylesheetDelivery ? options.delivery ?? getBuildStylesheetDelivery() : undefined
    })
    this.emittedGlobals = result.emittedGlobals
    return result
  }

  private async createEmittedGlobalsModule() {
    if (!this.scanner.initialized) {
      await this.init()
    }
    await this.createExtractedCSSResult()
    return this.development ? toEmittedGlobalsModule(this.emittedGlobals) : finalEmittedGlobalsModule
  }

  private async createExtractedCSS(options: { includeNativeCSS?: boolean, includeMasterBaseCSS?: boolean } = {}) {
    return (await this.createExtractedCSSResult(options)).css
  }

  private async registerStylesheetSource(modulePath: string, source: string) {
    const id = cleanStylesheetModuleRequest(modulePath)
    const dependencies = new Set(this.stylesheetDependencyFallbacks.get(id))
    try {
      const result = await this.stylesheets.register(this.scanner, modulePath, source, {
        baseManifest: this.scanner.css.manifest,
        projectDir: this.cwd,
      pruneNativeCSS: this.pluginOptions.pruneNativeCSS,
        delivery: this.usesStylesheetDelivery ? {
          ...getBuildStylesheetDelivery(),
          onDependency: file => { dependencies.add(file) }
        } : undefined
      })
      for (const file of result.dependencies) dependencies.add(file)
    } finally {
      this.stylesheetDependencyFallbacks.set(id, [...dependencies])
    }
  }

  private readOriginalStyleSource(modulePath: string, fallback: string) {
    if (!isStylesheetModuleRequest(modulePath)) return fallback
    try {
      return readFileSync(cleanStylesheetModuleRequest(modulePath), 'utf-8')
    } catch {
      return fallback
    }
  }

  private async reconcileModuleContents(entries: [string, string][], rebuiltPaths: ReadonlySet<string>) {
    const activePaths = new Set(entries.map(([file]) => file))
    const removedPaths = Object.keys(this.moduleContentByPath).filter(file => !activePaths.has(file))
    const changedEntries = entries.filter(([file]) => rebuiltPaths.has(file)
      || !Object.prototype.hasOwnProperty.call(this.moduleContentByPath, file))
    for (const file of removedPaths) {
      this.scanner.removeSource(file)
      delete this.moduleContentByPath[file]
      this.stylesheets.delete(file)
      this.stylesheetDependencyFallbacks.delete(cleanStylesheetModuleRequest(file))
    }
    for (const [file, content] of entries) this.moduleContentByPath[file] = content
    if (!removedPaths.length) return changedEntries.length ? changedEntries : undefined

    return changedEntries
  }

  private async processModuleContents(entries: [string, string][], isGeneratedCSSModulePath: (modulePath: string) => boolean) {
    this.processingModuleContents++
    try {
      await this.processModuleEntries(entries, isGeneratedCSSModulePath)
    } finally {
      this.processingModuleContents--
    }
  }

  private async processModuleEntries(entries: [string, string][], isGeneratedCSSModulePath: (modulePath: string) => boolean) {
    const insertEntries: [string, string][] = []
    const styleEntries: [string, string][] = []

    for (const [modulePath, content] of entries) {
      if (isGeneratedCSSModulePath(modulePath)) continue
      const source = this.readOriginalStyleSource(modulePath, content)
      if (isStylesheetModuleRequest(modulePath)) {
        let resolution: ReturnType<typeof resolveStylesheetSync>
        try {
          resolution = resolveStylesheetSync(modulePath, source, {
            projectDir: this.cwd,
            preserveImports: true
          })
        } catch (error) {
          this.stylesheetDependencyFallbacks.set(
            cleanStylesheetModuleRequest(modulePath),
            [...collectStylesheetDependenciesSync(modulePath, source, {
              projectDir: this.cwd
            })]
          )
          throw error
        }
        if (resolution?.kind === 'entry' || resolution?.kind === 'master-package-entry') {
          this.stylesheetDependencyFallbacks.set(
            resolution.id,
            [...resolution.dependencies]
          )
          styleEntries.push([modulePath, source])
        } else {
          this.stylesheets.delete(modulePath)
          this.stylesheetDependencyFallbacks.delete(cleanStylesheetModuleRequest(modulePath))
        }
        continue
      }
      const original = modulePath.split('?')[0]
      if (/\.(?:mdx?|vue|svelte)$/.test(original)) {
        if (original !== modulePath) continue
        insertEntries.push([original, readFileSync(original, 'utf8')])
      } else insertEntries.push([modulePath, content])
    }

    await Promise.all(styleEntries.map(([modulePath, content]) =>
      this.registerStylesheetSource(modulePath, content)
    ))
    await Promise.all(insertEntries.map(([modulePath, content]) =>
      this.scanModule(modulePath, content)
    ))
  }

  private createContext(compiler: Compiler): MasterCSSWebpackContext {
    const compilerContext = compiler.context || this.cwd || process.cwd()
    this.development = compiler.options.mode === 'development'
    const watchCSSMirror = usesRspackCSSExtraction(compiler)
    const context: MasterCSSWebpackContext = {
      name: NAME,
      cwd: this.cwd,
      compilerContext,
      virtualCSSImportModuleId: toVirtualCSSModulePath(compilerContext),
      virtualManifestModuleId: toVirtualDefaultManifestModulePath(compilerContext),
      virtualProgramModuleId: toVirtualDefaultProgramModulePath(compilerContext),
      virtualClassHeadsModuleId: toVirtualClassHeadsModulePath(compilerContext),
      virtualEmittedGlobalsModuleId: toVirtualEmittedGlobalsModulePath(compilerContext),
      runtimeEntryName: RUNTIME_ENTRY_NAME,
      slotCSSRule: this.scanner.slotCSSRule,
      mode: this.pluginOptions.mode,
      backfill: this.pluginOptions.backfill,
      shouldInjectRuntime: () => shouldInjectRuntime(this.pluginOptions),
      shouldPreloadRuntime: () => shouldPreloadRuntime(this.pluginOptions),
      on: (...args) => this.on(...args),
      init: (customOptions = this.customOptions) => this.init(customOptions),
      reset: (customOptions = this.customOptions) => this.reset(customOptions),
      dispose: async () => {
        try {
          await this.scanner.dispose()
        } finally {
          this.stylesheets.dispose()
        }
      },
      getOptions: () => this.options,
      getPluginInitialized: () => this.pluginInitialized,
      setPluginInitialized: (pluginInitialized) => {
        this.pluginInitialized = pluginInitialized
      },
      getDefaultManifestDependencyPaths: () => this.getDefaultManifestDependencyPaths(),
      getResetDependencyPaths: () => this.getResetDependencyPaths(),
      recordCompilationError: error => {
        this.compilationErrors.push(error instanceof Error ? error : new Error(String(error)))
      },
      takeCompilationErrors: () => this.compilationErrors.splice(0),
      reconcileModuleContents: (entries, rebuiltPaths) => this.reconcileModuleContents(entries, rebuiltPaths),
      writeVirtualModule: (modulePath, moduleContent) => {
        try {
          context.virtualModule?.writeModule(modulePath, moduleContent)
        } catch (error) {
          if (!(error instanceof TypeError) || !String(error.message).includes('_writeVirtualFile')) {
            throw error
          }
        }
        if (watchCSSMirror && modulePath === context.virtualCSSImportModuleId) {
          try {
            if (readFileSync(modulePath, 'utf8') === moduleContent) return
          } catch {
            // Write the mirror below when it is missing or cannot be read.
          }
        }
        mkdirSync(dirname(modulePath), { recursive: true })
        writeFileSync(modulePath, moduleContent)
      },
      setManifestJSONAsset: (assetFileName, json) => {
        this.manifestJSONAssets.set(assetFileName, json)
      },
      getManifestJSONAssets: () => [...this.manifestJSONAssets],
      getProgramAsset: assetFileName => this.programAssets.get(assetFileName),
      createDefaultManifestModule: () => this.createDefaultManifestModule(),
      createDefaultProgramModule: () => this.createDefaultProgramModule(),
      createClassHeadsModule: () => this.createClassHeadsModule(),
      createProgramModule: manifest => this.createProgramModule(manifest),
      createEmittedGlobalsModule: () => this.createEmittedGlobalsModule(),
      createGeneratedCSSResult: () => this.createExtractedCSSResult(),
      createStylesheetCSSResults: async delivery => {
        const results = [{ slot: this.slotCSSRule, result: await this.createExtractedCSSResult({ sourceIds: [], delivery }) }]
        for (const id of this.stylesheets.snapshot().sourceIds) {
          results.push({ slot: stylesheetSlot(id), result: await this.createExtractedCSSResult({ sourceIds: [id], delivery }) })
        }
        return results
      },
      createGeneratedCSSModule: async () => {
        const result = await this.createExtractedCSSResult()
        return result.css
      },
      processModuleContents: (entries, isGeneratedCSSModulePath) => this.processModuleContents(entries, isGeneratedCSSModulePath),
      writeGeneratedCSSModule: async () => {
        if (this.processingModuleContents) return
        if (!context.virtualModule || !context.virtualCSSImportModuleId) return
        const css = await context.createGeneratedCSSModule()
        context.writeVirtualModule(
          context.virtualCSSImportModuleId,
          !this.development ? context.slotCSSRule : css
        )
        await context.writeEmittedGlobalsModule()
      },
      writeDefaultManifestModules: async () => {
        if (!context.virtualModule || !context.virtualManifestModuleId) return
        const manifest = await this.loadDefaultManifest()
        if (this.defaultManifestRequested) context.writeVirtualModule(context.virtualManifestModuleId, this.toManifestModule(manifest))
        if (this.classHeadsRequested) context.writeVirtualModule(context.virtualClassHeadsModuleId, toClassHeadsModule(manifest))
        if (!this.defaultProgramRequested) return
        // The program is compiled from the same manifest, so HMR refreshes the runtime with it.
        context.writeVirtualModule(context.virtualProgramModuleId, await this.createProgramModule(manifest))
      },
      writeEmittedGlobalsModule: async () => {
        if (!context.virtualModule || !context.virtualEmittedGlobalsModuleId) return
        context.writeVirtualModule(context.virtualEmittedGlobalsModuleId, this.development ? toEmittedGlobalsModule(this.emittedGlobals) : finalEmittedGlobalsModule)
      },
      replayModuleContents: async () => {
        const entries = Object.entries(this.moduleContentByPath)
          .map(([modulePath, moduleContent]) => [modulePath, String(moduleContent)] as [string, string])
        await this.processModuleContents(entries, context.isGeneratedCSSModulePath)
      },
      queueResetReplay: () => {
        this.resetReplayChain = this.resetReplayChain
          .then(context.replayModuleContents)
          .then(context.writeGeneratedCSSModule)
          .catch((error: unknown) => {
            this.resetReplayFailure ??= { error }
            console.error('[master-css.webpack] reset replay failed:', error)
          })
        return this.resetReplayChain
      },
      waitForResetReplay: async () => {
        await this.resetReplayChain
        const failure = this.resetReplayFailure
        if (!failure) return
        this.resetReplayFailure = undefined
        throw failure.error
      },
      isGeneratedCSSModulePath: (modulePath) => {
        const normalizedModulePath = normalizePath(modulePath)
        const normalizedGeneratedCSSImportModuleId = normalizePath(context.virtualCSSImportModuleId)
        return normalizedModulePath === normalizedGeneratedCSSImportModuleId
      }
    }

    return context
  }

  private createSubPlugins(context: MasterCSSWebpackContext): WebpackSubPlugin[] {
    return [
      ScannerLifecyclePlugin(context),
      VirtualModuleRegistryPlugin(context),
      ManifestVirtualModulePlugin(context),
      ManifestJSONAssetsPlugin(context),
      ProgramAssetsPlugin(context),
      VirtualCSSImportPlugin(context),
      ManifestLoaderPlugin(context),
      StyleEntryPlugin(context),
      UsageGraphPlugin(context),
      GeneratedCSSAssetsPlugin(context),
      RuntimeMetadataPlugin(context),
      ...context.shouldInjectRuntime() || context.backfill
        ? [
          RuntimeEntryPlugin(context),
          RuntimeHTMLAssetsPlugin(context)
        ]
        : []
    ]
  }

  apply(compiler: Compiler) {
    if (!this.pluginOptions.enabled) return
    this.customOptions = {
      ...this.customOptions,
      outputDirectories: [...(this.customOptions.outputDirectories ?? []), ...(compiler.options.output.path ? [compiler.options.output.path] : [])]
    }
    const context = this.createContext(compiler)
    for (const plugin of this.createSubPlugins(context)) {
      plugin.apply(compiler)
    }
  }
}
