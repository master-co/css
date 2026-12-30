import { defineNuxtModule, addServerPlugin, createResolver, addPlugin, setGlobalHead, useLogger } from '@nuxt/kit'
import type { NuxtModule } from '@nuxt/schema'
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { resolve as resolvePath } from 'node:path'
import { pathToFileURL } from 'node:url'
import { name } from '../package.json'
import { createMasterCSSVitePlugin } from '@master/css-vite'
import ServerComponentUsagePlugin from './server-components'
import {
  VIRTUAL_MANIFEST_ID,
  toProductionManifestJSON
} from '@master/css-internal/manifest-module'
import {
  RESOLVED_VIRTUAL_PROGRAM_ID,
  VIRTUAL_PROGRAM_ID,
  toBrowserProgramFacadeModule,
  toInlineProgramModule,
  toProgramPreloadLinkAttrs
} from '@master/css-internal/program-module'
import {
  RESOLVED_VIRTUAL_CLASS_HEADS_ID,
  VIRTUAL_CLASS_HEADS_ID,
  toClassHeadsModule
} from '@master/css-internal/class-heads'
import { compileRuntimeProgram } from '@master/css/node'
import {
  normalizeEmittedGlobals,
  toEmittedGlobalsModule,
  VIRTUAL_EMITTED_GLOBALS_ID
} from '@master/css-internal/emitted-globals-module'
import { toHashedManifestAssetFileName, toHashedProgramAssetFileName } from '@master/css-internal/node'
import { loadMasterCSSVirtualManifest } from '@master/css-internal/manifest-loader'
import {
  discoverManifestEntries,
  loadProjectManifest
} from '@master/css-compiler/project'
import { collectStylesheetDependenciesSync } from '@master/css-compiler/node'
import { collectStylesheetEmittedGlobals } from '@master/css-compiler/stylesheet'
import { serializeMasterCSSManifest } from '@master/css-schema/manifest'
import type { ModuleNode, Plugin } from 'vite'
import {
  resolveMasterCSSNuxtModuleOptions,
  type MasterCSSNuxtModuleOptions
} from './options'
import { registerNitroPrerenderHydrationManifest } from './external-hydration-manifest'

const MASTER_CSS_PROGRAM_ASSET_BASE = '/_master-css/program/'

const manifestHost = {
  discoverManifestEntries,
  loadProjectManifest,
  collectStylesheetDependencies(entry: string, options: { root?: string }) {
    return collectStylesheetDependenciesSync(entry, undefined, {
      projectDir: options.root
    })
  }
}

function addNitroWatchDependencies(config: { devServer?: { watch?: string[] } }, dependencies: string[]) {
  if (!dependencies.length) return
  config.devServer ??= {}
  config.devServer.watch ??= []
  for (const dependency of dependencies) {
    if (!config.devServer.watch.includes(dependency)) {
      config.devServer.watch.push(dependency)
    }
  }
}

function addNitroPublicAsset(config: { publicAssets?: { dir: string, baseURL: string }[] }, dir: string, baseURL: string) {
  config.publicAssets ??= []
  if (config.publicAssets.some((asset) => asset.dir === dir && asset.baseURL === baseURL)) return
  config.publicAssets.push({ dir, baseURL })
}

function externalizeNitroServerRenderer(config: {
  noExternals?: boolean
  externals?: {
    external?: (string | RegExp | ((id: string) => boolean))[]
  }
}) {
  config.noExternals = false
  config.externals ??= {}
  config.externals.external ??= []
  for (const packageName of ['@master/css-server', '@master/css-binding']) {
    if (!config.externals.external.includes(packageName)) {
      config.externals.external.push(packageName)
    }
  }
}

function normalizeFilePath(file: string) {
  try {
    return realpathSync.native(file).replace(/\\/g, '/')
  } catch {
    return resolvePath(file).replace(/\\/g, '/')
  }
}

