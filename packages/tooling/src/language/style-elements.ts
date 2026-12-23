export interface MasterCSSStyleElement {
  /** The value of `lang`, or `css`. */
  readonly language: string
  /** The range of the content. */
  readonly start: number
  readonly end: number
}

// A comment is matched first so that a `<style>` inside it is not found.
const STYLE_ELEMENT = /<!--[\s\S]*?(?:-->|$)|<style\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/style\s*>/gi

/** The `<style>` elements of a Vue, Svelte or Astro source. */
export function collectStyleElements(source: string): MasterCSSStyleElement[] {
  const elements: MasterCSSStyleElement[] = []
  for (const match of source.matchAll(STYLE_ELEMENT)) {
    const [text, attributes, content] = match
    if (content === undefined) continue
    const lang = /(?:^|\s)lang\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'>]+))/i.exec(attributes)
    const start = match.index + text.indexOf('>', '<style'.length + attributes.length) + 1
    elements.push({
      language: (lang?.[1] || lang?.[2] || lang?.[3] || 'css').toLowerCase(),
      start,
      end: start + content.length
    })
  }
  return elements
}
