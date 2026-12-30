export function styleText(css: string) {
  // HTML closes raw-text elements even inside CSS strings. Reuse an existing
  // odd escaping backslash so the replacement preserves the CSS string value.
  return css.replace(/(\\*)<\/style/gi, (match, escapes: string) => {
    return escapes.slice(0, escapes.length - escapes.length % 2)
      + '\\3c ' + match.slice(escapes.length + 1)
  })
}