function includesFile(dependencies: string[], file: string) {
  const normalizedFile = normalizeFilePath(file)
  return dependencies.some((dependency) => normalizeFilePath(dependency) === normalizedFile)
}

function toProgramPublicAssetBase(baseURL = '/') {
  return `${baseURL.replace(/\/?$/, '/')}_master-css/program/`
}


function toNodeJSONReadFileModule(file: string) {
  return [
    `import { readFile } from 'node:fs/promises';`,
    ``,
    `export default JSON.parse(await readFile(new URL(${JSON.stringify(pathToFileURL(file).href)}), 'utf8'));`,
    ``
  ].join('\n')
}

function invalidateModule(module: ModuleNode | undefined, server: { moduleGraph: { invalidateModule(module: ModuleNode): void } }) {
  if (!module) return []
  server.moduleGraph.invalidateModule(module)
  return [module]
}

/** Client runtime inputs: the program, inline in development and a public asset in builds, class heads and emitted globals. */
function RuntimeVirtualModulesPlugin(publicProgramHref: string, projectDir: string): Plugin {
  const resolvedEmittedGlobalsId = `\0${VIRTUAL_EMITTED_GLOBALS_ID}`
  let command: string | undefined
  let cssManifestDependencies: string[] = []
  const loadManifest = async (pluginContext?: { addWatchFile?: (id: string) => void }) => {
    const dependencies = new Set<string>()
    const result = await loadMasterCSSVirtualManifest({
      host: manifestHost,
      root: projectDir,
      onDependency(dependency) {
        dependencies.add(dependency)
        cssManifestDependencies = [...dependencies]
        pluginContext?.addWatchFile?.(dependency)
      }
    })
    cssManifestDependencies = [...result.dependencies]
    return result.manifest
  }
  const loadEmittedGlobals = async (pluginContext?: { addWatchFile?: (id: string) => void }) => {
    const dependencies = new Set<string>()
    const manifestResult = await loadMasterCSSVirtualManifest({
      host: manifestHost,
      root: projectDir,
      onDependency(dependency) {
        dependencies.add(dependency)
        cssManifestDependencies = [...dependencies]
        pluginContext?.addWatchFile?.(dependency)
      }
    })
    const emittedGlobalsResult = await collectStylesheetEmittedGlobals([...manifestResult.entries], {
      baseManifest: manifestResult.manifest,
      projectDir
    })
    for (const dependency of emittedGlobalsResult.dependencies) {
      dependencies.add(dependency)
      pluginContext?.addWatchFile?.(dependency)
    }
    cssManifestDependencies = [...dependencies]
    return toEmittedGlobalsModule(emittedGlobalsResult.emittedGlobals)
  }
  return {
    name: 'master-css:nuxt-runtime-inputs',
    enforce: 'pre',
    configResolved(config) {
      command = config.command
    },
    resolveId(id) {
      if (id === VIRTUAL_PROGRAM_ID) return RESOLVED_VIRTUAL_PROGRAM_ID
      if (id === VIRTUAL_CLASS_HEADS_ID) return RESOLVED_VIRTUAL_CLASS_HEADS_ID
      if (id === VIRTUAL_EMITTED_GLOBALS_ID) return resolvedEmittedGlobalsId
    },
    async load(id) {
      if (id === resolvedEmittedGlobalsId) return loadEmittedGlobals(this)
      if (id === RESOLVED_VIRTUAL_CLASS_HEADS_ID) return toClassHeadsModule(await loadManifest(this))
      if (id === RESOLVED_VIRTUAL_PROGRAM_ID) {
        if (command === 'serve') return toInlineProgramModule(await compileRuntimeProgram(await loadManifest(this)))
        return toBrowserProgramFacadeModule(JSON.stringify(publicProgramHref))
      }
    },
    handleHotUpdate({ file, modules = [], server }) {
      if (command !== 'serve' || !includesFile(cssManifestDependencies, file)) return
      // A manifest dependency may also be a stylesheet the app imports: adding the
      // runtime inputs must not consume its own update.
      return [...new Set([
        ...modules,
        ...invalidateModule(
          server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_PROGRAM_ID),
          server
        ),
        ...invalidateModule(
          server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_CLASS_HEADS_ID),
          server
        ),
        ...invalidateModule(
          server.moduleGraph.getModuleById(resolvedEmittedGlobalsId),
          server
        )
      ])]
    }
  }
}

