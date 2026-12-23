import { analyzeCSSDependencies } from '../node-compiler'

/** A final stylesheet a server-rendered page may link, as `@master/css-server` reads it. */
export interface MasterCSSLinkedStylesheet {
  readonly href: string
  readonly css: string
  /** Import specifiers of the listed stylesheets it imports, in order, relative to `href`. */
  readonly imports: readonly string[]
}

/** Describes final adapter CSS and which of `stylesheetURLs` it imports. */
export function describeLinkedStylesheet(css: string, href: string, stylesheetURLs: readonly string[] = []): MasterCSSLinkedStylesheet {
  // Browsers ignore a URL that does not parse, and no listed stylesheet has it.
  const base = URL.parse(href, 'https://master-css-delivery.invalid/')?.href ?? 'https://master-css-delivery.invalid/'
  const listed = new Set(stylesheetURLs.map(url => URL.parse(url, base)?.href))
  listed.delete(undefined)
  const imports = analyzeCSSDependencies(css).imports
    .map(imported => imported.source)
    .filter(specifier => listed.has(URL.parse(specifier, base)?.href))
  return { href, css, imports }
}
