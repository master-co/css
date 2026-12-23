// Selector states: the template a class's selector suffix becomes, its structure check
// and its priority, as the engine's state.rs and render.rs and the lexer's selector.rs
// compute them. `&` stands for the class selector.
import { nativeContent, splitTopLevel } from './class-syntax'
import { DELIM, DIMENSION, FUNCTION, IDENT, isNameCodePoint, NUMBER, PERCENTAGE, STRING, tokenize, type Token } from './css-syntax'
import { asciiLowercase, trim } from './text'

export const isDelimiter = (token: Token | undefined, values: string) => token?.kind === DELIM && values.includes(token.value)

/** Top-level selector list branches, each trimmed. */
export function splitSelectorList(source: string) {
  const tokens = tokenize(source)
  const branches: string[] = []
  let cursor = 0
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (token.close >= 0) {
      index = token.close
    } else if (isDelimiter(token, ',')) {
      branches.push(trim(source.slice(cursor, token.start)))
      cursor = token.end
    }
  }
  branches.push(trim(source.slice(cursor)))
  return branches
}

export const LEGACY_PSEUDO_ELEMENTS = ['before', 'after', 'first-line', 'first-letter']

/** Nesting `&` tokens outside attribute selectors as `[start, end, inside a function or parentheses]`. */
function nestingSelectorRanges(source: string) {
  const tokens = tokenize(source)
  const ranges: [number, number, boolean][] = []
  let open = 0
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (isDelimiter(token, '[') && token.close >= 0) index = token.close
    else if (isDelimiter(token, '&')) ranges.push([token.start, token.end, index < open])
    else open = Math.max(open, token.close)
  }
  return ranges
}

/** Each top-level `&` replaced by every branch in turn, the first varying slowest, as `substitute_nesting_branches`. */
function substituteNestingBranches(source: string, parents: string[]) {
  const ranges = nestingSelectorRanges(source)
  const count = parents.length ** ranges.length
  if (!ranges.length || ranges.some((range) => range[2]) || !(count >= 1 && count <= 64)) return
  let selectors = ['']
  let cursor = 0
  for (const [start, end] of ranges) {
    const text = source.slice(cursor, start)
    selectors = selectors.flatMap((prefix) => parents.map((parent) => prefix + text + parent))
    cursor = end
  }
  return selectors.map((selector) => selector + source.slice(cursor))
}

/** Whether a selector names a pseudo-element: `::name`, or one of the four CSS 2 spells with one colon. */
function hasPseudoElement(selector: string) {
  const tokens = tokenize(selector)
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    const next = tokens[index + 1]
    if (isDelimiter(token, '[') && token.close >= 0) index = token.close
    else if (isDelimiter(token, ':') && next?.start === token.end && (isDelimiter(next, ':')
      || (next.kind === IDENT && LEGACY_PSEUDO_ELEMENTS.includes(asciiLowercase(next.value))))) return true
  }
  return false
}

/** Whether another part of the same compound touches the token before it, as in `.x&`. */
function followsCompoundPart(tokens: Token[], index: number) {
  const previous = tokens[index - 1]
  return previous?.end === tokens[index].start && previous.kind !== FUNCTION && !isDelimiter(previous, '(,>+~|')
}

/** Whether a selector is complex or starts with a type selector, so it cannot follow another part of a compound. */
function cannotFollow(selector: string) {
  const tokens = tokenize(selector)
  let end = 0
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (index ? token.start > end || isDelimiter(token, '>+~') : token.kind === IDENT || isDelimiter(token, '*|>+~')) return true
    if (token.close >= 0) index = token.close
    end = tokens[index].end
  }
  return false
}

/**
 * Replaces each nesting `&` outside attribute selectors; undefined when there is none. A parent list goes in
 * `:is()`, unless a branch names a pseudo-element, which `:is()` cannot hold: then each top-level `&` distributes.
 * A parent that cannot follow another part of a compound also goes in `:is()` there. Programs already write a type
 * selector before the `&` it follows, `&div` as `div&`.
 */
