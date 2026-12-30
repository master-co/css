import { resolveIntegrationBackfill, resolveIntegrationMode, resolveIntegrationRuntime } from '@master/css-internal/runtime-bootstrap'
import type {
  MasterCSSIntegrationRuntimeOptions,
  MasterCSSRenderingMode,
  MasterCSSRenderingModeOption
} from '@master/css-schema/integration'
import type { MasterCSSScannerConfiguration } from '@master/css-tooling/scanner/node'

export interface MasterCSSWebpackPluginOptions {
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
}

export interface ResolvedMasterCSSWebpackPluginOptions {
  enabled: boolean
  mode: MasterCSSRenderingMode
  pruneNativeCSS: boolean
  injectRuntime: boolean
  backfill: boolean
  scanner: MasterCSSScannerConfiguration
}

export function resolveMasterCSSWebpackPluginOptions(
  options: MasterCSSWebpackPluginOptions = {}
): ResolvedMasterCSSWebpackPluginOptions {
  const mode = resolveIntegrationMode(options.mode)
  const runtime = resolveIntegrationRuntime(mode, options.runtime)
  return {
    enabled: options.enabled ?? true,
    mode,
    pruneNativeCSS: options.pruneNativeCSS ?? false,
    injectRuntime: runtime.enabled,
    backfill: resolveIntegrationBackfill(mode, options.backfill),
    scanner: options.scanner ?? {}
  }
}

export function shouldInjectRuntime(options: ResolvedMasterCSSWebpackPluginOptions) {
  return options.injectRuntime && (options.mode === 'runtime' || options.mode === 'progressive')
}

export function shouldPreloadRuntime(options: ResolvedMasterCSSWebpackPluginOptions) {
  return options.injectRuntime && options.mode === 'runtime'
}
