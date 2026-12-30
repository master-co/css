import { NEXT_STYLESHEET_ASSET_PATTERN } from './stylesheet-map-loader'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join, relative, resolve } from 'node:path'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import type { NextConfig } from 'next'
import { createManifestEntryPattern } from '@master/css-internal/project'
import {
  MASTER_CSS_MANIFEST_QUERY,
  VIRTUAL_MANIFEST_ID
} from '@master/css-internal/manifest-module'
import {
  MASTER_CSS_PROGRAM_QUERY,
  VIRTUAL_PROGRAM_ID
} from '@master/css-internal/program-module'
import { VIRTUAL_CSS_ID } from '@master/css-internal/style-module'
import { VIRTUAL_CLASS_HEADS_ID, toClassHeadsModule } from '@master/css-internal/class-heads'
import { VIRTUAL_EMITTED_GLOBALS_ID } from '@master/css-internal/emitted-globals-module'
import {
  createVirtualDefaultManifestModulePathPattern,
  createVirtualDefaultProgramModulePathPattern,
  createVirtualClassHeadsModulePathPattern,
  createVirtualEmittedGlobalsModulePathPattern,
  ensureVirtualManifestModulePath,
  ensureVirtualEmittedGlobalsModulePath,
  ensureVirtualModuleFile,
  ensureVirtualModulePackageJSONPath,
  toVirtualClassHeadsModulePath,
  toVirtualDefaultProgramModulePath
} from '@master/css-internal/node'
import {
  prepareNextStatic,
  resolveStaticOutputPath,
  resolveStaticStatePath,
} from './static'
import { registerOptions, resolveOptions, type MasterCSSNextOptions, type ResolvedMasterCSSNextOptions } from './options'
import { composeWebpackStylesheets } from './webpack-stylesheets'
import { createWebpackVirtualModulesPlugin } from './webpack-virtual-modules'
import { staticWatchIgnores } from './static-watch'

type WithAdapterPath<T extends NextConfig> = T & { adapterPath: string }
type WebpackConfig = Parameters<NonNullable<NextConfig['webpack']>>[0]
type WebpackContext = Parameters<NonNullable<NextConfig['webpack']>>[1]
type TurbopackRules = NonNullable<NonNullable<NextConfig['turbopack']>['rules']>
type TurbopackRuleConfigCollection = TurbopackRules[string]
const MASTER_CSS_MANIFEST_RESOURCE_QUERY = new RegExp(MASTER_CSS_MANIFEST_QUERY.slice(1))
const MASTER_CSS_PROGRAM_RESOURCE_QUERY = new RegExp(MASTER_CSS_PROGRAM_QUERY.slice(1))
// Manifest and program requests of a CSS entry produce JavaScript, never CSS.
const MASTER_CSS_MODULE_RESOURCE_QUERY = new RegExp(`${MASTER_CSS_MANIFEST_RESOURCE_QUERY.source}|${MASTER_CSS_PROGRAM_RESOURCE_QUERY.source}`)
const MASTER_CSS_MODULE_IMPORT_CONTENT_PATTERN = new RegExp(`\\${MASTER_CSS_MANIFEST_QUERY}|\\${MASTER_CSS_PROGRAM_QUERY}`)
const MASTER_CSS_VIRTUAL_MANIFEST_PATH_PATTERN = createVirtualDefaultManifestModulePathPattern()
const MASTER_CSS_VIRTUAL_PROGRAM_PATH_PATTERN = createVirtualDefaultProgramModulePathPattern()
const MASTER_CSS_VIRTUAL_CLASS_HEADS_PATH_PATTERN = createVirtualClassHeadsModulePathPattern()
const MASTER_CSS_VIRTUAL_EMITTED_GLOBALS_PATH_PATTERN = createVirtualEmittedGlobalsModulePathPattern()
const MASTER_CSS_STATIC_OUTPUT_PATTERN = /[/\\]\.master[/\\]next\.css$/
const MASTER_CSS_STATIC_STYLESHEET_PATTERN = /[/\\]\.master[/\\]next-style-[^/\\]+\.css$/
const NEXT_INSTRUMENTATION_CLIENT_ID = 'private-next-instrumentation-client'
const MASTER_CSS_USER_INSTRUMENTATION_CLIENT_ID = 'private-next-master-css-user-instrumentation-client'
const NEXT_REQUIRE_INSTRUMENTATION_CLIENT_IDS = [
  '../lib/require-instrumentation-client',
  '../lib/require-instrumentation-client.js',
  'next/dist/lib/require-instrumentation-client',
  'next/dist/esm/lib/require-instrumentation-client'
]
const COMPOSED_ADAPTER_FILE = 'master-css-next-adapter.js'
const INSTRUMENTATION_CLIENT_FILE = 'master-css-next-instrumentation-client.js'
const REQUIRE_INSTRUMENTATION_CLIENT_FILE = 'master-css-next-require-instrumentation-client.cjs'
const PACKAGE_ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

