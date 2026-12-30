// Which classes a page's stylesheets style, and which class names may be utilities.

/** The layers Master CSS writes class rules to, under any parent layer. */
const CLASS_LAYER = /(?:^|\.)(?:base|defaults|components|utilities)(?:\.|$)/

/** An attribute selector, a class, another escape or a character that separates selectors. */
const SELECTOR_TOKEN = /\[(?:"[^"]*"|'[^']*'|[^\]])*\]|\.((?:\\[\da-f]{1,6}\s?|\\.|[\w-]|[^\0-\x7f])+)|\\.|[(),]/gi

const unescape = (name: string) => name.replace(/\\(?:([\da-f]{1,6})\s?|(.))/gi, (_, code: string, character: string) =>
  code ? String.fromCodePoint(parseInt(code, 16)) : character)

/**
 * Adds the classes a selector list has generated rules for. Only those rules name a class
 * with a value, a state or a selector. Any other name may be in a rule of the page's own,
 * such as `.grid > svg`, and has its utility's rule where it is the whole selector.
 */
export function readSelectors(selectorText: string, classNames: Set<string>, conditional = false) {
  let start = 0
  let depth = 0
  let last: RegExpExecArray | undefined
  const finish = (end: number) => {
    if (last && !conditional && selectorText.slice(start, end).trim() === last[0].trim()) classNames.add(unescape(last[1]))
    last = undefined
    start = end + 1
  }
  for (const match of selectorText.matchAll(SELECTOR_TOKEN)) {
    const [token, className] = match
    if (className) {
      last = match
      const name = unescape(className)
      if (/[^a-z\d-]/i.test(name)) classNames.add(name)
    } else if (token === '(') depth++
    else if (token === ')') depth--
    else if (token === ',' && !depth) finish(match.index)
  }
  finish(selectorText.length)
}

interface NestedRule extends CSSRule {
  readonly cssRules?: CSSRuleList
  readonly selectorText?: string
  /** The layer of a block, or of an `@import`. */
  readonly name?: string
  readonly layerName?: string | null
  readonly styleSheet?: CSSStyleSheet | null
  readonly media?: MediaList
  readonly supportsText?: string | null
}

export function readRules(
  sheet: { readonly cssRules: CSSRuleList },
  classNames: Set<string>,
  layered = false,
  conditional = false
) {
  let rules: Iterable<NestedRule>
  try {
    rules = sheet.cssRules
  } catch {
    // Another origin's stylesheet: the engine generates the classes only it has.
    return
  }
  for (const rule of rules) {
    if (layered && rule.selectorText) {
      readSelectors(rule.selectorText, classNames, conditional)
      continue
    }
    const nested = rule.styleSheet ?? rule
    if (!nested.cssRules) continue
    const inLayer = layered || CLASS_LAYER.test(rule.name ?? rule.layerName ?? '')
    const underCondition = conditional || (rule.styleSheet ? !!(rule.media?.mediaText || rule.supportsText) : rule.name === undefined)
    // A condition inside a layer belongs to its classes. One around the layer may leave all of them without styles.
    if (inLayer && !layered && underCondition) continue
    readRules(nested as { cssRules: CSSRuleList }, classNames, inLayer, underCondition)
  }
}

/**
 * Whether a class may be a utility, from the names of static and of parameterized ones and
 * the words tokens end with, as `toClassHeads()` of `@master/css-internal` writes them.
 */
export function createClassTest(classHeads: string | undefined) {
  if (classHeads === undefined) return () => true
  const [names, functions, tokens] = classHeads.split('|').map((list) => new Set(list.split(' ')))
  return (className: string) => {
    // `-m-md` is the negative value of `m-md`.
    const [, negative, head] = /^(-?)([^!*>+~:[@_.#(]*)/.exec(className)!
    if (className[negative.length + head.length] === '(') return !head || functions.has(head)
    if (names.has(negative + head)) return true
    for (let end = head.indexOf('-'); end > 0; end = head.indexOf('-', end + 1)) {
      // `left-panel` has the name of a utility, and no token.
      if (functions.has(head.slice(0, end))) {
        const token = head.slice(end + 1).split('/')[0].replace(/[\d-]+$/, '')
        if (tokens.has(token.slice(token.lastIndexOf('-') + 1))) return true
      }
    }
    return false
  }
}
