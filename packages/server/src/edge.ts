import { createEngine } from '@master/css'
import type { MasterCSSEmittedGlobals } from '@master/css-schema/emitted-globals'
import HTMLStream, { createHTMLStreamTransformer, type MasterCSSHTMLTransformStreamOptions } from './html-stream'

export type { MasterCSSHTMLTransformStreamOptions } from './html-stream'

export interface MasterCSSEdgeHTMLStreamOptions extends MasterCSSHTMLTransformStreamOptions {
  /** A runtime program, such as `defaultProgram` or the output of `compileRuntimeProgram()`. */
  readonly program: Uint8Array
  /** Theme variables and keyframes the page's own stylesheets deliver. */
  readonly emittedGlobals?: MasterCSSEmittedGlobals
}

/**
 * Creates a stream that adds the CSS a page needs to its HTML as it arrives, where the
 * native engine is unavailable. It executes a runtime program with the JavaScript engine.
 */
export function createHTMLTransformStream({ program, emittedGlobals, nonce }: MasterCSSEdgeHTMLStreamOptions) {
  return createHTMLStreamTransformer(async () => {
    const engine = await createEngine({ program, emittedGlobals })
    return new HTMLStream({
      takeCSSDelta(classNames) {
        engine.ensureClassRules(classNames)
        return engine.takeCSSDelta()
      },
      dispose: () => engine.dispose()
    }, { nonce })
  })
}