function resolveAdapterPath() {
  return fileURLToPath(new URL('./adapter.js', import.meta.url))
}

function resolveComposedAdapterPath(projectDir = process.cwd()) {
  return resolve(projectDir, 'node_modules', '.master-css', COMPOSED_ADAPTER_FILE)
}

function resolveCSSManifestLoaderPath() {
  return fileURLToPath(new URL('./css-manifest-loader.js', import.meta.url))
}

function resolveCSSManifestImportLoaderPath() {
  return fileURLToPath(new URL('./css-manifest-import-loader.js', import.meta.url))
}

function resolveStylesheetLoaderPath() {
  return fileURLToPath(new URL('./stylesheet-loader.js', import.meta.url))
}

function createInstrumentationClientSource(progressive: boolean) {
  return [
    // Next reads router hooks from the module that takes the user's place.
    `export * from 'private-next-master-css-user-instrumentation-client'`,
    `import { MasterCSSRuntime } from '@master/css-runtime'`,
    ...(progressive ? [] : [`import masterCSSProgram from 'virtual:master-css-program'`]),
    `import masterCSSEmittedGlobals from 'virtual:master-css-emitted-globals'`,
    ``,
    // Progressive pages defer the engine, so the runtime program loads only if it starts.
    ...(progressive ? [`const masterCSSProgram = () => import('virtual:master-css-program').then(resolveModuleDefault)`] : []),
    `const state = (globalThis.__MASTER_CSS_NEXT_RUNTIME__ ??= {})`,
    ``,
    `async function resolveModuleDefault(module) {`,
    `    const resolvedModule = await module`,
    `    return resolvedModule?.default || resolvedModule`,
    `}`,
    ``,
    `function destroyRuntime() {`,
    `    state.runtime?.dispose()`,
    `    state.runtime = undefined`,
    `}`,
    ``,
    `function disposeRuntime() {`,
    `    state.hotRegistered = false`,
    `    state.startToken = {}`,
    `    destroyRuntime()`,
    `}`,
    ``,
    `async function startRuntime(programModule = masterCSSProgram, emittedGlobalsModule = masterCSSEmittedGlobals) {`,
    `    if (typeof document === 'undefined') return`,
    `    const startToken = {}`,
    `    state.startToken = startToken`,
    `    destroyRuntime()`,
    `    const program = typeof programModule === 'function' ? programModule : await resolveModuleDefault(programModule)`,
    `    const emittedGlobals = await resolveModuleDefault(emittedGlobalsModule)`,
    `    if (state.startToken !== startToken) return`,
    `    const startup = (state.pendingStart ?? Promise.resolve()).catch(() => {}).then(async () => {`,
    `        if (state.startToken !== startToken) return`,
    `        const nextRuntime = await MasterCSSRuntime.start({`,
    `            program,`,
    `            emittedGlobals,`,
    `            onDiagnostic: diagnostic => console.error(diagnostic)`,
    `        })`,
    `        if (state.startToken !== startToken) {`,
    `            nextRuntime.dispose()`,
    `            return`,
    `        }`,
    `        state.runtime = nextRuntime.observe()`,
    `    })`,
    `    state.pendingStart = startup`,
    `    await startup`,
    `}`,
    ``,
    `function startMasterCSSNextRuntime() {`,
    `    if (typeof document !== 'undefined') {`,
    `        void startRuntime().catch(() => {})`,
    `    }`,
    `    const hot = import.meta.turbopackHot || import.meta.webpackHot`,
    `    if (hot && !state.hotRegistered) {`,
    `        state.hotRegistered = true`,
    `        hot.accept(() => {})`,
    `        hot.accept([`,
    `            'virtual:master-css-program',`,
    `            'virtual:master-css-emitted-globals'`,
    `        ], () => {`,
    `            const nextProgramModule = import('virtual:master-css-program')`,
    `            const nextEmittedGlobalsModule = import('virtual:master-css-emitted-globals')`,
    `            void startRuntime(`,
    `                nextProgramModule,`,
    `                nextEmittedGlobalsModule`,
    `            ).catch(() => {})`,
    `        })`,
    `        hot.dispose(disposeRuntime)`,
    `    }`,
    `}`,
    ``,
    `startMasterCSSNextRuntime()`,
    ``
  ].join('\n')
}

