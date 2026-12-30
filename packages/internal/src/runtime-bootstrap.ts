import {
  isMasterCSSRenderingMode,
  MASTER_CSS_RENDERING_MODES,
  type MasterCSSIntegrationRuntimeOptions,
  type MasterCSSRenderingMode,
  type MasterCSSRenderingModeOption
} from '@master/css-schema/integration'

export const MASTER_CSS_RUNTIME_BOOTSTRAP_ID = 'virtual:master-css-runtime'
export const RESOLVED_MASTER_CSS_RUNTIME_BOOTSTRAP_ID = `\0${MASTER_CSS_RUNTIME_BOOTSTRAP_ID}`

export interface MasterCSSRuntimeBootstrapOptions {
  /** Progressive pages defer the engine, so the runtime program loads only if it starts. */
  readonly progressive?: boolean
}

export function createMasterCSSRuntimeBootstrapSource({ progressive }: MasterCSSRuntimeBootstrapOptions = {}) {
  return [
    `import { MasterCSSRuntime } from '@master/css-runtime'`,
    ...(progressive
      ? []
      : [`import masterCSSProgram from 'virtual:master-css-program'`]),
    `import masterCSSEmittedGlobals from 'virtual:master-css-emitted-globals'`,
    ``,
    `let masterCSSRuntime`,
    progressive
      ? `let currentProgram = () => import('virtual:master-css-program').then(module => module.default)`
      : `let currentProgram = masterCSSProgram`,
    `let currentEmittedGlobals = masterCSSEmittedGlobals`,
    `let startGeneration = 0`,
    `let pendingStart = import.meta.hot?.data.pendingRuntimeStart ?? Promise.resolve()`,
    ``,
    `function disposeRuntime() {`,
    `  startGeneration++`,
    `  masterCSSRuntime?.dispose()`,
    `  masterCSSRuntime = undefined`,
    `}`,
    ``,
    `async function startRuntime(program = currentProgram, emittedGlobals = currentEmittedGlobals) {`,
    `  if (typeof document === 'undefined') return`,
    `  if (masterCSSRuntime) {`,
    `    // A program loader means only emitted globals changed.`,
    `    masterCSSRuntime.refresh(typeof program === 'function' ? undefined : program, emittedGlobals)`,
    `    return`,
    `  }`,
    `  disposeRuntime()`,
    `  const generation = startGeneration`,
    `  const startup = pendingStart.catch(() => {}).then(async () => {`,
    `    if (generation !== startGeneration) return`,
    `    const nextRuntime = await MasterCSSRuntime.start({`,
    `      program,`,
    `      emittedGlobals,`,
    `      onDiagnostic: diagnostic => console.error(diagnostic)`,
    `    })`,
    `    if (generation !== startGeneration) {`,
    `      nextRuntime.dispose()`,
    `      return`,
    `    }`,
    `    masterCSSRuntime = nextRuntime.observe()`,
    `  })`,
    `  pendingStart = startup`,
    `  await startup`,
    `}`,
    ``,
    `if (typeof document !== 'undefined') {`,
    `  void startRuntime().catch(error => console.error(error, error?.cause))`,
    `}`,
    ``,
    `if (import.meta.hot) {`,
    `  import.meta.hot.accept(() => {})`,
    `  import.meta.hot.accept([`,
    `    'virtual:master-css-program',`,
    `    'virtual:master-css-emitted-globals'`,
    `  ], ([programModule, emittedGlobalsModule]) => {`,
    `    currentProgram = programModule?.default ?? currentProgram`,
    `    currentEmittedGlobals = emittedGlobalsModule?.default ?? currentEmittedGlobals`,
    `    void startRuntime().catch(error => console.error(error, error?.cause))`,
    `  })`,
    `  import.meta.hot.dispose(data => {`,
    `    disposeRuntime()`,
    `    data.pendingRuntimeStart = pendingStart`,
    `  })`,
    `}`,
    ``
  ].join('\n')
}

/** Starts what `backfill: true` adds to pages of `static` and `prerender` mode. */
export function createMasterCSSBackfillBootstrapSource() {
  return [
    `import { startBackfill } from '@master/css-runtime/backfill'`,
    `import masterCSSClassHeads from 'virtual:master-css-class-heads'`,
    ``,
    `let backfill`,
    `let program = () => import('virtual:master-css-program').then(module => module.default)`,
    `let classHeads = masterCSSClassHeads`,
    ``,
    `function start() {`,
    `  if (typeof document === 'undefined') return`,
    `  backfill?.dispose()`,
    `  backfill = startBackfill({ program, classHeads, onDiagnostic: diagnostic => console.error(diagnostic) })`,
    `}`,
    ``,
    `start()`,
    ``,
    `if (import.meta.hot) {`,
    `  import.meta.hot.accept(() => {})`,
    `  import.meta.hot.accept([`,
    `    'virtual:master-css-program',`,
    `    'virtual:master-css-class-heads'`,
    `  ], ([programModule, classHeadsModule]) => {`,
    `    program = programModule?.default ?? program`,
    `    classHeads = classHeadsModule?.default ?? classHeads`,
    `    start()`,
    `  })`,
    `  import.meta.hot.dispose(() => backfill?.dispose())`,
    `}`,
    ``
  ].join('\n')
}

/** Resolves the `backfill` option, which only modes without a runtime take. */
export function resolveIntegrationBackfill(mode: MasterCSSRenderingMode, backfill: boolean | undefined) {
  if (backfill && mode !== 'static' && mode !== 'prerender') {
    throw new TypeError(`Master CSS mode "${mode}" already generates missing classes in the browser. Use \`backfill\` with "static" or "prerender".`)
  }
  return backfill ?? false
}

/** Resolve the public delivery contract before any adapter injects code. */
let warnedDeprecatedPreRender = false

/** Resolves a `mode` option, defaulting to `static` and reading the deprecated `pre-render` as `prerender`. */
export function resolveIntegrationMode(mode: MasterCSSRenderingModeOption | undefined): MasterCSSRenderingMode {
  if (mode !== 'pre-render') return mode ?? 'static'
  if (!warnedDeprecatedPreRender) {
    warnedDeprecatedPreRender = true
    console.warn('[Master CSS] mode "pre-render" is deprecated; use "prerender".')
  }
  return 'prerender'
}

export function resolveIntegrationRuntime(
  mode: MasterCSSRenderingMode,
  runtime: boolean | MasterCSSIntegrationRuntimeOptions | undefined
) {
  if (!isMasterCSSRenderingMode(mode)) {
    throw new TypeError(`Invalid Master CSS rendering mode "${String(mode)}". Supported modes: ${MASTER_CSS_RENDERING_MODES.join(', ')}.`)
  }
  const options = typeof runtime === 'object' ? runtime : { enabled: runtime }
  const enabled = mode === 'runtime' || mode === 'progressive'
  if (options.enabled !== undefined && options.enabled !== enabled) {
    throw new TypeError(`Master CSS mode "${mode}" requires runtime.enabled=${enabled}. Select a consistent rendering mode.`)
  }
  return { ...options, enabled }
}
