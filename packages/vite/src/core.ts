import type { MasterCSSScanner } from '@master/css-tooling/scanner/node'
import type { MasterCSSEmittedGlobals } from '@master/css-schema/emitted-globals'
import type { MasterCSSStylesheetCollection } from '@master/css-compiler/stylesheet'
import type { Plugin, ResolvedConfig } from 'vite'
import ManifestLoaderPlugin from './plugins/manifest-loader'
import ManifestVirtualModulePlugin from './plugins/manifest-virtual-module'
import ManifestEntriesPlugin from './plugins/manifest-entries'
import EmittedGlobalsVirtualModulePlugin, { type EmittedGlobalsPluginAPI } from './plugins/emitted-globals-virtual-module'
import ContextPlugin from './plugins/context'
import ScannerPlugin from './plugins/scanner'
import UsageGraphPlugin, { type UsageGraphPluginAPI } from './plugins/usage-graph'
import LocalStylesPlugin from './plugins/local-styles'
import StylesheetRecoveryPlugin from './plugins/stylesheet-recovery'
import BuildStylesheetRecoveryPlugin from './plugins/build-stylesheet-recovery'
import SassSourcePlugin from './plugins/sass-source'
import InlineStylesheetPlugin from './plugins/inline-stylesheet'
import StyleEntryPlugin from './plugins/style-entry'
import StyleEntryHMRPlugin from './plugins/style-entry-hmr'
import StyleEntryBuildPlugin from './plugins/style-entry-build'
import RuntimeBootstrapPlugin from './plugins/runtime-bootstrap'
import DevStylesheetPlugin from './plugins/dev-stylesheet'
import { scopePlugins } from './utils/scoped-plugins'
import {
  resolveMasterCSSVitePluginOptions,
  type MasterCSSVitePluginOptions,
  type ResolvedMasterCSSVitePluginOptions
} from './options'

export interface MasterCSSVitePluginContext {
  config?: ResolvedConfig
  scanner?: MasterCSSScanner
  virtualCSSImporters?: Set<string>
  virtualCSSPlaceholderEmitted?: boolean
  stylesheets?: MasterCSSStylesheetCollection
  pruneNativeCSS?: boolean
  globalStyleEntry?: boolean
  includeGeneratedCSS?: boolean
  emittedGlobals?: MasterCSSEmittedGlobals
  onEmittedGlobalsChange?: () => void
  refreshEmittedGlobals?: () => Promise<void>
  /** Local stylesheets changed which globals a global style entry emits for them. */
  onSharedGlobalsChange?: () => void
  /** The project entries the virtual manifest and program were last loaded from. */
  manifestEntries?: readonly string[]
  /** Reload the prerendering manifest when an event for this file changed its entries. */
  refreshPrerenderEntries?: (file: string) => Promise<void>
  defaultManifestAssetReferenceId?: string
  defaultManifestAssetSource?: string
  defaultProgramAssetReferenceId?: string
  defaultProgramAssetSource?: Uint8Array
}

export function createMasterCSSVitePlugin(
  specifiedOptions: MasterCSSVitePluginOptions = {}
): Plugin[] {
  const options = resolveMasterCSSVitePluginOptions(specifiedOptions)
  if (!options.enabled) return []
  // Adapters reach every environment's emitted globals and class usage through one API, even
  // when the environments of a build resolve separate configurations.
  const emittedGlobalsAPI: EmittedGlobalsPluginAPI = {}
  const usageGraphAPI: UsageGraphPluginAPI = {}
  return scopePlugins(() => createPlugins(options, emittedGlobalsAPI, usageGraphAPI))
}

function createPlugins(options: ResolvedMasterCSSVitePluginOptions, emittedGlobalsAPI: EmittedGlobalsPluginAPI, usageGraphAPI: UsageGraphPluginAPI): Plugin[] {
  const runtimeBootstrap = RuntimeBootstrapPlugin(options)
  const context = {
    pruneNativeCSS: options.pruneNativeCSS,
    globalStyleEntry: options.globalStyleEntry,
    includeGeneratedCSS: options.mode === 'static'
  } as MasterCSSVitePluginContext
  const plugins: Plugin[] = [
    runtimeBootstrap,
    ContextPlugin(options, context),
    ManifestVirtualModulePlugin(context),
    ManifestEntriesPlugin(context),
    EmittedGlobalsVirtualModulePlugin(context, emittedGlobalsAPI),
    ManifestLoaderPlugin(context),
    ScannerPlugin(options, context),
    UsageGraphPlugin(options, context, usageGraphAPI),
    StylesheetRecoveryPlugin(context),
    BuildStylesheetRecoveryPlugin(context),
    SassSourcePlugin(context),
    LocalStylesPlugin(options, context),
    StyleEntryPlugin(options, context),
    StyleEntryHMRPlugin(options, context),
    InlineStylesheetPlugin(context),
    DevStylesheetPlugin(context),
    StyleEntryBuildPlugin(options, context)
  ]
  switch (options.mode) {
    case 'runtime':
      if (options.injectRuntime) {
        plugins.push(...InjectRuntimePlugins(options))
        plugins.push(RuntimePreloadPlugin(context))
        plugins.push(ProgramPreloadPlugin(context))
      }
      if (options.avoidFOUC) {
        plugins.push(AvoidFOUCPlugin(options, context))
      }
      break
    case 'static':
      break
    case 'progressive':
      plugins.push(PrerenderPlugin(options, context))
      if (options.injectRuntime) {
        plugins.push(...InjectRuntimePlugins(options))
      }
      break
    case 'prerender':
      plugins.push(PrerenderPlugin(options, context))
      break
  }
  if (options.backfill) plugins.push(...InjectRuntimePlugins(options))

  return plugins
}

