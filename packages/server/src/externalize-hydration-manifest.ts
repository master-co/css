import { MASTER_CSS_HYDRATION_MANIFEST_ATTR } from '@master/css-schema/hydration-manifest'
import parseHTML from './parse-html'
import { applySourceEdits, escapeAttributeValue, removeElement, replaceElement } from './source-edits'

export interface MasterCSSExternalizedHydrationManifest {
  readonly html: string
  /** The inline manifest JSON the page carried. */
  readonly json: string
}

/**
 * Moves the inline hydration manifest of a rendered page into an external source.
 *
 * Elements are located by parsing the page, so markup that merely looks like the
 * manifest script inside text or attribute values is never edited.
 */
export function externalizeHydrationManifest(
  html: string,
  source: (json: string) => string
): MasterCSSExternalizedHydrationManifest | undefined {
  const { styleElement, hydrationScripts } = parseHTML(html)
  if (!styleElement || !hydrationScripts.length) return

  const json = html.slice(hydrationScripts[0].contentStart, hydrationScripts[0].contentEnd).trim()
  try {
    JSON.parse(json)
  } catch {
    return
  }

  const css = html.slice(styleElement.contentStart, styleElement.contentEnd)
  return Object.freeze({
    html: applySourceEdits(html, [
      replaceElement(html, styleElement, css, {
        [MASTER_CSS_HYDRATION_MANIFEST_ATTR]: escapeAttributeValue(source(json))
      }),
      ...hydrationScripts.map(removeElement)
    ]),
    json
  })
}