function createBackfillInstrumentationClientSource() {
  return [
    `export * from 'private-next-master-css-user-instrumentation-client'`,
    `import { startBackfill } from '@master/css-runtime/backfill'`,
    `import classHeads from 'virtual:master-css-class-heads'`,
    ``,
    `const state = (globalThis.__MASTER_CSS_NEXT_RUNTIME__ ??= {})`,
    ``,
    `function start() {`,
    `    if (typeof document === 'undefined') return`,
    `    state.runtime?.dispose()`,
    `    state.runtime = startBackfill({`,
    `        program: () => import('virtual:master-css-program').then(module => module.default),`,
    `        classHeads,`,
    `        onDiagnostic: diagnostic => console.error(diagnostic)`,
    `    })`,
    `}`,
    ``,
    `start()`,
    ``,
    `const hot = import.meta.turbopackHot || import.meta.webpackHot`,
    `if (hot) {`,
    `    hot.accept(() => {})`,
    `    hot.accept(['virtual:master-css-program', 'virtual:master-css-class-heads'], start)`,
    `    hot.dispose(() => state.runtime?.dispose())`,
    `}`,
    ``
  ].join('\n')
}

function ensureInstrumentationClientPath(projectDir: string, { mode, backfill }: ResolvedMasterCSSNextOptions) {
  return ensureVirtualModuleFile(
    join(projectDir, 'node_modules', '.master-css', INSTRUMENTATION_CLIENT_FILE),
    backfill ? createBackfillInstrumentationClientSource() : createInstrumentationClientSource(mode === 'progressive')
  )
}

function ensureRequireInstrumentationClientPath(projectDir: string) {
  // Next's hydration entry consumes an array, while the runtime wrapper is an ESM namespace.
  return ensureVirtualModuleFile(
    join(projectDir, 'node_modules', '.master-css', REQUIRE_INSTRUMENTATION_CLIENT_FILE),
    `module.exports = [require('./${INSTRUMENTATION_CLIENT_FILE}')]\n`
  )
}

function resolveEmptyModulePath() {
  return fileURLToPath(new URL('./empty.js', import.meta.url))
}

function resolveUserInstrumentationClientPath(projectDir: string) {
  if (resolve(projectDir) === PACKAGE_ROOT) return
  const names = [
    resolve(projectDir, 'src', 'instrumentation-client'),
    resolve(projectDir, 'instrumentation-client')
  ]
  const extensions = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']
  for (const name of names) {
    for (const extension of extensions) {
      const file = `${name}${extension}`
      if (existsSync(file)) return file
    }
  }
}

function resolveStaticLoaderPath() {
  return fileURLToPath(new URL('./static-loader.js', import.meta.url))
}

function resolveStaticCSSLoaderPath() {
  return fileURLToPath(new URL('./static-css-loader.js', import.meta.url))
}

function resolveEmptyCSSPath() {
  return fileURLToPath(new URL('../empty.css', import.meta.url))
}

function createComposedAdapterSource(masterAdapterPath: string, externalAdapterPath: string, adapterOrder: string) {
  return [
    `import { createRequire } from 'node:module'`,
    `import { pathToFileURL } from 'node:url'`,
    `import { createAdapter, createComposedAdapter } from ${JSON.stringify(pathToFileURL(masterAdapterPath).href)}`,
    ``,
    `const require = createRequire(import.meta.url)`,
    `const externalAdapterPath = ${JSON.stringify(externalAdapterPath)}`,
    `const adapterOrder = ${JSON.stringify(adapterOrder)}`,
    ``,
    `async function loadExternalAdapter() {`,
    `    const resolvedAdapterPath = require.resolve(externalAdapterPath)`,
    `    return import(pathToFileURL(resolvedAdapterPath).href)`,
    `}`,
    ``,
    `export default createComposedAdapter(createAdapter(), loadExternalAdapter, { order: adapterOrder })`,
    ``
  ].join('\n')
}

function ensureComposedAdapterPath(projectDir: string, masterAdapterPath: string, externalAdapterPath: string, adapterOrder: string) {
  const composedAdapterPath = resolveComposedAdapterPath(projectDir)
  ensureVirtualModulePackageJSONPath(projectDir)
  mkdirSync(dirname(composedAdapterPath), { recursive: true })
  writeFileSync(
    composedAdapterPath,
    createComposedAdapterSource(masterAdapterPath, externalAdapterPath, adapterOrder)
  )
  return composedAdapterPath
}

