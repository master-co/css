import type { MasterCSSDiagnostic } from '@master/css-schema'
import type { MasterCSSRenderSnapshot } from '@master/css/node'
import {
  MASTER_CSS_HYDRATION_MANIFEST_ATTR,
  MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID,
  serializeMasterCSSHydrationManifest,
  type MasterCSSHydrationManifest
} from '@master/css-schema/hydration-manifest'
import { MASTER_CSS_RUNTIME_STYLE_ID } from '@master/css-schema/runtime-style'
import type { ParsedHTML } from './parse-html'
import type { MasterCSSServerStylesheet } from './native-stylesheets'
import { styleText } from './style-text'
import {
  applySourceEdits,
  escapeAttributeValue,
  openingTag,
  removeElement,
  replaceElement,
  type SourceEdit
} from './source-edits'

export type MasterCSSExternalHydrationManifestSource =
  | string
  | ((json: string, hydrationManifest: MasterCSSHydrationManifest) => string)

export interface MasterCSSExternalHydrationManifestOptions {
  readonly type: 'external'
  readonly source: MasterCSSExternalHydrationManifestSource
}

export type MasterCSSHydrationManifestRenderMode =
  | 'return'
  | 'inject'
  | false
  | MasterCSSExternalHydrationManifestOptions

export interface MasterCSSHTMLDocumentOptions {
  readonly hydrationManifest?: MasterCSSHydrationManifestRenderMode
  /** Final stylesheets the page may link, whose theme variables it does not repeat. */
  readonly stylesheets?: readonly MasterCSSServerStylesheet[]
  /** Resolves the page's stylesheet links. */
  readonly documentURL?: string
  /**
   * The Content Security Policy nonce of `style#master-css`. By default, that of the
   * page's first script with one. An existing style element keeps its own.
   */
  readonly nonce?: string
}

export interface MasterCSSHTMLRenderResult {
  readonly html: string
  readonly cssText: string
  readonly classNames: readonly string[]
  readonly invalidClassNames: readonly string[]
  readonly hydrationManifest?: MasterCSSHydrationManifest
  readonly diagnostics: readonly MasterCSSDiagnostic[]
}

/** Elements a `<head>` may hold; any other one ends a head whose closing tag is omitted. */
const HEAD_CONTENT = new Set(['base', 'link', 'meta', 'noscript', 'template', 'title'])

function headEnd({ element, contentEnd, closed }: NonNullable<ParsedHTML['headElement']>) {
  if (closed) return contentEnd
  const next = element.childNodes.find(node => node.type === 'text'
    ? node.data.trim()
    : node.type === 'tag' && !HEAD_CONTENT.has(node.name))
  return next?.startIndex ?? contentEnd
}

/** Fragments start with the inserted elements, but nothing may precede a doctype: browsers would use quirks mode. */
function documentStart(nodes: ParsedHTML['nodes']) {
  for (const node of nodes) {
    if (node.type === 'directive') {
      if (node.name === '!doctype') return node.endIndex! + 1
    } else if (node.type !== 'comment' && !(node.type === 'text' && !node.data.trim())) break
  }
  return 0
}

function insertIntoHead({ nodes, htmlElement, headElement }: ParsedHTML, style: string, script: string): SourceEdit {
  const [offset, text] = headElement
    ? [headEnd(headElement), style + script]
    : htmlElement
      ? [htmlElement.contentStart, `<head>${style}${script}</head>`]
      : [documentStart(nodes), script + style]
  return { start: offset, end: offset, text }
}

function externalSource(
  option: MasterCSSExternalHydrationManifestOptions,
  hydrationManifest: MasterCSSHydrationManifest
) {
  const json = serializeMasterCSSHydrationManifest(hydrationManifest)
  return typeof option.source === 'function'
    ? option.source(json, hydrationManifest)
    : option.source
}

function result(
  html: string,
  classNames: readonly string[],
  snapshot?: MasterCSSRenderSnapshot,
  hydrationManifest?: MasterCSSHydrationManifest
): MasterCSSHTMLRenderResult {
  return Object.freeze({
    html,
    cssText: snapshot?.cssText ?? '',
    classNames: Object.freeze([...classNames]),
    invalidClassNames: Object.freeze([...(snapshot?.invalidClassNames ?? [])]),
    ...(hydrationManifest ? { hydrationManifest } : {}),
    diagnostics: Object.freeze([])
  })
}

export function renderHTMLWithSnapshot(
  html: string,
  document: ParsedHTML,
  snapshot: MasterCSSRenderSnapshot | undefined,
  options: MasterCSSHTMLDocumentOptions
) {
  const { styleElement, hydrationScripts, classes: classNames } = document
  const hydrationOption = options.hydrationManifest ?? 'return'
  const hydrationManifest = hydrationOption === false
    ? undefined
    : snapshot?.hydrationManifest as MasterCSSHydrationManifest | undefined
  const external = typeof hydrationOption === 'object' ? hydrationOption : undefined
  // Injected and external manifests own the document's hydration scripts: a
  // re-rendered page with nothing to hydrate must not keep a stale one.
  const ownsHydrationScripts = hydrationOption === 'inject' || external !== undefined
  const edits: SourceEdit[] = []

  if (!snapshot?.cssText) {
    if (styleElement && ownsHydrationScripts) {
      edits.push(removeElement(styleElement))
    } else if (styleElement && (styleElement.element.attribs[MASTER_CSS_HYDRATION_MANIFEST_ATTR] !== undefined
      || html.slice(styleElement.contentStart, styleElement.contentEnd).trim())) {
      edits.push(replaceElement(html, styleElement, '', { [MASTER_CSS_HYDRATION_MANIFEST_ATTR]: undefined }))
    }
    if (ownsHydrationScripts) edits.push(...hydrationScripts.map(removeElement))
    return result(applySourceEdits(html, edits), classNames, snapshot, hydrationManifest)
  }

  const hydrated = snapshot.rules.length ? hydrationManifest : undefined
  const source = external && hydrated && escapeAttributeValue(externalSource(external, hydrated))
  const script = hydrationOption === 'inject' && hydrated && serializeMasterCSSHydrationManifest(hydrated)

  const nonce = options.nonce === undefined
    ? styleElement?.element.attribs.nonce ?? document.nonce
    : escapeAttributeValue(options.nonce)
  const attributes = {
    ...(nonce ? { nonce } : {}),
    ...(source === undefined ? {} : { [MASTER_CSS_HYDRATION_MANIFEST_ATTR]: source })
  }

  let insertedStyle = ''
  let insertedScript = ''
  const css = styleText(snapshot.cssText)
  if (styleElement) {
    edits.push(replaceElement(html, styleElement, css, { [MASTER_CSS_HYDRATION_MANIFEST_ATTR]: undefined, ...attributes }))
  } else {
    insertedStyle = openingTag('style', {
      id: MASTER_CSS_RUNTIME_STYLE_ID,
      ...attributes
    }) + css + '</style>'
  }
  if (script) {
    const [first, ...duplicates] = hydrationScripts
    if (first) edits.push(replaceElement(html, first, script, { type: 'application/json' }), ...duplicates.map(removeElement))
    else {
      insertedScript = openingTag('script', {
        type: 'application/json',
        id: MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID
      }) + script + '</script>'
    }
  } else if (ownsHydrationScripts) {
    edits.push(...hydrationScripts.map(removeElement))
  }
  if (insertedStyle || insertedScript) edits.push(insertIntoHead(document, insertedStyle, insertedScript))

  return result(applySourceEdits(html, edits), classNames, snapshot, hydrationManifest)
}
