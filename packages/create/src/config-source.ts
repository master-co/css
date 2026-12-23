// Locate structure in JavaScript and TypeScript config files without a parser:
// brackets are matched while strings, template literals, regular expressions and
// comments are skipped.

/** A config edit setup cannot make safely; the user applies it by hand. */
export class ManualSetupStep extends Error {}

/** Whether a `/` at `index` starts a regular expression rather than a division. */
function startsRegex(source: string, index: number) {
  const before = source.slice(0, index).trimEnd()
  return !before
    || /[(,=:[!&|?{;+\-*%~^<>]$/.test(before)
    || /(?:^|[^\w$.])(?:return|typeof|case|in|of|await|void|delete|default)$/.test(before)
}

/** The index after the code construct starting at `index` that is not code: a string, template literal, regular expression or comment. */
function skipNonCode(source: string, index: number): number | undefined {
  const char = source[index]
  if (char === '/' && source[index + 1] === '/') {
    const end = source.indexOf('\n', index)
    return end === -1 ? source.length : end
  }
  if (char === '/' && source[index + 1] === '*') {
    const end = source.indexOf('*/', index + 2)
    return end === -1 ? source.length : end + 2
  }
  if (char === '/' && startsRegex(source, index)) {
    let cursor = index + 1
    let inClass = false
    while (cursor < source.length && source[cursor] !== '\n') {
      if (source[cursor] === '\\') cursor++
      else if (source[cursor] === '[') inClass = true
      else if (source[cursor] === ']') inClass = false
      else if (source[cursor] === '/' && !inClass) return cursor + 1
      cursor++
    }
    return
  }
  if (char === '\'' || char === '"') {
    let cursor = index + 1
    while (cursor < source.length && source[cursor] !== char && source[cursor] !== '\n') cursor += source[cursor] === '\\' ? 2 : 1
    return cursor + 1
  }
  if (char === '`') {
    let cursor = index + 1
    while (cursor < source.length && source[cursor] !== '`') {
      if (source[cursor] === '\\') cursor += 2
      else if (source[cursor] === '$' && source[cursor + 1] === '{') {
        const end = matchingBracket(source, cursor + 1)
        if (end === undefined) return source.length
        cursor = end + 1
      } else cursor++
    }
    return cursor + 1
  }
}

const closers: Record<string, string> = { '{': '}', '[': ']', '(': ')' }

/**
 * `source` with everything that is not code replaced by spaces, so a search finds
 * code only and every index stays the same. `strings` keeps quoted strings.
 */
export function codeOf(source: string, options: { strings?: boolean } = {}): string {
  let code = ''
  let cursor = 0
  while (cursor < source.length) {
    const end = skipNonCode(source, cursor)
    if (end === undefined) {
      code += source[cursor++]
      continue
    }
    const text = source.slice(cursor, end)
    code += options.strings && /^['"]/.test(text) ? text : text.replace(/[^\n]/g, ' ')
    cursor = end
  }
  return code
}

/** The index of the bracket that closes the one at `open`. */
export function matchingBracket(source: string, open: number): number | undefined {
  const stack = [closers[source[open]]]
  let cursor = open + 1
  while (cursor < source.length) {
    const skipped = skipNonCode(source, cursor)
    if (skipped !== undefined) {
      cursor = skipped
      continue
    }
    const char = source[cursor]
    if (closers[char]) stack.push(closers[char])
    else if (char === '}' || char === ']' || char === ')') {
      if (stack.pop() !== char) return undefined
      if (!stack.length) return cursor
    }
    cursor++
  }
}

/** The end of the expression starting at `start`: before the first `;`, or line break, outside brackets, and before a trailing comment. */
export function expressionEnd(source: string, start: number): number {
  let cursor = start
  let end = start
  while (cursor < source.length) {
    const char = source[cursor]
    if (char === ';' || char === '\n') break
    const comment = char === '/' && (source[cursor + 1] === '/' || source[cursor + 1] === '*')
    let next = skipNonCode(source, cursor)
    if (next === undefined && closers[char]) {
      const close = matchingBracket(source, cursor)
      if (close === undefined) return source.length
      next = close + 1
    }
    cursor = next ?? cursor + 1
    if (!comment && /\S/.test(char)) end = cursor
  }
  return end
}

/** Whether a config is a CommonJS module, which setup must not give ES imports. */
export function isCommonJS(source: string) {
  const code = codeOf(source)
  return /\bmodule\.exports\s*=|\bexports\.[\w$]+\s*=/.test(code) && !/^\s*(?:import|export)\b/m.test(code)
}

/** Whether `name` is an identifier of the module, so an import of that name would redeclare it. */
export function usesIdentifier(source: string, name: string) {
  return new RegExp(`(?<![\\w$.])${name}(?![\\w$])`).test(codeOf(source))
}

/** The name a module exports as its default through a binding. */
function exportedBinding(code: string) {
  return /\bexport\s+default\s+([A-Za-z_$][\w$]*)(?![\w$]|\s*[.([`]|[^\S\n]+(?!satisfies\b|as\b)[\w$])/.exec(code)?.[1]
    ?? /\bexport\s*\{[^}]*?([A-Za-z_$][\w$]*)\s+as\s+default\b/.exec(code)?.[1]
}

/** Where the value of the variable `name` starts. */
export function bindingValue(source: string, name: string): number | undefined {
  const binding = new RegExp(`\\b(?:const|let|var)\\s+${name.replace(/\$/g, '\\$')}(?![\\w$])[^=;]*=(?!>)\\s*`).exec(codeOf(source, { strings: true }))
  return binding ? binding.index + binding[0].length : undefined
}

/**
 * The `{` of the exported config object: the object passed to `defineConfig(` (or
 * the named factory), an exported object literal, or the object bound to the
 * exported name.
 */
export function findConfigObject(source: string, factories: readonly string[] = ['defineConfig']): number | undefined {
  const code = codeOf(source)
  const call = `(?:${factories.join('|')})\\(\\s*`
  const exported = new RegExp(`\\bexport\\s+default\\s+(?:${call})?\\{`).exec(code)
  if (exported) return exported.index + exported[0].length - 1
  const name = exportedBinding(code)
  const value = name && !factories.includes(name) ? bindingValue(source, name) : undefined
  if (value !== undefined) {
    const object = new RegExp(`^(?:${call})?\\{`).exec(code.slice(value))
    return object ? value + object[0].length - 1 : undefined
  }
  const factory = new RegExp(`\\b${call}\\{`).exec(code)
  if (factory) return factory.index + factory[0].length - 1
}

/** What an object literal declares for a property: where its value starts, or `'unknown'` for any other form that sets it. */
export function findProperty(source: string, open: number, name: string): number | 'unknown' | undefined {
  const close = matchingBracket(source, open)
  if (close === undefined) return 'unknown'
  const code = codeOf(source, { strings: true })
  const key = new RegExp(`^(?:${name}(?![\\w$])|(['"])${name}\\1|\\[\\s*(['"])${name}\\2\\s*\\])`)
  let found: number | 'unknown' | undefined
  let start = open + 1
  while (start < close) {
    let end = start
    while (end < close && source[end] !== ',') {
      const skipped = skipNonCode(source, end)
      if (skipped !== undefined) end = skipped
      else if (closers[source[end]]) end = (matchingBracket(source, end) ?? close) + 1
      else end++
    }
    const member = code.slice(start, end)
    const at = start + member.length - member.trimStart().length
    const text = code.slice(at, end)
    const match = key.exec(text)
    if (match) {
      const colon = /^\s*:\s*/.exec(text.slice(match[0].length))
      found = colon ? at + match[0].length + colon[0].length : 'unknown'
    } else if (new RegExp(`^(?:get|async)\\s+${name}\\b`).test(text) || (found === undefined && text.startsWith('...'))) {
      // A spread can set the property, and a property added before it would be replaced.
      found = 'unknown'
    }
    start = end + 1
  }
  return found
}

/**
 * Add `entry` first to the top-level array property `name` of the config object,
 * creating the property when it is missing. Returns undefined when there is no config
 * object, or when it sets the property in a form other than an array literal.
 */
export function addToConfigArray(source: string, name: string, entry: string, options: { factories?: readonly string[], entryIndent: string, propertyIndent: string }): string | undefined {
  const open = findConfigObject(source, options.factories)
  if (open === undefined) return
  const value = findProperty(source, open, name)
  if (value === undefined) return `${source.slice(0, open + 1)}\n${options.propertyIndent}${name}: [${entry}],${source.slice(open + 1)}`
  if (value === 'unknown' || source[value] !== '[') return
  return `${source.slice(0, value + 1)}\n${options.entryIndent}${entry},${source.slice(value + 1)}`
}
