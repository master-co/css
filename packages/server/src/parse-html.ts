import type { ChildNode, Element } from 'domhandler'
import { MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID } from '@master/css-schema/hydration-manifest'
import { MASTER_CSS_RUNTIME_STYLE_ID } from '@master/css-schema/runtime-style'
import decodeHTML from './decode-html'
import HTMLParser from './html-parser'
import { appliesToAllMedia, appliesToDocument, hasAncestor } from './native-stylesheets'
import SourceHandler, { type SourceElement } from './source-handler'

/**
 * Containers whose content browsers parse differently from htmlparser2: foreign
 * content (`<style>` children become markup) and raw text that ends at its own
 * closing tag. CSS or JSON written into a placeholder inside them could escape.
 */
const UNSAFE_PLACEHOLDER_ANCESTORS = new Set([
  'svg', 'math', 'noscript', 'template', 'iframe', 'noembed', 'noframes', 'xmp',
  'textarea', 'title', 'plaintext', 'script', 'style', 'object'
])

export interface ParsedHTML {
  readonly classes: string[]
  readonly nodes: ChildNode[]
  /** The document's own `<html>` and `<head>`; browsers ignore those tags anywhere else. */
  readonly htmlElement?: SourceElement
  readonly headElement?: SourceElement
  readonly styleElement?: SourceElement
  readonly hydrationScripts: readonly SourceElement[]
  readonly nativeStyleElements: Element[]
  /** The nonce the page's own scripts carry, in its source form. */
  readonly nonce?: string
}

export default function parseHTML(html: string): ParsedHTML {
  const classes = new Set<string>()
  let styleElement: SourceElement | undefined
  const documentElements: SourceElement[] = []
  const hydrationScripts: SourceElement[] = []
  const nativeStyleElements: Element[] = []
  let nonce: string | undefined

  const indexOfTagEnd = (index: number) => {
    const end = html.indexOf('>', index)
    return end < 0 ? html.length - 1 : end
  }

  const handler = new SourceHandler(indexOfTagEnd, (element, source) => {
    if (source && element.type === 'tag') {
      documentElements.push(source)
    } else if (source && element.type === 'script') {
      nonce ||= element.attribs.nonce
      if (element.attribs.id === MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID
        && !hasAncestor(element, UNSAFE_PLACEHOLDER_ANCESTORS)) hydrationScripts.push(source)
    } else if (element.type === 'style') {
      // The first one in a safe context, which is also the one the runtime selects.
      if (element.attribs.id === MASTER_CSS_RUNTIME_STYLE_ID) {
        if (!styleElement && !hasAncestor(element, UNSAFE_PLACEHOLDER_ANCESTORS)) styleElement = source
      }
      // `type` is an ASCII case-insensitive MIME type; a media-limited style delivers nothing everywhere.
      else if ((!element.attribs.type || decodeHTML(element.attribs.type).trim().toLowerCase() === 'text/css')
        && appliesToAllMedia(element.attribs.media)
        && appliesToDocument(element)) nativeStyleElements.push(element)
    }

    if (element.attribs.class) {
      decodeHTML(element.attribs.class)
        .split(/[\t\n\f\r ]+/)
        .forEach((className) => {
          if (!className) return
          classes.add(className)
        })
    }
  })

  new HTMLParser(handler, { decodeEntities: false, indexOfTagEnd }).end(html)

  // Elements close from the inside out; the document's own ones open first.
  documentElements.sort((a, b) => a.start - b.start)
  const htmlElement = documentElements.find(({ element }) => element.name === 'html' && element.parent === handler.root)
  const headElement = documentElements.find(({ element }) => element.name === 'head'
    && (element.parent === handler.root || element.parent === htmlElement?.element))

  return {
    classes: [...classes],
    nodes: handler.root.childNodes,
    htmlElement,
    headElement,
    styleElement,
    hydrationScripts,
    nativeStyleElements,
    nonce
  }
}
