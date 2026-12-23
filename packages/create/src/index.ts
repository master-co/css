import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { AGENT_RULES_BLOCK, CANONICAL_ESLINT_CONFIG, MASTER_CSS_PACKAGES, MASTER_CSS_VERSION } from './constants'
import type { MasterCSSRenderingMode } from '@master/css-schema/integration'
import { resolveRenderingMode } from './modes'
import {
  addAngularRuntimeSetup,
  addMasterCSSAstroIntegration,
  addMasterCSSEslintConfig,
  addMasterCSSImportToPreprocessorStylesheet,
  addMasterCSSImportToStylesheet,
  addMasterCSSNextConfig,
  addMasterCSSNuxtModule,
  addMasterCSSRsbuildPlugin,
  addMasterCSSRspackPlugin,
  addMasterCSSStaticVitePlugin,
  addMasterCSSTanStackStartVitePlugin,
  addMasterCSSVitePlugin,
  addMasterCSSWebpackPlugin,
  addReactRouterRootCSSImport,
  addTanStackStartRootCSSImport,
  addLitShadowRuntime,
  addLitShadowStylesheet,
  addGeneratedStylesheetImport,
  addViteClientTypes,
  createAstroConfig,
  createMasterCSSStylesheet,
  createNextConfig,
  createNuxtConfig,
  createRsbuildConfig,
  createRspackConfig,
  createStaticViteConfig,
  createViteConfig,
  createWebpackConfig
} from './transforms'
import { FRAMEWORKS, PACKAGE_MANAGERS } from './choices'
import { ManualSetupStep } from './config-source'


export type MasterCSSSetupFramework = typeof FRAMEWORKS[number]
export type MasterCSSSetupFrameworkOption = MasterCSSSetupFramework | 'auto'
export type MasterCSSSetupPackageManager = typeof PACKAGE_MANAGERS[number]
export type MasterCSSSetupFileAction = 'create' | 'update' | 'skip'
export interface MasterCSSSetupOptions {
  root?: string
  framework?: MasterCSSSetupFrameworkOption
  eslint?: boolean
  mcp?: boolean
  ai?: boolean
  minimal?: boolean
  install?: MasterCSSSetupPackageManager | false
  yes?: boolean
  packageTag?: string
  mode?: MasterCSSRenderingMode
}

export interface MasterCSSSetupDependency {
  name: string
  version: string
  dev: boolean
}

export interface MasterCSSSetupFilePrecondition {
  exists: boolean
  digest: string | null
}

export interface MasterCSSSetupFileChange {
  path: string
  action: MasterCSSSetupFileAction
  content?: string
  reason: string
  precondition: MasterCSSSetupFilePrecondition
}

export interface MasterCSSSetupCommand {
  executable: string
  args: readonly string[]
  reason: string
}

export interface MasterCSSSetupPlan {
  version: 1
  root: string
  framework: MasterCSSSetupFramework
  packageManager: MasterCSSSetupPackageManager
  packageJSONPrecondition: MasterCSSSetupFilePrecondition
  dependencies: readonly MasterCSSSetupDependency[]
  files: readonly MasterCSSSetupFileChange[]
  commands: readonly MasterCSSSetupCommand[]
  warnings: readonly string[]
  mode?: MasterCSSRenderingMode
  summary: {
    dependencies: number
    filesToCreate: number
    filesToUpdate: number
    commands: number
    warnings: number
  }
}

interface PackageJSON {
  packageManager?: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  scripts?: Record<string, string>
}

const lockfiles: Record<MasterCSSSetupPackageManager, string[]> = {
  pnpm: ['pnpm-lock.yaml'],
  npm: ['package-lock.json'],
  yarn: ['yarn.lock'],
  bun: ['bun.lock', 'bun.lockb']
}

