import type { SourceElement } from './source-handler'

/** Replaces `html.slice(start, end)`; equal offsets insert. */
export interface SourceEdit {
  readonly start: number
  readonly end: number
  readonly text: string
}

export function applySourceEdits(html: string, edits: readonly SourceEdit[]) {
  let result = ''
  let offset = 0
  for (const { start, end, text } of [...edits].sort((a, b) => a.start - b.start || a.end - b.end)) {
    result += html.slice(offset, start) + text
    offset = end
  }
  return result + html.slice(offset)
}

export function escapeAttributeValue(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
}

/** Writes an opening tag from attributes in their source form, whose character references are kept. */
export function openingTag(name: string, attributes: Readonly<Record<string, string>>) {
  const source = Object.entries(attributes)
    .map(([name, value]) => value === '' ? ` ${name}` : ` ${name}="${value.replace(/"/g, '&quot;')}"`)
    .join('')
  return `<${name}${source}>`
}

/** Replaces the content of an element, and attributes that change; `undefined` removes one. */
export function replaceElement(
  html: string,
  { element, start, contentStart, contentEnd, closed }: SourceElement,
  content: string,
  changes: Readonly<Record<string, string | undefined>> = {}
): SourceEdit {
  const attributes = { ...element.attribs }
  let changed = false
  for (const [name, value] of Object.entries(changes)) {
    if (attributes[name] === value) continue
    changed = true
    if (value === undefined) delete attributes[name]
    else attributes[name] = value
  }
  return {
    start,
    end: contentEnd,
    text: (changed ? openingTag(element.name, attributes) : html.slice(start, contentStart))
      + content
      + (closed ? '' : `</${element.name}>`)
  }
}

export function removeElement({ start, end }: SourceElement): SourceEdit {
  return { start, end, text: '' }
}
