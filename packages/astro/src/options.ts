import { resolveIntegrationBackfill, resolveIntegrationMode, resolveIntegrationRuntime } from '@master/css-internal/runtime-bootstrap'
import type { MasterCSSIntegrationRuntimeOptions, MasterCSSRenderingMode } from '@master/css-schema/integration'
import type { MasterCSSVitePluginOptions } from '@master/css-vite'

export interface MasterCSSAstroIntegrationOptions extends MasterCSSVitePluginOptions {
  /**
   * In `prerender` mode, sends pages rendered on demand as Astro produces them, with the CSS of each
   * part in front of it, instead of holding a page back until it is complete.
   */
  stream?: boolean
}

export interface ResolvedMasterCSSAstroIntegrationOptions
extends Omit<MasterCSSAstroIntegrationOptions, 'runtime'> {
  enabled: boolean
  mode: MasterCSSRenderingMode
  injectRuntime: boolean
  backfill: boolean
  stream: boolean
  runtime: MasterCSSIntegrationRuntimeOptions
}

export function resolveMasterCSSAstroIntegrationOptions(
  options: MasterCSSAstroIntegrationOptions = {}
): ResolvedMasterCSSAstroIntegrationOptions {
  const mode = resolveIntegrationMode(options.mode)
  const runtime = resolveIntegrationRuntime(mode, options.runtime)
  if (options.stream && mode !== 'prerender') {
    throw new TypeError(`Master CSS mode "${mode}" cannot stream pages. Use \`stream\` with "prerender".`)
  }
  return {
    ...options,
    enabled: options.enabled ?? true,
    mode,
    runtime,
    injectRuntime: runtime.enabled,
    backfill: resolveIntegrationBackfill(mode, options.backfill),
    stream: options.stream ?? false
  }
}