export function planMasterCSSSetup(options: MasterCSSSetupOptions = {}): MasterCSSSetupPlan {
  const root = resolve(options.root || process.cwd())
  const packageJSON = readPackageJSON(root)
  const packageManager = resolvePackageManager(root, packageJSON, options.install || undefined)
  const framework = resolveFramework(root, packageJSON, options.framework || 'auto')
  const mode = resolveRenderingMode(options.mode)
  assertFrameworkSupportsMode(framework, mode)
  const version = options.packageTag || MASTER_CSS_VERSION
  const eslint = resolveRecommendedOption(options.eslint, options.minimal)
  const mcp = resolveRecommendedOption(options.mcp, options.minimal)
  const ai = resolveRecommendedOption(options.ai, options.minimal)
  const dependencies: MasterCSSSetupDependency[] = []
  const files: MasterCSSSetupFileChange[] = []
  const commands: MasterCSSSetupCommand[] = []
  const warnings: string[] = []
  manualSteps = warnings

  if (framework === 'svelte') {
    commands.push({
      executable: packageManager === 'pnpm'
        ? 'pnpm'
        : packageManager === 'yarn'
          ? 'yarn'
          : packageManager === 'bun'
            ? 'bunx'
            : 'npx',
      args: packageManager === 'pnpm' || packageManager === 'yarn'
        ? ['dlx', 'sv', 'add', '@master/css-svelte-addon']
        : ['sv', 'add', '@master/css-svelte-addon'],
      reason: 'SvelteKit file setup is delegated to the official Svelte CLI add-on.'
    })
  } else {
    for (const dependency of dependenciesForFramework(framework, version, mode)) {
      pushDependency(dependencies, dependency.name, dependency.dev, dependency.version)
    }
    files.push(...filesForFramework(root, framework, warnings, mode))
  }

  if ((framework === 'angular' || framework === 'none') && (!mode || mode === 'static')) {
    commands.push({ executable: 'npx', args: ['master-css', 'generate', '--output', 'src/master.generated.css'], reason: 'Generate static CSS before the application build. Add --watch in a separate terminal during development.' })
    warnings.push('Run the proposed CSS generation command after installation and before the application build; it does not run automatically.')
  }

  if (eslint) {
    pushDependency(dependencies, MASTER_CSS_PACKAGES.eslintConfig, true, version)
    pushDependency(dependencies, 'eslint', true, '^9.0.0 || ^10.0.0')
    // ESLint loads the first config it finds in this order, so a new
    // eslint.config.js would silently replace an existing .mjs or .ts config.
    const eslintConfigPath = findExistingPath(root, ESLINT_CONFIG_FILES)
    if (eslintConfigPath && /\.c[jt]s$/.test(eslintConfigPath)) {
      warnings.push(`${eslintConfigPath} is a CommonJS ESLint config, which setup does not edit. Add the Master CSS recommended config to it manually; see ${CODE_LINTING_GUIDE}.`)
    } else {
      const path = eslintConfigPath ?? 'eslint.config.js'
      const file = planTextFile(root, path, addMasterCSSEslintConfig, CANONICAL_ESLINT_CONFIG, 'Add the Master CSS recommended ESLint flat config.')
      files.push(file)
      const content = file.content ?? readFileSync(join(root, path), 'utf8')
      warnings.push(...eslintParserWarnings(path, content, framework, packageJSON))
    }
  }

  if (mcp) {
    pushDependency(dependencies, MASTER_CSS_PACKAGES.mcp, true, version)
    commands.push({
      executable: 'npx',
      args: ['-y', `@master/css-mcp@${version}`, '--root', root],
      reason: 'Use this stdio command when registering the Master CSS MCP server in an MCP client.'
    })
  }

  if (ai) {
    files.push(planTextFile(root, 'AGENTS.md', appendAgentRules, AGENT_RULES_BLOCK, 'Add Master CSS instructions for local coding agents.'))
    commands.push({ executable: 'npx', args: ['skills', 'add', 'master-co/css', '--skill', 'master-css'], reason: 'Install the official Master CSS skill for your chosen coding agent. This command is guidance only and is not run by setup; verify skill compatibility with the installed Master CSS version.' })
  }

  if (!existsSync(join(root, 'package.json'))) {
    warnings.push('No package.json was found. Dependency changes will be skipped until a package.json exists.')
  }

  if (framework === 'none') {
    warnings.push('No supported framework was detected. The plan adds base Master CSS packages and a standalone stylesheet entry only.')
  }

  return {
    version: 1,
    root,
    framework,
    packageManager,
    packageJSONPrecondition: createFilePrecondition(join(root, 'package.json')),
    dependencies,
    files,
    commands,
    warnings,
    ...(mode ? { mode } : {}),
    summary: {
      dependencies: dependencies.length,
      filesToCreate: files.filter((file) => file.action === 'create').length,
      filesToUpdate: files.filter((file) => file.action === 'update').length,
      commands: commands.length,
      warnings: warnings.length
    }
  }
}