export function replaceNestingSelector(source: string, parent: string): string | undefined {
  const branches = splitSelectorList(parent)
  if (branches.length > 1 && branches.some(hasPseudoElement)) {
    const distributed = splitSelectorList(source).map((branch) => substituteNestingBranches(branch, branches))
    if (distributed.every(Boolean)) return distributed.flat().join(',')
  }
  const replacement = branches.length > 1 ? `:is(${parent})` : parent
  const tokens = tokenize(source)
  let result = ''
  let cursor = 0
  let attributes = 0
  for (const [index, token] of tokens.entries()) {
    if (isDelimiter(token, '[')) attributes++
    else if (isDelimiter(token, ']')) attributes && attributes--
    else if (isDelimiter(token, '&') && !attributes) {
      result += source.slice(cursor, token.start)
        + (followsCompoundPart(tokens, index) && cannotFollow(replacement) ? `:is(${replacement})` : replacement)
      cursor = token.end
    }
  }
  return cursor ? result + source.slice(cursor) : undefined
}

/** A nested selector list placed in its parent, as CSS nesting reads it: a branch without `&` is relative to it. */
export function nestSelector(source: string, parent: string) {
  const branches = splitSelectorList(source)
  const nested = (branch: string) => nestingSelectorRanges(branch).length
  const relative = branches.every(nested) ? source : branches.map((branch) => nested(branch) ? branch : `& ${branch}`).join(',')
  return replaceNestingSelector(relative, parent) ?? relative
}

/** Rejects definite token structure errors, without a browser capability allowlist. */
export function validSelectorStructure(source: string) {
  if (nativeContent(source) === undefined || splitSelectorList(source).includes('')) return false
  const tokens = tokenize(source)
  let open = 0
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    const next = tokens[index + 1]
    const touching = next?.start === token.end
    // These are never part of a selector outside a function's arguments or an attribute: `&.5`, `[open]1`, `:hover%`.
    if (index >= open && (token.kind === NUMBER || token.kind === DIMENSION || token.kind === PERCENTAGE || token.kind === STRING
      || isDelimiter(token, '%$^=?`'))) return false
    open = Math.max(open, token.close)
    if (token.kind !== DELIM) continue
    if (token.value === '[') {
      if (token.close < 0) return false
      index = token.close
    } else if (token.value === '.' || token.value === '#') {
      if (next?.kind !== IDENT) return false
    } else if ('<;{}@!/'.includes(token.value)) {
      // `!` and `/` never belong to a selector: `:hover!`, `:hover/2`.
      return false
    } else if ('>+~'.includes(token.value)) {
      // A combinator joins two compounds, so one must follow it: `&+` and `&>` are never selectors.
      if (!next || isDelimiter(next, ',)>+~')) return false
    } else if (token.value === '*') {
      // The universal selector starts a compound: `&*` is not one.
      if (followsCompoundPart(tokens, index)) return false
    } else if (token.value === '&') {
      // So does a type selector: `&div` would name another class.
      if (touching && (next.kind === IDENT ? !'-_'.includes(source[next.start]) : next.value === '|' && source[next.end] !== '|')) return false
    } else if (token.value === ':') {
      // A pseudo selector names an identifier or function: `:1|1|auto` never is one.
      const previous = tokens[index - 1]
      const element = isDelimiter(previous, ':') && previous.end === token.start
      if (!touching || !(next.kind === IDENT || next.kind === FUNCTION || (!element && isDelimiter(next, ':')))) return false
    }
  }
  return true
}

/** Functions whose argument is a selector list or an An+B, such as `2n_+_1_of_.a`. */
const SPACED_FUNCTION = /^(?:is|where|not|has|host(?:-context)?|slotted|nth-(?:last-)?(?:child|of-type))$/i
/** A CSS escape: up to six hex digits and one whitespace, or any code point. */
const ESCAPE = /\\(?:[\da-f]{1,6}[\t\n\f\r ]?|[^]?)/iuy

