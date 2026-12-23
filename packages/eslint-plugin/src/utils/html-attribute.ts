import type { MasterCSSToolingSession } from '@master/css-tooling'
import type { MasterCSSDecodedHTMLAttribute } from '@master/css-tooling/source'

function boundary(mapping: MasterCSSDecodedHTMLAttribute, offset: number, from: 'range' | 'sourceRange', end: boolean) {
  if (offset === 0) return 0
  const to = from === 'range' ? 'sourceRange' : 'range'
  const last = mapping.spans.at(-1)
  if (last && offset === last[from].end) return last[to].end
  let low = 0
  let high = mapping.spans.length
  while (low < high) {
    const middle = (low + high) >>> 1
    const limit = mapping.spans[middle][from].end
    if (limit < offset || (!end && limit === offset)) low = middle + 1
    else high = middle
  }
  const span = mapping.spans[low]
  if (!span || offset < span[from].start) return
  return span?.[to][end ? 'end' : 'start']
}

/** An HTML attribute's text without its delimiters, decoded, with ranges mapped both ways. */
export interface HTMLAttributeText {
  value: string
  /** The decoded offset at a source offset. */
  decodedOffset(offset: number, end: boolean): number | undefined
  /** The source range of a decoded range. */
  sourceRange(start: number, end: number): [number, number]
  /** Encode a replacement for the same delimiter; an empty `quote` is an unquoted value. */
  encode(text: string): string
}

export function decodeHTMLAttribute(text: string, quote: string, tooling: Pick<MasterCSSToolingSession, 'decodeHTMLAttribute'>): HTMLAttributeText {
  const mapping = tooling.decodeHTMLAttribute(text)
  return {
    value: mapping.value,
    decodedOffset: (offset, end) => boundary(mapping, offset, 'sourceRange', end),
    sourceRange(start, end) {
      const first = boundary(mapping, start, 'range', false)
      const last = boundary(mapping, end, 'range', true)
      if (first === undefined || last === undefined) throw new RangeError('The range is outside its HTML attribute.')
      return [first, start === end ? first : last]
    },
    encode(text) {
      return text.replace(quote ? /[&'"]/g : /[&'"<>=`\t\n\f\r ]/g, character => {
        if (character === '&') return '&amp;'
        if (!quote || character === quote) return `&#${character.charCodeAt(0)};`
        return character
      })
    }
  }
}
