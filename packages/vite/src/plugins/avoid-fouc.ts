import type { Plugin } from 'vite'
import MagicString from 'magic-string'
import { MasterCSSVitePluginContext } from '../core'
import { HTML_ENTRIES } from '../common'
import { ResolvedMasterCSSVitePluginOptions } from '../options'

// A quoted value may contain `>`, as child-selector classes do.
const HTML_OPEN_TAG_RE = /<html(\s(?:"[^"]*"|'[^']*'|[^"'>])*)?>/ig
// One attribute, with its value: a `hidden` inside another attribute's value is not the attribute.
const HTML_ATTRIBUTE_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g

const hasHiddenAttribute = (attrs: string) =>
  Array.from(attrs.matchAll(HTML_ATTRIBUTE_RE)).some(([, name]) => name.toLowerCase() === 'hidden')

const isInsideComment = (html: string, index: number) => {
  return html.lastIndexOf('<!--', index) > html.lastIndexOf('-->', index)
}

const replace = (html: string) => {
  HTML_OPEN_TAG_RE.lastIndex = 0
  for (const match of html.matchAll(HTML_OPEN_TAG_RE)) {
    if (match.index === undefined || isInsideComment(html, match.index)) continue
    const attrs = match[1] || ''
    if (hasHiddenAttribute(attrs)) return html
    if (process.env.DEBUG) {
      console.log(`[@master/css-vite] Avoid FOUC by adding hidden attribute to <html>`)
    }
    const start = match.index
    const end = start + match[0].length
    return html.slice(0, start) + `<html${attrs} hidden>` + html.slice(end)
  }
  return html
}

export default function AvoidFOUCPlugin(options?: ResolvedMasterCSSVitePluginOptions, context?: MasterCSSVitePluginContext): Plugin {
  return {
    name: 'master-css:avoid-fouc',
    enforce: 'pre',
    transformIndexHtml(html) {
      return {
        html: replace(html),
        tags: [],
      }
    },
    transform(code, id) {
      for (const entry of HTML_ENTRIES) {
        if (id === entry || id.endsWith(`/${entry}`)) {
          const magicString = new MagicString(code)
          const replacedCode = replace(code)
          if (replacedCode !== code) {
            magicString.overwrite(0, code.length, replacedCode)
            return {
              code: magicString.toString(),
              map: magicString.generateMap({ hires: true }),
            }
          }
        }
      }
      return null
    }
  }
}