export const masterCSSNuxtModule: NuxtModule<MasterCSSNuxtModuleOptions> = defineNuxtModule<MasterCSSNuxtModuleOptions>({
  meta: {
    name,
    configKey: 'mastercss'
  },
  async setup(specifiedOptions: MasterCSSNuxtModuleOptions, nuxt) {
    const options = resolveMasterCSSNuxtModuleOptions(specifiedOptions)
    if (!options.enabled) return
    if (nuxt.options._prepare) return
    const { resolve } = createResolver(import.meta.url)
    const { dev, rootDir } = nuxt.options
    const loadServerInputs = async () => {
      const manifestResult = await loadMasterCSSVirtualManifest({
        host: manifestHost,
        root: rootDir
      })
      const emittedGlobalsResult = await collectStylesheetEmittedGlobals([...manifestResult.entries], {
        baseManifest: manifestResult.manifest,
        projectDir: rootDir
      })
      return {
        manifestJSON: dev
          ? serializeMasterCSSManifest(manifestResult.manifest)
          : toProductionManifestJSON(manifestResult.manifest),
        emittedGlobals: normalizeEmittedGlobals(emittedGlobalsResult.emittedGlobals),
        dependencies: [...new Set([
          ...manifestResult.dependencies,
          ...emittedGlobalsResult.dependencies
        ])]
      }
    }
    // Nitro renders from these files and the client runtime executes the
    // program compiled from the manifest, so both run the same project.
    let serverInputs = await loadServerInputs()
    const { manifestJSON } = serverInputs
    const serverInputDir = resolvePath(rootDir, 'node_modules', '.master-css', 'manifest')
    // Development rewrites one stable file, which a restarted Nitro worker reads again.
    const manifestAssetPath = resolvePath(serverInputDir, dev ? 'master-css-manifest.dev.json' : toHashedManifestAssetFileName(manifestJSON))
    const devEmittedGlobalsPath = resolvePath(serverInputDir, 'master-css-emitted-globals.dev.json')
    const hasClientRuntime = options.injectRuntime || options.backfill
    // Development inlines the program into its client module.
    const program = hasClientRuntime && !dev ? await compileRuntimeProgram(JSON.parse(manifestJSON)) : undefined
    const programFileName = program ? toHashedProgramAssetFileName(program) : ''
    const programDir = resolvePath(rootDir, 'node_modules', '.master-css', 'program')
    const publicProgramHref = `${toProgramPublicAssetBase(nuxt.options.app.baseURL)}${programFileName}`
    const ensureRuntimeAssets = () => {
      mkdirSync(serverInputDir, { recursive: true })
      writeFileSync(manifestAssetPath, serverInputs.manifestJSON)
      if (dev) writeFileSync(devEmittedGlobalsPath, JSON.stringify(serverInputs.emittedGlobals))
      if (!program) return
      mkdirSync(programDir, { recursive: true })
      writeFileSync(resolvePath(programDir, programFileName), program)
    }
    ensureRuntimeAssets()
    if (dev) {
      let reloadServer: (() => unknown) | undefined
      let refresh = Promise.resolve()
      nuxt.hook('nitro:init', (nitro) => {
        reloadServer = () => nitro.hooks.callHook('dev:reload')
      })
      nuxt.hook('builder:watch', (_event, path) => {
        // A new stylesheet can become an entry before anything depends on it.
        const file = resolvePath(nuxt.options.srcDir, path)
        if (!file.endsWith('.css') && !includesFile(serverInputs.dependencies, file)) return
        return refresh = refresh.then(async () => {
          const next = await loadServerInputs()
          const changed = next.manifestJSON !== serverInputs.manifestJSON
            || JSON.stringify(next.emittedGlobals) !== JSON.stringify(serverInputs.emittedGlobals)
          serverInputs = next
          if (!changed) return
          ensureRuntimeAssets()
          await reloadServer?.()
        }).catch((error: unknown) => {
          useLogger(name).error('The server keeps the last valid Master CSS project:', error)
        })
      })
    }
    if (program && options.mode === 'runtime') {
      setGlobalHead({
        link: [
          toProgramPreloadLinkAttrs(publicProgramHref)
        ]
      })
    }
    nuxt.hook('nitro:config', async (config) => {
      addNitroWatchDependencies(config, serverInputs.dependencies)
      ensureRuntimeAssets()
      config.virtual ??= {}
      config.virtual[VIRTUAL_MANIFEST_ID] = toNodeJSONReadFileModule(manifestAssetPath)
      config.virtual[VIRTUAL_EMITTED_GLOBALS_ID] = dev
        ? toNodeJSONReadFileModule(devEmittedGlobalsPath)
        : toEmittedGlobalsModule(serverInputs.emittedGlobals)
      config.virtual['virtual:master-css-nuxt-hydration'] = `export default ${options.mode === 'progressive'}`
      if (program) {
        addNitroPublicAsset(config, programDir, MASTER_CSS_PROGRAM_ASSET_BASE)
      }
    })
    const addCSSVitePlugin = () => {
      nuxt.hook('vite:extendConfig', (viteConfig) => {
        viteConfig.plugins = viteConfig.plugins || []
        if (hasClientRuntime) {
          viteConfig.plugins.push(RuntimeVirtualModulesPlugin(publicProgramHref, nuxt.options.rootDir))
        }
        const masterCSSPlugins = createMasterCSSVitePlugin({
          // Nuxt owns client startup and Nitro rendering; Vite still compiles CSS.
          mode: options.mode,
          scanner: options.scanner,
          pruneNativeCSS: options.pruneNativeCSS,
          runtime: options.runtime,
          backfill: options.backfill
        }).filter(plugin => !['master-css:prerender', 'master-css:inject-runtime', 'master-css:inject-runtime:serve', 'master-css:runtime-preload', 'master-css:program-preload'].includes(plugin.name))
        viteConfig.plugins.push([...masterCSSPlugins, ServerComponentUsagePlugin(nuxt, masterCSSPlugins)] as unknown as Plugin)
      })
    }
    // Fix: [plugin ssr-styles] Cannot inline generated static CSS during SSR.
    if (options.mode === 'static' && nuxt.options.features?.inlineStyles) nuxt.options.features.inlineStyles = false
    addCSSVitePlugin()
    if (hasClientRuntime) {
      const plugin = options.backfill
        ? './runtime/css-backfill'
        : options.mode === 'progressive' ? './runtime/css-runtime-progressive' : './runtime/css-runtime'
      addPlugin({ mode: 'client', src: resolve(plugin) }, { append: true })
    }

    switch (options.mode) {
      case 'prerender':
      case 'progressive':
        if (!nuxt.options.ssr) {
          useLogger(name).warn(`Master CSS cannot render initial CSS with \`ssr: false\`, so \`mode: '${options.mode}'\` ${options.mode === 'progressive' ? 'only starts the browser runtime' : 'generates no utility rules'}. Use \`static\` or \`runtime\` for a client-rendered app.`)
          break
        }
        nuxt.hook('nitro:config', (config) => {
          externalizeNitroServerRenderer(config)
        })
        // Fix: Package import specifier "virtual:master-css-manifest" is not defined in package
        nuxt.options.build.transpile.push(resolve('./runtime/css-server'))
        addServerPlugin(resolve('./runtime/css-server'))
        nuxt.hook('nitro:init', (nitro) => {
          if (options.mode === 'progressive') registerNitroPrerenderHydrationManifest(nitro)
        })
        break
    }
  }
})

export default masterCSSNuxtModule