/** Files that serve the Master CSS virtual module IDs, as each bundler addresses them. */
interface VirtualModulePaths {
  css: string
  manifest: string
  program: string
  classHeads: string
  emittedGlobals: string
}

function ensureVirtualManifestPath(projectDir = process.cwd()) {
  return ensureVirtualManifestModulePath(projectDir)
}

function ensureVirtualProgramPath(projectDir = process.cwd()) {
  // The program loader replaces this source, so it never runs.
  return ensureVirtualModuleFile(
    toVirtualDefaultProgramModulePath(projectDir),
    `throw new Error('[@master/css-next] ${VIRTUAL_PROGRAM_ID} requires the Master CSS program loader.')\n`
  )
}

function ensureVirtualClassHeadsPath(projectDir: string) {
  return ensureVirtualModuleFile(toVirtualClassHeadsModulePath(projectDir), toClassHeadsModule({}))
}

function ensureVirtualEmittedGlobalsPath(projectDir = process.cwd()) {
  return ensureVirtualEmittedGlobalsModulePath(projectDir)
}

function toTurbopackProjectPath(file: string, projectDir = process.cwd()) {
  const relativePath = relative(projectDir, file).replace(/\\/g, '/')
  return relativePath.startsWith('./') || relativePath.startsWith('../') ? relativePath : `./${relativePath}`
}

function toRuleArray(rule: TurbopackRuleConfigCollection | undefined) {
  return Array.isArray(rule) ? rule : rule ? [rule] : []
}

function toVirtualModuleAliases(paths: VirtualModulePaths) {
  return {
    [VIRTUAL_CSS_ID]: paths.css,
    [VIRTUAL_MANIFEST_ID]: paths.manifest,
    [VIRTUAL_PROGRAM_ID]: paths.program,
    [VIRTUAL_CLASS_HEADS_ID]: paths.classHeads,
    [VIRTUAL_EMITTED_GLOBALS_ID]: paths.emittedGlobals
  }
}

function applyMasterCSSWebpackConfig(
  config: WebpackConfig,
  cssManifestLoaderPath: string,
  stylesheetLoaderPath: string,
  virtualPaths: VirtualModulePaths,
  runtimeInstrumentationPath: string | undefined,
  projectDir: string,
  staticStatePath?: string
) {
  config.module ??= {}
  config.module.rules = composeWebpackStylesheets(config.module.rules ?? [], stylesheetLoaderPath, MASTER_CSS_MODULE_RESOURCE_QUERY, staticStatePath ? { staticStatePath } : {})
  if (staticStatePath) {
    config.watchOptions = { ...config.watchOptions, ignored: staticWatchIgnores(config.watchOptions?.ignored) }
    // Webpack can publish during the first changed module's rebuild, avoiding
    // a second compilation after the CSS entry notices the changed output.
    config.module.rules.push({
      test: /\.[mc]?[jt]sx?$/,
      exclude: /[/\\]node_modules[/\\]/,
      enforce: 'pre',
      use: [{ loader: resolveStaticLoaderPath(), options: { statePath: staticStatePath } }]
    })
  }
  config.module.rules.push({
    test: MASTER_CSS_VIRTUAL_MANIFEST_PATH_PATTERN,
    use: [
      {
        loader: cssManifestLoaderPath,
        options: {
          virtual: true,
          module: true
        }
      }
    ]
  })
  config.module.rules.push({
    test: MASTER_CSS_VIRTUAL_PROGRAM_PATH_PATTERN,
    use: [
      {
        loader: cssManifestLoaderPath,
        options: {
          virtual: true,
          program: true
        }
      }
    ]
  })
  config.module.rules.push({
    test: MASTER_CSS_VIRTUAL_CLASS_HEADS_PATH_PATTERN,
    use: [
      {
        loader: cssManifestLoaderPath,
        options: {
          virtual: true,
          classHeads: true
        }
      }
    ]
  })
  config.module.rules.push({
    test: MASTER_CSS_VIRTUAL_EMITTED_GLOBALS_PATH_PATTERN,
    use: [
      {
        loader: cssManifestLoaderPath,
        options: {
          emittedGlobals: true
        }
      }
    ]
  })
  config.module.rules.push({
    resourceQuery: MASTER_CSS_MANIFEST_RESOURCE_QUERY,
    use: [
      {
        loader: cssManifestLoaderPath,
        options: {
          module: true
        }
      }
    ]
  })
  config.module.rules.push({
    resourceQuery: MASTER_CSS_PROGRAM_RESOURCE_QUERY,
    use: [
      {
        loader: cssManifestLoaderPath,
        options: {
          program: true
        }
      }
    ]
  })
  config.resolve ??= {}
  const virtualModules = toVirtualModuleAliases(virtualPaths)
  config.plugins ??= []
  config.plugins.push(createWebpackVirtualModulesPlugin(virtualModules))
  const aliases = config.resolve.alias || {}
  const userInstrumentationAlias = aliases[NEXT_INSTRUMENTATION_CLIENT_ID]
    || resolveUserInstrumentationClientPath(projectDir)
    || resolveEmptyModulePath()
  config.resolve.alias = {
    ...aliases,
    ...virtualModules,
    ...(runtimeInstrumentationPath
      ? {
        [MASTER_CSS_USER_INSTRUMENTATION_CLIENT_ID]: userInstrumentationAlias,
        [NEXT_INSTRUMENTATION_CLIENT_ID]: runtimeInstrumentationPath,
        ...Object.fromEntries(NEXT_REQUIRE_INSTRUMENTATION_CLIENT_IDS.map((id) => [id, ensureRequireInstrumentationClientPath(projectDir)]))
      }
      : {})
  }
  return config
}