/** Turns each `_` that stands for a space into one, except inside attributes, strings, escapes and other functions' arguments. */
function replaceSelectorUnderscores(source: string) {
  const tokens = tokenize(source)
  const protectedRanges = new Map<number, number>()
  for (let index = 0; index < tokens.length; index++) {
    const { kind, value, start, end, close } = tokens[index]
    if (kind === STRING) {
      protectedRanges.set(start, end)
    } else if (close >= 0 && (kind === FUNCTION ? !SPACED_FUNCTION.test(value) : value === '[')) {
      protectedRanges.set(end, tokens[close].start)
      index = close
    }
  }
  let output = ''
  let cursor = 0
  while (cursor < source.length) {
    const end = protectedRanges.get(cursor) ?? 0
    // The range of `:foo()` is empty.
    if (end > cursor) {
      output += source.slice(cursor, end)
      cursor = end
      continue
    }
    if (source.startsWith('/*', cursor)) {
      const close = source.indexOf('*/', cursor + 2)
      const commentEnd = close < 0 ? source.length : close + 2
      output += source.slice(cursor, commentEnd)
      cursor = commentEnd
      continue
    }
    const unit = source.charCodeAt(cursor)
    if (unit === 0x5c) {
      ESCAPE.lastIndex = cursor
      output += ESCAPE.exec(source)![0]
      cursor = ESCAPE.lastIndex
      continue
    }
    output += unit === 0x5f && isSpaceUnderscore(source, tokens, cursor) ? ' ' : source[cursor]
    cursor++
  }
  return output
}

/** Whether a single `_` parts two pieces of a selector, rather than ending a name or starting a list or name. */
function isSpaceUnderscore(source: string, tokens: ReturnType<typeof tokenize>, cursor: number) {
  if (source[cursor - 1] === '_' || source[cursor + 1] === '_') return false
  let before: string | undefined
  for (let index = tokens.length - 1; index >= 0; index--) {
    if (tokens[index].start < cursor) {
      before = source[Math.min(tokens[index].end, cursor) - 1]
      break
    }
  }
  if (before !== undefined && '(.:#|'.includes(before)) return false
  const next = tokens.find((token) => token.end > cursor + 1)
  if (!next) return false
  const after = source[Math.max(next.start, cursor + 1)]
  return after !== undefined && !'),|'.includes(after)
}

/** Whether a character right after a class name joins it. `_` spells the descendant space. */
const continuesName = (unit: number) => (unit !== 0x5f && isNameCodePoint(unit)) || unit === 0x5c || unit === 0x7c

/**
 * The template of a selector suffix, `&` before each top-level branch; undefined when a branch would continue the
 * class name instead of selecting from the class: the tag name in `:hover,a`, or the word in `block!important`.
 */
export function selectorTokenToTemplate(selectorToken: string) {
  const branches = splitTopLevel(replaceSelectorUnderscores(selectorToken), ',')
  if (branches.some((branch) => trim(branch) && continuesName(branch.charCodeAt(0)))) return
  // An empty branch stays empty, so `a.b,` is an empty list item rather than the bare class.
  return branches.map((branch) => trim(branch) ? `&${branch}` : '').join(',')
}

const STATE_PRIORITIES: Record<string, number> = { hover: 1, focus: 2, 'focus-visible': 2, active: 3, disabled: 4 }
const statePriority = (name: string) => Object.hasOwn(STATE_PRIORITIES, name) ? STATE_PRIORITIES[name] : 0
const isIdentifierCharacter = (unit: number) => (unit >= 0x30 && unit <= 0x39) || (unit >= 0x41 && unit <= 0x5a) || (unit >= 0x61 && unit <= 0x7a) || unit === 0x2d || unit === 0x5f

/** Interaction states in a selector, so hover precedes focus, active and disabled. */
export function selectorPriority(selector: string | undefined) {
  if (selector === undefined) return 0
  let total = 0
  let quote = ''
  let index = 0
  while (index < selector.length) {
    const character = selector[index]
    if (quote) {
      index++
      if (character === '\\') {
        if (index < selector.length) index++
      } else if (character === quote) {
        quote = ''
      }
      continue
    }
    if (character === '"' || character === "'") {
      quote = character
      index++
      continue
    }
    if (character === '[') {
      const close = selector.indexOf(']', index + 1)
      if (close >= 0) {
        total += statePriority(trim(selector.slice(index + 1, close)))
        index = close + 1
        continue
      }
    }
    if (isIdentifierCharacter(selector.charCodeAt(index))) {
      const start = index++
      while (isIdentifierCharacter(selector.charCodeAt(index))) index++
      total += statePriority(selector.slice(start, index))
      continue
    }
    index++
  }
  return total
}
