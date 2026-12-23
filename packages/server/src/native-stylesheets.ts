import type { Element } from 'domhandler'
import type { ParsedHTML } from './parse-html'
import decodeHTML from './decode-html'

/** A final stylesheet a rendered page may link. */
export interface MasterCSSServerStylesheet {
  readonly href: string
  readonly css: string
  /** Hrefs of the stylesheets it imports, in order, relative to `href`. */
  readonly imports?: readonly string[]
}

const fallbackOrigin = 'https://master-css-render.invalid'

const tokens = (value: string) => value.toLowerCase().split(/[\t\n\f\r ]+/).filter(Boolean)

/** Containers whose styles, links and `<base>` never apply to the document while scripts run. */
const INERT_ANCESTORS = new Set(['noscript', 'template'])

export function hasAncestor(element: Element, names: ReadonlySet<string>) {
  for (let parent = element.parent; parent; parent = parent.parent) {
    if ('name' in parent && names.has(parent.name.toLowerCase())) return true
  }
  return false
}

/** Whether an element applies to the document, unlike those in templates, shadow roots and `<noscript>`. */
export function appliesToDocument(element: Element) {
  return !hasAncestor(element, INERT_ANCESTORS)
}

/**
 * Whether an element's styles apply to every medium: a `media` of `all` or none. Globals of a
 * print-only or width-limited sheet are not delivered to the others, so they are generated again.
 */
export function appliesToAllMedia(media: string | undefined) {
  if (media === undefined) return true
  const query = decodeHTML(media).trim().toLowerCase()
  return query === '' || query === 'all'
}

/** A `rel` naming `stylesheet` (ASCII case-insensitive, among other tokens), not an alternate one. */
function isPersistentStylesheet(rel: string | undefined) {
  const values = rel === undefined ? [] : tokens(decodeHTML(rel))
  return values.includes('stylesheet') && !values.includes('alternate')
}

/**
 * The CSS a page delivers natively, in document order: its inline styles, then each
 * linked stylesheet followed by the ones it imports. Theme variables these declare
 * are not generated again.
 */
export function collectNativeStylesheets(
  document: ParsedHTML,
  stylesheets: readonly MasterCSSServerStylesheet[] = [],
  documentURL = fallbackOrigin + '/'
) {
  // An unparsable URL links nothing, and must not fail the whole render.
  const resolve = (url: string, base: string) => URL.parse(url, base)?.href
  const byHref = new Map(stylesheets.map(stylesheet => [resolve(stylesheet.href, documentURL), stylesheet]))
  const sources = document.nativeStyleElements.map(style => style.childNodes.map(node => 'data' in node ? node.data : '').join(''))
  const visited = new Set<string>()
  const collect = (href: string | undefined) => {
    const stylesheet = href && byHref.get(href)
    if (!stylesheet || visited.has(href)) return
    visited.add(href)
    sources.push(stylesheet.css)
    for (const imported of stylesheet.imports ?? []) collect(resolve(imported, href))
  }
  let baseURL: string | undefined
  const visit = (nodes: ParsedHTML['nodes']) => {
    for (const node of nodes) {
      if (node.type === 'tag' && node.attribs.href !== undefined && appliesToDocument(node)) {
        const href = decodeHTML(node.attribs.href).trim()
        if (node.name === 'base') {
          // Only the first `<base href>` counts, even when it does not parse.
          baseURL ??= resolve(href, documentURL) ?? documentURL
        } else if (node.name === 'link' && href && isPersistentStylesheet(node.attribs.rel)
          && node.attribs.disabled === undefined && appliesToAllMedia(node.attribs.media)) {
          collect(resolve(href, baseURL ?? documentURL))
        }
      }
      if ('childNodes' in node) visit(node.childNodes)
    }
  }
  visit(document.nodes)
  return sources
}