function applyMasterCSSTurbopackConfig(
  nextConfig: NextConfig,
  cssManifestLoaderPath: string,
  cssManifestImportLoaderPath: string,
  stylesheetLoaderPath: string,
  virtualPaths: VirtualModulePaths,
  projectDir: string,
  runtimeInstrumentationPath?: string,
  includeStyleRule = true
) {
  const rules = nextConfig.turbopack?.rules || {}
  const configRules = rules['*']
  const configImportSourceRules = createCSSManifestImportSourceRules(cssManifestImportLoaderPath, projectDir)
  const resolveAlias = nextConfig.turbopack?.resolveAlias || {}
  const resolvedUserInstrumentationPath = resolveUserInstrumentationClientPath(projectDir) || resolveEmptyModulePath()
  const userInstrumentationAlias = resolveAlias[NEXT_INSTRUMENTATION_CLIENT_ID]
    || toTurbopackProjectPath(resolvedUserInstrumentationPath, projectDir)
  const turbopackRuntimeInstrumentationPath = runtimeInstrumentationPath
    ? toTurbopackProjectPath(runtimeInstrumentationPath, projectDir)
    : undefined
  const masterCSSVirtualManifestRule = {
    condition: {
      path: MASTER_CSS_VIRTUAL_MANIFEST_PATH_PATTERN
    },
    loaders: [
      {
        loader: cssManifestLoaderPath,
        options: {
          virtual: true,
          module: true
        }
      }
    ],
    type: 'ecmascript' as const
  }
  const masterCSSVirtualProgramRule = {
    condition: {
      path: MASTER_CSS_VIRTUAL_PROGRAM_PATH_PATTERN
    },
    loaders: [
      {
        loader: cssManifestLoaderPath,
        options: {
          virtual: true,
          program: true
        }
      }
    ],
    type: 'ecmascript' as const
  }
  const masterCSSClassHeadsRule = {
    condition: {
      path: MASTER_CSS_VIRTUAL_CLASS_HEADS_PATH_PATTERN
    },
    loaders: [
      {
        loader: cssManifestLoaderPath,
        options: {
          virtual: true,
          classHeads: true
        }
      }
    ],
    type: 'ecmascript' as const
  }
  const masterCSSEmittedGlobalsRule = {
    condition: {
      path: MASTER_CSS_VIRTUAL_EMITTED_GLOBALS_PATH_PATTERN
    },
    loaders: [
      {
        loader: cssManifestLoaderPath,
        options: {
          emittedGlobals: true
        }
      }
    ],
    type: 'ecmascript' as const
  }
  const masterCSSManifestRule = {
    condition: {
      all: [
        { path: /\.css$/ },
        { query: MASTER_CSS_MANIFEST_RESOURCE_QUERY }
      ]
    },
    loaders: [
      {
        loader: cssManifestLoaderPath,
        options: {
          module: true
        }
      }
    ],
    type: 'ecmascript' as const
  }
  const masterCSSProgramRule = {
    condition: {
      all: [
        { path: /\.css$/ },
        { query: MASTER_CSS_PROGRAM_RESOURCE_QUERY }
      ]
    },
    loaders: [
      {
        loader: cssManifestLoaderPath,
        options: {
          program: true
        }
      }
    ],
    type: 'ecmascript' as const
  }
  const publishedStylesheetMapRule = {
    condition: { all: [
      { path: NEXT_STYLESHEET_ASSET_PATTERN },
      { not: { query: MASTER_CSS_MODULE_RESOURCE_QUERY } }
    ] },
    loaders: [fileURLToPath(new URL('./stylesheet-map-loader.js', import.meta.url))],
    type: 'css' as const
  }
  const masterCSSStyleRule = {
    condition: {
      all: [
        { path: /\.(css|scss|sass)$/ },
        { not: { path: /\.module\.(css|scss|sass)$/ } },
        { not: { path: NEXT_STYLESHEET_ASSET_PATTERN } },
        { not: { query: MASTER_CSS_MODULE_RESOURCE_QUERY } }
      ]
    },
    loaders: [{ loader: stylesheetLoaderPath, options: { sassOptions: nextConfig.sassOptions ?? {} } }],
    type: 'css' as const
  }
  const cssModuleRule = {
    ...masterCSSStyleRule,
    // Preserve Next's inferred Module type. An explicit css-module type also
    // retypes its internal CSS asset and Turbopack cannot process that wrapper.
    type: undefined,
    condition: { all: [
      { path: /\.module\.(css|scss|sass)$/ },
      { not: { path: NEXT_STYLESHEET_ASSET_PATTERN } },
      { not: { query: MASTER_CSS_MODULE_RESOURCE_QUERY } }
    ] }
  }
  return {
    ...nextConfig.turbopack,
    resolveAlias: {
      ...resolveAlias,
      ...toVirtualModuleAliases(virtualPaths),
      ...(turbopackRuntimeInstrumentationPath
        ? {
          [MASTER_CSS_USER_INSTRUMENTATION_CLIENT_ID]: userInstrumentationAlias,
          [NEXT_INSTRUMENTATION_CLIENT_ID]: turbopackRuntimeInstrumentationPath,
          ...Object.fromEntries(NEXT_REQUIRE_INSTRUMENTATION_CLIENT_IDS.map((id) => [id, toTurbopackProjectPath(ensureRequireInstrumentationClientPath(projectDir), projectDir)]))
        }
        : {})
    },
    rules: {
      ...rules,
      ...Object.fromEntries(configImportSourceRules.map(([glob, rule]) => [
        glob,
        [
          rule,
          ...toRuleArray(rules[glob])
        ]
      ])),
      '*': [
        masterCSSVirtualManifestRule,
        masterCSSVirtualProgramRule,
        masterCSSClassHeadsRule,
        masterCSSEmittedGlobalsRule,
        masterCSSManifestRule,
        masterCSSProgramRule,
        publishedStylesheetMapRule,
        ...(includeStyleRule ? [masterCSSStyleRule, cssModuleRule] : []),
        ...toRuleArray(configRules)
      ]
    } satisfies TurbopackRules
  }
}

