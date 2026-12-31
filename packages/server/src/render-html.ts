import { createServerRenderer, type MasterCSSServerRendererOptions } from './create-server-renderer'
import {
  bindHTMLRenderSessionInternal,
  type MasterCSSHTMLRenderSession
} from './html-render-session'
import { createRenderSessionSync, type MasterCSSRenderSessionOptions } from '@master/css/node'
import HTMLStream, { createHTMLStreamTransformer, type MasterCSSHTMLTransformStreamOptions } from './html-stream'
import type { MasterCSSHTMLDocumentOptions, MasterCSSHTMLRenderResult } from './render'

export interface MasterCSSHTMLRenderOptions
  extends MasterCSSServerRendererOptions, MasterCSSHTMLDocumentOptions { }

export function renderHTML(
  html: string,
  options: MasterCSSHTMLRenderOptions
): MasterCSSHTMLRenderResult {
  const {
    hydrationManifest,
    stylesheets,
    documentURL,
    nonce,
    manifest,
    emittedGlobals,
    maxCachedClasses
  } = options
  const renderer = createServerRenderer({ manifest, emittedGlobals, maxCachedClasses })
  try {
    return renderer.renderHTML(html, { hydrationManifest, stylesheets, documentURL, nonce })
  } finally {
    renderer.dispose()
  }
}

export function createHTMLRenderSession(
  options: MasterCSSHTMLRenderOptions
): MasterCSSHTMLRenderSession {
  const {
    hydrationManifest,
    stylesheets,
    documentURL,
    nonce,
    manifest,
    emittedGlobals,
    maxCachedClasses
  } = options
  const renderer = createServerRenderer({ manifest, emittedGlobals, maxCachedClasses })
  return bindHTMLRenderSessionInternal(renderer, { hydrationManifest, stylesheets, documentURL, nonce }, true)
}

export interface MasterCSSHTMLStreamOptions
  extends MasterCSSRenderSessionOptions, MasterCSSHTMLTransformStreamOptions { }

/** Creates a stream that adds the CSS a page needs to its HTML as it arrives. */
export function createHTMLTransformStream(options: MasterCSSHTMLStreamOptions) {
  const { manifest, emittedGlobals, nonce } = options
  return createHTMLStreamTransformer(() => new HTMLStream(createRenderSessionSync({ manifest, emittedGlobals }), { nonce }))
}
