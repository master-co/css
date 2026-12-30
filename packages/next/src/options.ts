import { resolveIntegrationBackfill, resolveIntegrationMode, resolveIntegrationRuntime } from '@master/css-internal/runtime-bootstrap'
import type {
  MasterCSSIntegrationRuntimeOptions,
  MasterCSSRenderingMode,
  MasterCSSRenderingModeOption
} from '@master/css-schema/integration'
import type { MasterCSSScannerConfiguration } from '@master/css-tooling/scanner/node'

export type MasterCSSNextAdapterOrder = 'master-first' | 'external-first'

export interface MasterCSSNextOptions {
  enabled?: boolean
  mode?: MasterCSSRenderingModeOption
  pruneNativeCSS?: boolean
  runtime?: boolean | MasterCSSIntegrationRuntimeOptions
  /**
   * In `static` and `prerender` mode, generates the CSS of classes the delivered stylesheets lack, such as
   * names a script builds. Pages load the engine when the first one appears, and a small observer before.
   */
  backfill?: boolean
  scanner?: MasterCSSScannerConfiguration
  /**
   * Write a build report with rendered files.
   * `true` writes `.next/master-css-build-report.json`; a string is resolved from `distDir`.
   */
  buildReport?: boolean | string
  /**
   * Log rendered output details during `next build`.
   */
  debug?: boolean
  /**
   * Adapter execution order when composing with another Next adapter.
   */
  adapterOrder?: MasterCSSNextAdapterOrder
}

export interface ResolvedMasterCSSNextOptions {
  enabled: boolean
  mode: MasterCSSRenderingMode
  pruneNativeCSS: boolean
  runtime: MasterCSSIntegrationRuntimeOptions
  injectRuntime: boolean
  backfill: boolean
  scanner: MasterCSSScannerConfiguration
  buildReport: boolean | string
  debug: boolean
  adapterOrder: MasterCSSNextAdapterOrder
}

declare global {
  var __MASTER_CSS_NEXT_OPTIONS__: MasterCSSNextOptions | undefined
}

export function resolveOptions(options: MasterCSSNextOptions = {}): ResolvedMasterCSSNextOptions {
  const mode = resolveIntegrationMode(options.mode)
  const runtime = resolveIntegrationRuntime(mode, options.runtime)
  return {
    enabled: options.enabled ?? true,
    mode,
    pruneNativeCSS: options.pruneNativeCSS ?? false,
    runtime,
    injectRuntime: runtime.enabled,
    backfill: resolveIntegrationBackfill(mode, options.backfill),
    scanner: options.scanner ?? {},
    buildReport: options.buildReport ?? false,
    debug: options.debug ?? false,
    adapterOrder: options.adapterOrder ?? 'master-first'
  }
}

export function registerOptions(options: MasterCSSNextOptions) {
  globalThis.__MASTER_CSS_NEXT_OPTIONS__ = options
}

export function getRegisteredOptions() {
  return globalThis.__MASTER_CSS_NEXT_OPTIONS__
}