export function applyMasterCSSSetupPlan(plan: MasterCSSSetupPlan, options: MasterCSSSetupOptions = {}) {
  assertPlanPreconditions(plan)
  applyDependencyChanges(plan.root, plan.dependencies)
  for (const file of plan.files) {
    if (file.action === 'skip' || file.content === undefined) continue
    const filePath = join(plan.root, file.path)
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, file.content, 'utf8')
  }

  const install = options.install === false ? false : options.install || (options.yes ? plan.packageManager : undefined)
  if (install) {
    const result = spawnSync(install, ['install'], {
      cwd: plan.root,
      stdio: 'inherit',
      shell: process.platform === 'win32'
    })
    // A command that did not start, or was killed, has no exit code.
    if (result.error) throw new Error(`${install} install could not run: ${result.error.message}`)
    if (result.status !== 0) {
      throw new Error(`${install} install failed with ${result.signal ? `signal ${result.signal}` : `exit code ${result.status}`}`)
    }
  }
}

function filesForFramework(root: string, framework: MasterCSSSetupFramework, warnings: string[], mode?: MasterCSSRenderingMode): MasterCSSSetupFileChange[] {
  switch (framework) {
    case 'vite':
      return [
        planTextFile(root, firstExistingPath(root, VITE_CONFIG_FILES, 'vite.config.js'), (content) => addMasterCSSVitePlugin(content, mode), createViteConfig(mode), 'Register the Master CSS Vite plugin.'),
        planTextFile(root, firstExistingPath(root, ['src/style.css', 'src/index.css', 'src/main.css'], 'src/style.css'), addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the project CSS entry.')
      ]
    case 'react':
      return [
        planTextFile(root, firstExistingPath(root, VITE_CONFIG_FILES, 'vite.config.js'), (content) => addMasterCSSVitePlugin(content, mode), createViteConfig(mode), 'Register the Master CSS Vite plugin.'),
        planTextFile(root, firstExistingPath(root, ['src/index.css', 'src/style.css'], 'src/index.css'), addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the React project CSS entry.')
      ]
    case 'react-router': {
      const files: MasterCSSSetupFileChange[] = [
        planTextFile(root, firstExistingPath(root, VITE_CONFIG_FILES, 'vite.config.ts'), (content) => addMasterCSSVitePlugin(content, mode), createViteConfig(mode), 'Register the Master CSS Vite plugin.'),
        planTextFile(root, 'app/app.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the React Router app stylesheet entry.')
      ]
      const rootEntryPath = findExistingPath(root, ['app/root.tsx', 'app/root.jsx', 'app/root.ts', 'app/root.js'])
      if (rootEntryPath) {
        files.push(planTextFile(root, rootEntryPath, addReactRouterRootCSSImport, '', 'Import the React Router app stylesheet from the root route.'))
      } else {
        warnings.push('No app/root.tsx, app/root.jsx, app/root.ts, or app/root.js file was found. Import ./app.css from the React Router root route manually after setup.')
      }
      return files
    }
    case 'tanstack-start': {
      const pluginMode = mode ?? 'static'
      const files: MasterCSSSetupFileChange[] = [
        planTextFile(root, firstExistingPath(root, VITE_CONFIG_FILES, 'vite.config.ts'), (content) => addMasterCSSTanStackStartVitePlugin(content, pluginMode), createViteConfig(pluginMode), `Register the Master CSS Vite plugin in ${pluginMode} mode.`),
        planTextFile(root, 'src/styles/app.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the TanStack Start stylesheet entry.')
      ]
      const rootEntryPath = findExistingPath(root, ['src/routes/__root.tsx', 'src/routes/__root.jsx', 'src/routes/__root.ts', 'src/routes/__root.js'])
      if (rootEntryPath) {
        files.push(planTextFile(root, rootEntryPath, addTanStackStartRootCSSImport, '', 'Import the TanStack Start stylesheet from the root route.'))
      } else {
        warnings.push('No src/routes/__root.tsx, src/routes/__root.jsx, src/routes/__root.ts, or src/routes/__root.js file was found. Import ../styles/app.css from the TanStack Start root route manually after setup.')
      }
      return files
    }
    case 'vue':
      return [
        planTextFile(root, firstExistingPath(root, VITE_CONFIG_FILES, 'vite.config.ts'), (content) => addMasterCSSVitePlugin(content, mode), createViteConfig(mode), 'Register the Master CSS Vite plugin.'),
        planTextFile(root, firstExistingPath(root, ['src/assets/main.css', 'src/style.css', 'src/main.css'], 'src/assets/main.css'), addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the Vue project CSS entry.')
      ]
    case 'nextjs':
      return [
        planTextFile(root, firstExistingPath(root, NEXT_CONFIG_FILES, 'next.config.js'), (content) => addMasterCSSNextConfig(content, mode), createNextConfig(mode), 'Register the Master CSS Next.js adapter.'),
        planTextFile(root, nextGlobalStylesheet(root), addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the Next.js global stylesheet entry.')
      ]
    case 'nuxt':
      return [
        planTextFile(root, firstExistingPath(root, NUXT_CONFIG_FILES, 'nuxt.config.ts'), (content) => addMasterCSSNuxtModule(content, mode), createNuxtConfig(mode), 'Register the Master CSS Nuxt module.'),
        planTextFile(root, 'assets/css/master.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create the Nuxt CSS entry referenced by nuxt.config.')
      ]
    case 'astro':
      return [
        planTextFile(root, firstExistingPath(root, ASTRO_CONFIG_FILES, 'astro.config.mjs'), (content) => addMasterCSSAstroIntegration(content, mode), createAstroConfig(mode), 'Register the Master CSS Astro integration.'),
        planTextFile(root, 'src/styles/global.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create the Astro project CSS entry.')
      ]
    case 'laravel': {
      const viteConfigPath = findExistingPath(root, VITE_CONFIG_FILES)
      const files: MasterCSSSetupFileChange[] = [
        planTextFile(root, 'resources/css/app.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the Laravel Vite CSS entry.')
      ]
      if (viteConfigPath) {
        files.unshift(planTextFile(root, viteConfigPath, addMasterCSSStaticVitePlugin, createStaticViteConfig(), 'Register the Master CSS Vite plugin in static mode.'))
      } else {
        warnings.push('No Vite config was found. Add @master/css-vite to the Laravel Vite config manually after setup.')
      }
      return files
    }
    case 'lit': {
      const files = [
        planTextFile(root, firstExistingPath(root, VITE_CONFIG_FILES, 'vite.config.ts'), (content) => addMasterCSSVitePlugin(content, mode), createViteConfig(mode), 'Register the Master CSS Vite plugin.'),
        planTextFile(root, 'src/index.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the Lit project CSS entry.'),
        planTextFile(root, 'src/vite-env.d.ts', addViteClientTypes, `/// <reference types="vite/client" />
/// <reference types="@master/css/client" />
`, 'Add Vite and Master CSS integration client types.')
      ]
      const elementPath = findExistingPath(root, ['src/my-element.ts', 'src/my-element.js'])
      if (elementPath) {
        files.push(planTextFile(root, elementPath, mode === 'runtime' || mode === 'progressive' ? (content) => addLitShadowRuntime(content, elementPath) : addLitShadowStylesheet, '', mode === 'runtime' || mode === 'progressive' ? 'Initialize Master CSS Runtime for the Lit shadow root.' : 'Include generated CSS in the Lit shadow root.'))
      } else {
        warnings.push('No standard src/my-element.ts or src/my-element.js file was found. Add the selected mode’s CSS or runtime to each Lit shadow root using the Lit installation guide.')
      }
      return files
    }
    case 'angular': {
      const stylesheet = angularGlobalStylesheet(root)
      if (!mode || mode === 'static') return [
        planTextFile(root, 'master.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create the CLI source entry.'),
        planTextFile(root, stylesheet, (content) => addGeneratedStylesheetImport(content, stylesheet), addGeneratedStylesheetImport(''), 'Import the generated static CSS from Angular’s global stylesheet.')
      ]
      const files = [
        planTextFile(root, stylesheet, stylesheet.endsWith('.css') ? addMasterCSSImportToStylesheet : addMasterCSSImportToPreprocessorStylesheet, createMasterCSSStylesheet(), 'Create or update the Angular global stylesheet entry.')
      ]
      const mainPath = findExistingPath(root, ['src/main.ts'])
      if (mainPath) {
        files.unshift(planTextFile(root, mainPath, addAngularRuntimeSetup, '', 'Initialize Master CSS Runtime in the Angular browser entry.'))
      } else {
        warnings.push('No src/main.ts file was found. Initialize MasterCSSRuntime manually in the Angular browser entry after setup.')
      }
      return files
    }
    case 'rspack':
      return [
        planTextFile(root, firstExistingPath(root, RSPACK_CONFIG_FILES, 'rspack.config.mjs'), (content) => addMasterCSSRspackPlugin(content, mode), createRspackConfig(mode), 'Register the Master CSS Webpack-compatible plugin in the Rspack config.'),
        planTextFile(root, 'src/index.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the project CSS entry for Rspack.')
      ]
    case 'rsbuild':
      return [
        planTextFile(root, firstExistingPath(root, RSBUILD_CONFIG_FILES, 'rsbuild.config.ts'), (content) => addMasterCSSRsbuildPlugin(content, mode), createRsbuildConfig(mode), 'Register the Master CSS Webpack-compatible plugin through Rsbuild tools.rspack.'),
        planTextFile(root, 'src/index.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the project CSS entry for Rsbuild.')
      ]
    case 'webpack':
      return [
        planTextFile(root, firstExistingPath(root, WEBPACK_CONFIG_FILES, 'webpack.config.mjs'), (content) => addMasterCSSWebpackPlugin(content, mode), createWebpackConfig(mode), 'Register the Master CSS Webpack plugin.'),
        planTextFile(root, 'src/index.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create or update the project CSS entry for Webpack.')
      ]
    case 'none':
    default:
      return [
        planTextFile(root, 'master.css', addMasterCSSImportToStylesheet, createMasterCSSStylesheet(), 'Create a standalone Master CSS source entry; link the generated src/master.generated.css in your application.')
      ]
  }
}

function assertFrameworkSupportsMode(framework: MasterCSSSetupFramework, mode: MasterCSSRenderingMode | undefined) {
  if (!mode) return
  if (framework === 'laravel') {
    if (mode === 'static') return
    throw new Error(`--mode ${mode} is not supported for laravel. The Laravel installer only supports --mode static.`)
  }
  if (framework === 'angular' || framework === 'none') {
    if (mode === 'static' || mode === 'runtime') return
    throw new Error(`--mode ${mode} is not supported for ${framework}. Use static or runtime.`)
  }
  if (framework === 'svelte') {
    throw new Error(`--mode is not supported for ${framework}. Supported frameworks: vite, react, react-router, tanstack-start, vue, nextjs, nuxt, astro, webpack, rspack, rsbuild, laravel, lit.`)
  }
}

function dependenciesForFramework(framework: MasterCSSSetupFramework, version: string, mode?: MasterCSSRenderingMode): MasterCSSSetupDependency[] {
  const dependencies: MasterCSSSetupDependency[] = [{ name: MASTER_CSS_PACKAGES.css, version, dev: false }]
  if (framework === 'vite' || framework === 'react' || framework === 'react-router' || framework === 'tanstack-start' || framework === 'vue' || framework === 'laravel' || framework === 'lit') dependencies.push({ name: MASTER_CSS_PACKAGES.vite, version, dev: false })
  if (framework === 'nextjs') dependencies.push({ name: MASTER_CSS_PACKAGES.next, version, dev: false })
  if (framework === 'nuxt') dependencies.push({ name: MASTER_CSS_PACKAGES.nuxt, version, dev: false })
  if (framework === 'astro') dependencies.push({ name: MASTER_CSS_PACKAGES.astro, version, dev: false })
  if (framework === 'webpack' || framework === 'rspack' || framework === 'rsbuild') dependencies.push({ name: MASTER_CSS_PACKAGES.webpack, version, dev: false })
  if ((framework === 'none' || framework === 'lit' || framework === 'angular') && (mode === 'runtime' || mode === 'progressive')) dependencies.push({ name: MASTER_CSS_PACKAGES.runtime, version, dev: false })
  if ((framework === 'none' || framework === 'angular') && (!mode || mode === 'static')) dependencies.push({ name: MASTER_CSS_PACKAGES.cli, version, dev: true })
  return dependencies
}

// Warnings of the plan being built; planning is synchronous.
let manualSteps: string[] | undefined

function planTextFile(
  root: string,
  path: string,
  transform: (content: string) => string,
  createContent: string,
  reason: string
): MasterCSSSetupFileChange {
  const filePath = join(root, path)
  if (!existsSync(filePath)) {
    return {
      path,
      action: 'create',
      content: createContent,
      reason,
      precondition: createFilePrecondition(filePath)
    }
  }
  const content = readFileSync(filePath, 'utf8')
  let nextContent: string
  try {
    nextContent = transform(content)
  } catch (error) {
    // Leave a config setup cannot edit safely unchanged and tell the user what to add.
    if (!(error instanceof ManualSetupStep)) throw error
    manualSteps?.push(`${path}: ${error.message}`)
    return { path, action: 'skip', reason, precondition: createFilePrecondition(filePath) }
  }
  return {
    path,
    action: nextContent === content ? 'skip' : 'update',
    ...(nextContent === content ? {} : { content: nextContent }),
    reason,
    precondition: createFilePrecondition(filePath)
  }
}

function applyDependencyChanges(root: string, dependencies: readonly MasterCSSSetupDependency[]) {
  if (!dependencies.length) return
  const packageJSONPath = join(root, 'package.json')
  if (!existsSync(packageJSONPath)) return
  const source = readFileSync(packageJSONPath, 'utf8')
  const packageJSON = parsePackageJSON(source)

  let changed = false
  for (const dependency of dependencies) {
    if (packageJSON.dependencies?.[dependency.name] || packageJSON.devDependencies?.[dependency.name]) continue
    const target = (packageJSON[dependency.dev ? 'devDependencies' : 'dependencies'] ||= {})
    target[dependency.name] = dependency.version
    changed = true
  }

  // Keep the indentation the project's own package manager keeps.
  const indent = /^\s*\{\r?\n([ \t]+)"/.exec(source.replace(/^\uFEFF/, ''))?.[1] ?? 2
  if (changed) writeFileSync(packageJSONPath, `${JSON.stringify(packageJSON, null, indent)}\n`, 'utf8')
}

function pushDependency(dependencies: MasterCSSSetupDependency[], name: string, dev: boolean, version: string) {
  if (dependencies.some((dependency) => dependency.name === name)) return
  dependencies.push({ name, dev, version })
}

// Vite's own lookup order: a new vite.config.ts would shadow an existing .mjs or .mts config.
const VITE_CONFIG_FILES = ['vite.config.js', 'vite.config.mjs', 'vite.config.ts', 'vite.config.cjs', 'vite.config.mts', 'vite.config.cts']
// The same holds for every tool: list each name it loads, in its own order.
const NEXT_CONFIG_FILES = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.mts']
const NUXT_CONFIG_FILES = ['nuxt.config.js', 'nuxt.config.ts', 'nuxt.config.mjs', 'nuxt.config.cjs', 'nuxt.config.mts', 'nuxt.config.cts']
const ASTRO_CONFIG_FILES = ['astro.config.mjs', 'astro.config.js', 'astro.config.ts', 'astro.config.mts']
const RSPACK_CONFIG_FILES = ['rspack.config.ts', 'rspack.config.js', 'rspack.config.mts', 'rspack.config.mjs', 'rspack.config.cts', 'rspack.config.cjs']
const RSBUILD_CONFIG_FILES = ['rsbuild.config.ts', 'rsbuild.config.js', 'rsbuild.config.mts', 'rsbuild.config.mjs', 'rsbuild.config.cts', 'rsbuild.config.cjs']
const WEBPACK_CONFIG_FILES = ['webpack.config.js', 'webpack.config.mjs', 'webpack.config.cjs', 'webpack.config.ts', 'webpack.config.cts', 'webpack.config.mts']
const SVELTE_CONFIG_FILES = ['svelte.config.js', 'svelte.config.mjs', 'svelte.config.ts', 'svelte.config.mts']
const REACT_ROUTER_CONFIG_FILES = ['react-router.config.ts', 'react-router.config.js', 'react-router.config.mjs', 'react-router.config.mts']

/**
 * The Next.js global stylesheet of the project's router, which may live under `src/`.
 * A new root `app/` would replace `src/app` as the App Router directory.
 */
function nextGlobalStylesheet(root: string) {
  const app = findExistingPath(root, ['app', 'src/app'])
  if (app) return `${app}/globals.css`
  // The Pages Router template imports styles/globals.css from pages/_app.
  const pages = findExistingPath(root, ['pages', 'src/pages'])
  if (pages) return `${pages === 'src/pages' ? 'src/' : ''}styles/globals.css`
  return 'app/globals.css'
}

/** Angular's global stylesheet; Sass and Less projects keep their own extension. */
function angularGlobalStylesheet(root: string) {
  return firstExistingPath(root, ['src/styles.css', 'src/styles.scss', 'src/styles.sass', 'src/styles.less'], 'src/styles.css')
}

const CODE_LINTING_GUIDE ='https://css.master.co/guide/code-linting#framework-parsers'
// ESLint's own lookup order for flat config files.
const ESLINT_CONFIG_FILES = ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs', 'eslint.config.ts', 'eslint.config.mts', 'eslint.config.cts']
// Without a config entry whose `files` match them, ESLint lints only .js, .mjs
// and .cjs files, and these files also need their own parser.
const ESLINT_SOURCE_PARSERS: readonly { files: string, parser: string, configured: RegExp, applies: (framework: MasterCSSSetupFramework, packageJSON: PackageJSON | undefined) => boolean }[] = [
  { files: '.astro', parser: 'astro-eslint-parser', configured: /astro-eslint-parser|eslint-plugin-astro/, applies: framework => framework === 'astro' },
  { files: '.vue', parser: 'vue-eslint-parser', configured: /vue-eslint-parser|eslint-plugin-vue|@nuxt\/eslint/, applies: framework => framework === 'vue' || framework === 'nuxt' },
  { files: '.svelte', parser: 'svelte-eslint-parser', configured: /svelte-eslint-parser|eslint-plugin-svelte/, applies: framework => framework === 'svelte' },
  { files: 'Angular template', parser: '@angular-eslint/template-parser', configured: /@angular-eslint\/template-parser|angular-eslint/, applies: framework => framework === 'angular' },
  {
    files: '.ts and .tsx',
    parser: 'typescript-eslint',
    configured: /typescript-eslint|@typescript-eslint\/parser|eslint-config-next|@nuxt\/eslint/,
    applies: (_framework, packageJSON) => Boolean(packageJSON?.dependencies?.typescript || packageJSON?.devDependencies?.typescript)
  }
]

function eslintParserWarnings(path: string, content: string, framework: MasterCSSSetupFramework, packageJSON: PackageJSON | undefined): string[] {
  return ESLINT_SOURCE_PARSERS
    .filter(source => source.applies(framework, packageJSON) && !source.configured.test(content))
    .map(source => `${path} configures no parser for ${source.files} files, so \`eslint .\` skips their classes. Install ${source.parser} and add a config entry for those files; see ${CODE_LINTING_GUIDE}.`)
}

function firstExistingPath(root: string, paths: string[], fallback: string): string {
  return findExistingPath(root, paths) || fallback
}

function findExistingPath(root: string, paths: string[]): string | undefined {
  return paths.find((path) => existsSync(join(root, path)))
}

function readPackageJSON(root: string): PackageJSON | undefined {
  const file = join(root, 'package.json')
  return existsSync(file) ? parsePackageJSON(readFileSync(file, 'utf8')) : undefined
}

function parsePackageJSON(source: string): PackageJSON {
  try {
    return JSON.parse(source.replace(/^\uFEFF/, '')) as PackageJSON
  } catch (error) {
    throw new Error(`package.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
}

function resolvePackageManager(root: string, packageJSON: PackageJSON | undefined, explicit?: string): MasterCSSSetupPackageManager {
  if (isPackageManager(explicit)) return explicit
  if (explicit !== undefined) throw new Error(`Unknown package manager "${explicit}". Supported package managers: ${PACKAGE_MANAGERS.join(', ')}.`)
  const declared = packageJSON?.packageManager?.split('@')[0]
  if (isPackageManager(declared)) return declared
  for (const [name, lockfile] of Object.entries(lockfiles) as [MasterCSSSetupPackageManager, string[]][]) {
    if (lockfile.some(file => existsSync(join(root, file)))) return name
  }
  return 'npm'
}

function resolveFramework(root: string, packageJSON: PackageJSON | undefined, framework: MasterCSSSetupFrameworkOption): MasterCSSSetupFramework {
  if (framework !== 'auto') {
    if (!FRAMEWORKS.includes(framework)) throw new Error(`Unknown framework "${framework}". Supported frameworks: auto, ${FRAMEWORKS.join(', ')}.`)
    return framework
  }
  const dependencies = {
    ...packageJSON?.dependencies,
    ...packageJSON?.devDependencies
  }
  const has = (files: string[]) => findExistingPath(root, files) !== undefined
  if (has(NEXT_CONFIG_FILES) || dependencies.next) return 'nextjs'
  if (has(SVELTE_CONFIG_FILES) || dependencies['@sveltejs/kit']) return 'svelte'
  if (has(NUXT_CONFIG_FILES) || dependencies.nuxt) return 'nuxt'
  if (has(ASTRO_CONFIG_FILES) || dependencies.astro) return 'astro'
  if (has(['angular.json']) || dependencies['@angular/core']) return 'angular'
  if (dependencies['laravel-vite-plugin'] || has(['artisan'])) return 'laravel'
  if (has(RSBUILD_CONFIG_FILES) || dependencies['@rsbuild/core']) return 'rsbuild'
  if (has(RSPACK_CONFIG_FILES) || dependencies['@rspack/core'] || dependencies['@rspack/cli']) return 'rspack'
  if (has(WEBPACK_CONFIG_FILES)) return 'webpack'
  if (has(REACT_ROUTER_CONFIG_FILES) || dependencies['@react-router/dev']) return 'react-router'
  if (dependencies['@tanstack/react-start']) return 'tanstack-start'
  if (dependencies.vue || dependencies['@vitejs/plugin-vue'] || has(['src/App.vue'])) return 'vue'
  if (dependencies.lit) return 'lit'
  if (dependencies.react || dependencies['react-dom']) return 'react'
  if (dependencies.webpack) return 'webpack'
  if (has(VITE_CONFIG_FILES) || dependencies.vite) return 'vite'
  return 'none'
}

function isPackageManager(value: unknown): value is MasterCSSSetupPackageManager {
  return PACKAGE_MANAGERS.includes(value as MasterCSSSetupPackageManager)
}

function resolveRecommendedOption(value: boolean | undefined, minimal: boolean | undefined) {
  if (value !== undefined) return value
  return !minimal
}

function appendAgentRules(content: string) {
  if (content.includes('## Master CSS')) return content
  return `${content.trimEnd()}${content.trim() ? '\n\n' : ''}${AGENT_RULES_BLOCK}`
}

function digest(content: string) {
  return createHash('sha256').update(content).digest('hex')
}

function createFilePrecondition(filePath: string): MasterCSSSetupFilePrecondition {
  if (!existsSync(filePath)) {
    return {
      exists: false,
      digest: null
    }
  }
  return {
    exists: true,
    digest: digest(readFileSync(filePath, 'utf8'))
  }
}

function assertFilePrecondition(root: string, path: string, precondition: MasterCSSSetupFilePrecondition) {
  const filePath = join(root, path)
  const current = createFilePrecondition(filePath)
  if (current.exists !== precondition.exists || current.digest !== precondition.digest) {
    throw new Error(`Setup plan is stale because ${path} changed after planning.`)
  }
}

function assertPlanPreconditions(plan: MasterCSSSetupPlan) {
  if (plan.dependencies.length) {
    assertFilePrecondition(plan.root, 'package.json', plan.packageJSONPrecondition)
  }
  for (const file of plan.files) {
    if (file.action !== 'skip') {
      assertFilePrecondition(plan.root, file.path, file.precondition)
    }
  }
}