function createCSSManifestImportSourceRules(cssManifestImportLoaderPath: string, projectDir: string) {
  const loader = {
    loader: cssManifestImportLoaderPath,
    options: {
      projectDir
    }
  }
  const sourceRules = [
    ['*.js', 'ecmascript'],
    ['*.cjs', 'ecmascript'],
    ['*.ts', 'typescript']
  ] as const
  return sourceRules.map(([glob, type]) => [glob, {
    condition: {
      all: [
        { not: 'foreign' as const },
        { content: MASTER_CSS_MODULE_IMPORT_CONTENT_PATTERN }
      ]
    },
    type,
    loaders: [loader]
  }] as const)
}

function applyMasterCSSStaticTurbopackConfig(
  nextConfig: NextConfig,
  cssManifestLoaderPath: string,
  cssManifestImportLoaderPath: string,
  stylesheetLoaderPath: string,
  staticCSSLoaderPath: string,
  virtualPaths: VirtualModulePaths,
  projectDir: string,
  statePath: string,
  runtimeInstrumentationPath: string | undefined
) {
  const turbopackConfig = applyMasterCSSTurbopackConfig(nextConfig, cssManifestLoaderPath, cssManifestImportLoaderPath, stylesheetLoaderPath, virtualPaths, projectDir, runtimeInstrumentationPath, false)
  const rules = turbopackConfig.rules || {}
  const starRules = toRuleArray(rules['*'])
  const cssImportRule = {
    condition: {
      all: [
        { not: 'foreign' as const },
        { path: /\.(css|scss|sass)$/ },
        { content: createManifestEntryPattern() },
        { not: { query: MASTER_CSS_MODULE_RESOURCE_QUERY } }
      ]
    },
    loaders: [
      {
        loader: staticCSSLoaderPath,
        options: {
          statePath,
          sassOptions: nextConfig.sassOptions ?? {}
        }
      }
    ],
    type: 'css' as const
  }
  // A direct generated CSS import has no source stylesheet loader to own the
  // inventory. Let that CSS module watch and refresh it.
  const generatedCSSRule = {
    condition: { all: [{ not: 'foreign' as const }, { path: MASTER_CSS_STATIC_OUTPUT_PATTERN }] },
    loaders: [{ loader: staticCSSLoaderPath, options: { statePath } }],
    type: 'css' as const
  }
  // Static publication owns entry stylesheets, but local styles still need
  // directive lowering and project theme resources before Next emits CSS.
  const localStyleRule = {
    condition: {
      all: [
        { path: /\.(css|scss|sass)$/ },
        { not: { path: /\.module\.(css|scss|sass)$/ } },
        { not: { content: createManifestEntryPattern() } },
        { not: { path: MASTER_CSS_STATIC_OUTPUT_PATTERN } },
        { not: { path: MASTER_CSS_STATIC_STYLESHEET_PATTERN } },
        { not: { path: NEXT_STYLESHEET_ASSET_PATTERN } },
        { not: { query: MASTER_CSS_MODULE_RESOURCE_QUERY } }
      ]
    },
    loaders: [{ loader: stylesheetLoaderPath, options: { sassOptions: nextConfig.sassOptions ?? {} } }],
    type: 'css' as const
  }
  const localModuleRule = {
    ...localStyleRule,
    type: undefined,
    condition: { all: [
      { path: /\.module\.(css|scss|sass)$/ },
      { not: { content: createManifestEntryPattern() } },
      { not: { query: MASTER_CSS_MODULE_RESOURCE_QUERY } }
    ] }
  }
  return {
    ...turbopackConfig,
    rules: {
      ...rules,
      '*': [
        generatedCSSRule,
        cssImportRule,
        localStyleRule,
        localModuleRule,
        ...starRules
      ]
    } satisfies TurbopackRules
  }
}

