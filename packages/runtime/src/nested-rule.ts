// Browsers find the elements a new style rule may match by its selector, but Chromium
// restyles the whole document for a new conditional group rule. A style rule that holds
// its conditions inserts as cheaply as one without them and matches the same elements
// with the same specificity and order.

const CONDITIONAL_RULE = /^((?:@(?:media|supports|container|starting-style)[^{}"'\\]*\{)+)((?:[^@{}"'\\]|\\.|"[^"\\]*"|'[^'\\]*')+)\{([^{}]*\}+)$/s

/** Without nested declarations, browsers drop declarations nested in a condition or move them. */
const NESTED_DECLARATIONS = 'CSSNestedDeclarations' in globalThis

/** `@media (…){.a{…}}` as `.a{@media (…){…}}`, or nothing for a rule of any other shape. */
export function nestConditions(text: string) {
  if (!NESTED_DECLARATIONS || text[0] !== '@') return
  const match = CONDITIONAL_RULE.exec(text)
  return match ? `${match[2]}{${match[1]}${match[3]}` : undefined
}
