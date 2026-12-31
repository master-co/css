/** CSS tokens that can hold a `<`, apart from the operator itself: an escape, a comment, a string and an unquoted URL. */
const TOKEN = /\\[^]|\/\*[^]*?(?:\*\/|$)|"(?:\\[^]|[^"\\])*"?|'(?:\\[^]|[^'\\])*'?|\burl\(\s*(?!["'\s])(?:\\[^]|[^)\\])*|<(?=[a-z/!?])/gi

/**
 * Writes CSS that HTML never reads as markup. A `<style>` ends at `</style`, even in a CSS
 * string, and browsers read its text as markup in places a parser may not foresee, such as
 * SVG or a `<select>`. So nothing in it may look like a tag, whatever the page or its classes.
 */
export function styleText(css: string) {
  if (!/<[a-z/!?]/i.test(css)) return css
  return css.replace(TOKEN, token => token === '<'
    // It compares, as in `(width<calc(40rem))`, so a space may follow.
    ? '< '
    : token === '\\<'
      ? '\\3c '
      : token.replace(/\\[^]|<(?=[a-z/!?])/gi, part => part.endsWith('<') ? '\\3c ' : part))
}