function createNextConfigWithCSSManifestLoader<T extends NextConfig>(
  nextConfig: T,
  cssManifestLoaderPath: string,
  cssManifestImportLoaderPath: string,
  stylesheetLoaderPath: string,
  webpackVirtualPaths: VirtualModulePaths,
  turbopackVirtualPaths: VirtualModulePaths,
  projectDir: string,
  runtimeInstrumentationPath?: string,
  staticStatePath?: string
) {
  const userWebpack = nextConfig.webpack
  return {
    ...nextConfig,
    turbopack: applyMasterCSSTurbopackConfig(nextConfig, cssManifestLoaderPath, cssManifestImportLoaderPath, stylesheetLoaderPath, turbopackVirtualPaths, projectDir, runtimeInstrumentationPath),
    webpack(config: WebpackConfig, context: WebpackContext) {
      const resolvedConfig = userWebpack ? userWebpack(config, context) || config : config
      return applyMasterCSSWebpackConfig(resolvedConfig, cssManifestLoaderPath, stylesheetLoaderPath, webpackVirtualPaths, runtimeInstrumentationPath, projectDir, staticStatePath)
    }
  } as T
}

export function withMasterCSS<T extends NextConfig>(
  nextConfig: T,
  options: MasterCSSNextOptions & ({ enabled: false } | { mode: 'runtime' })
): T
export function withMasterCSS<T extends NextConfig>(nextConfig: T, options: MasterCSSNextOptions & { mode: 'progressive' | 'prerender' | 'pre-render' }): WithAdapterPath<T>
export function withMasterCSS<T extends NextConfig>(nextConfig: T, options: MasterCSSNextOptions & { mode: 'static' }): Promise<T>
export function withMasterCSS<T extends NextConfig>(nextConfig?: T, options?: MasterCSSNextOptions & { mode?: 'static' }): Promise<T>
export function withMasterCSS<T extends NextConfig>(nextConfig?: T, options?: MasterCSSNextOptions): T | WithAdapterPath<T> | Promise<T>
export function withMasterCSS<T extends NextConfig>(nextConfig: T = {} as T, options: MasterCSSNextOptions = {}): T | WithAdapterPath<T> | Promise<T> {
  const projectDir = process.cwd()
  const resolvedOptions = resolveOptions(options)
  if (!resolvedOptions.enabled) return nextConfig
  // Turbopack snapshots parent directories before loaders execute. Reserve the
  // publication root now so a first build can resolve later generated CSS.
  mkdirSync(join(projectDir, '.master/stylesheets'), { recursive: true })
  const cssManifestLoaderPath = resolveCSSManifestLoaderPath()
  const cssManifestImportLoaderPath = resolveCSSManifestImportLoaderPath()
  const stylesheetLoaderPath = resolveStylesheetLoaderPath()
  const virtualManifestPath = ensureVirtualManifestPath(projectDir)
  const virtualProgramPath = ensureVirtualProgramPath(projectDir)
  const virtualClassHeadsPath = ensureVirtualClassHeadsPath(projectDir)
  const virtualEmittedGlobalsPath = ensureVirtualEmittedGlobalsPath(projectDir)
  const toVirtualPaths = (css: string, toPath: (file: string) => string = file => file): VirtualModulePaths => ({
    css,
    manifest: toPath(virtualManifestPath),
    program: toPath(virtualProgramPath),
    classHeads: toPath(virtualClassHeadsPath),
    emittedGlobals: toPath(virtualEmittedGlobalsPath)
  })
  const toProjectPath = (file: string) => toTurbopackProjectPath(file, projectDir)
  const runtimeInstrumentationPath = resolvedOptions.injectRuntime || resolvedOptions.backfill
    ? ensureInstrumentationClientPath(projectDir, resolvedOptions)
    : undefined
  registerOptions(options)

  if (resolvedOptions.mode === 'static') {
    return prepareNextStatic(options, {
      projectDir,
      distDir: nextConfig.distDir,
      watch: process.env.NODE_ENV === 'development'
    }).then((setup) => {
      if (!setup) return nextConfig
      const outputPath = resolveStaticOutputPath(setup.projectDir)
      const statePath = resolveStaticStatePath(outputPath)
      const turbopackVirtualPaths = toVirtualPaths(toTurbopackProjectPath(outputPath, setup.projectDir), toProjectPath)
      const configured = createNextConfigWithCSSManifestLoader(
        nextConfig, cssManifestLoaderPath, cssManifestImportLoaderPath, stylesheetLoaderPath,
        toVirtualPaths(outputPath), turbopackVirtualPaths, setup.projectDir,
        runtimeInstrumentationPath, statePath
      )
      return {
        ...configured,
        turbopack: applyMasterCSSStaticTurbopackConfig(
          nextConfig,
          cssManifestLoaderPath,
          cssManifestImportLoaderPath,
          stylesheetLoaderPath,
          resolveStaticCSSLoaderPath(),
          turbopackVirtualPaths,
          setup.projectDir,
          statePath,
          runtimeInstrumentationPath
        )
      } as T
    })
  }

  const nextConfigWithCSSManifestLoader = createNextConfigWithCSSManifestLoader(
    nextConfig,
    cssManifestLoaderPath,
    cssManifestImportLoaderPath,
    stylesheetLoaderPath,
    toVirtualPaths(resolveEmptyCSSPath()),
    toVirtualPaths(resolveEmptyCSSPath(), toProjectPath),
    projectDir,
    runtimeInstrumentationPath
  )

  const adapterPath = resolveAdapterPath()
  const composedAdapterPath = resolveComposedAdapterPath(projectDir)
  const configuredAdapterPath = nextConfig.adapterPath
  const externalAdapterPath = configuredAdapterPath && configuredAdapterPath !== adapterPath && configuredAdapterPath !== composedAdapterPath
    ? configuredAdapterPath
    : process.env.NEXT_ADAPTER_PATH && process.env.NEXT_ADAPTER_PATH !== adapterPath && process.env.NEXT_ADAPTER_PATH !== composedAdapterPath
      ? process.env.NEXT_ADAPTER_PATH
      : undefined
  const nextAdapterPath = configuredAdapterPath === composedAdapterPath
    ? configuredAdapterPath
    : externalAdapterPath
      ? ensureComposedAdapterPath(projectDir, adapterPath, externalAdapterPath, resolvedOptions.adapterOrder)
      : adapterPath

  return {
    ...nextConfigWithCSSManifestLoader,
    adapterPath: nextAdapterPath
  } as WithAdapterPath<T>
}

export type { MasterCSSNextOptions } from './options'
export default withMasterCSS
