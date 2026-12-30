export const MASTER_CSS_RENDERING_MODES = [
  'runtime',
  'static',
  'prerender',
  'progressive'
] as const

export type MasterCSSRenderingMode = typeof MASTER_CSS_RENDERING_MODES[number]

/** @deprecated The 2.0.0 spelling of `prerender`; integrations resolve it to `prerender`. */
export type DeprecatedMasterCSSRenderingMode = 'pre-render'

/** A `mode` option value: a rendering mode or its deprecated spelling. */
export type MasterCSSRenderingModeOption = MasterCSSRenderingMode | DeprecatedMasterCSSRenderingMode

export interface MasterCSSIntegrationRuntimeOptions {
  enabled?: boolean
  /**
   * In `runtime` mode, adds `hidden` to the root element until the runtime has generated the first rules.
   * Only `@master/css-vite` (HTML entries) and `@master/css-astro` (`src/layouts/Layout.astro`) apply it, by default.
   * Next.js, Nuxt, SvelteKit and Webpack accept the option without effect: their documents are rendered elsewhere.
   */
  avoidFOUC?: boolean
}

export interface MasterCSSIntegrationOptions {
  enabled?: boolean
  mode?: MasterCSSRenderingModeOption
  pruneNativeCSS?: boolean
  runtime?: boolean | MasterCSSIntegrationRuntimeOptions
  /**
   * In `static` and `prerender` mode, generates the CSS of classes the delivered stylesheets lack, such as
   * names a script builds. Pages load the engine when the first one appears, and a small observer before.
   */
  backfill?: boolean
}

export function isMasterCSSRenderingMode(value: unknown): value is MasterCSSRenderingMode {
  return MASTER_CSS_RENDERING_MODES.includes(value as MasterCSSRenderingMode)
}