export default createMasterCSSVitePlugin

type LazyPluginHook =
  | 'configResolved'
  | 'buildStart'
  | 'buildEnd'
  | 'closeBundle'
  | 'closeWatcher'
  | 'handleHotUpdate'
  | 'configureServer'
  | 'transform'
  | 'generateBundle'
  | 'transformIndexHtml'
  | {
    name: 'transformIndexHtml' | 'generateBundle'
    order: 'pre' | 'post'
  }

type HookObject = {
  handler?: (...args: unknown[]) => unknown
}

function InjectRuntimePlugins(options: ResolvedMasterCSSVitePluginOptions): Plugin[] {
  return [
    createLazyPlugin(
      {
        name: 'master-css:inject-runtime',
        enforce: 'pre',
        apply: 'build'
      },
      async () => (await import('./plugins/inject-runtime')).default(options),
      [{ name: 'transformIndexHtml', order: 'pre' }]
    ),
    createLazyPlugin(
      {
        name: 'master-css:inject-runtime:serve',
        apply: 'serve'
      },
      async () => (await import('./plugins/inject-runtime')).InjectRuntimeServePlugin(options),
      [{ name: 'transformIndexHtml', order: 'post' }]
    )
  ]
}

function ProgramPreloadPlugin(context: MasterCSSVitePluginContext): Plugin {
  return createLazyPlugin(
    {
      name: 'master-css:program-preload',
      apply: 'build'
    },
    async () => (await import('./plugins/program-preload')).default(context),
    [{ name: 'transformIndexHtml', order: 'post' }]
  )
}

function RuntimePreloadPlugin(context: MasterCSSVitePluginContext): Plugin {
  return createLazyPlugin(
    {
      name: 'master-css:runtime-preload'
    },
    async () => (await import('./plugins/runtime-preload')).default(context),
    [{ name: 'transformIndexHtml', order: 'post' }]
  )
}

function AvoidFOUCPlugin(options: ResolvedMasterCSSVitePluginOptions, context: MasterCSSVitePluginContext): Plugin {
  return createLazyPlugin(
    {
      name: 'master-css:avoid-fouc',
      enforce: 'pre'
    },
    async () => (await import('./plugins/avoid-fouc')).default(options, context),
    ['transformIndexHtml', 'transform']
  )
}

function PrerenderPlugin(options: ResolvedMasterCSSVitePluginOptions, context: MasterCSSVitePluginContext): Plugin {
  return createLazyPlugin(
    {
      name: 'master-css:prerender',
      enforce: 'pre'
    },
    async () => (await import('./plugins/prerender')).default(options, context),
    [
      'configResolved',
      'buildStart',
      'buildEnd',
      'closeBundle',
      'closeWatcher',
      'handleHotUpdate',
      'configureServer',
      'transformIndexHtml',
      'transform',
      { name: 'generateBundle', order: 'post' }
    ]
  )
}

function createLazyPlugin(
  shell: Pick<Plugin, 'name' | 'enforce' | 'apply'>,
  loadPlugin: () => Promise<Plugin>,
  hooks: LazyPluginHook[]
): Plugin {
  let loadedPlugin: Plugin | undefined
  let pluginPromise: Promise<Plugin> | undefined
  const load = () => {
    if (loadedPlugin) return Promise.resolve(loadedPlugin)
    pluginPromise ||= loadPlugin().then((plugin) => {
      loadedPlugin = plugin
      return plugin
    })
    return pluginPromise
  }
  const call = (hookName: string, thisArg: unknown, args: unknown[]) => {
    if (loadedPlugin) return callLazyPluginHook(loadedPlugin, hookName, thisArg, args)
    return load().then((plugin) => callLazyPluginHook(plugin, hookName, thisArg, args))
  }
  const plugin = { ...shell } as Plugin & Record<string, unknown>

  for (const hook of hooks) {
    if (typeof hook === 'object') {
      plugin[hook.name] = {
        order: hook.order,
        handler(this: unknown, ...args: unknown[]) {
          return call(hook.name, this, args)
        }
      }
      continue
    }

    plugin[hook] = function lazyPluginHook(this: unknown, ...args: unknown[]) {
      return call(hook, this, args)
    }
  }

  return plugin
}

function callLazyPluginHook(plugin: Plugin, hookName: string, thisArg: unknown, args: unknown[]) {
  const hook = (plugin as unknown as Record<string, unknown>)[hookName]
  if (typeof hook === 'function') return hook.apply(thisArg, args)
  if (isHookObject(hook) && typeof hook.handler === 'function') {
    return hook.handler.apply(thisArg, args)
  }
}

function isHookObject(value: unknown): value is HookObject {
  return !!value && typeof value === 'object'
}
