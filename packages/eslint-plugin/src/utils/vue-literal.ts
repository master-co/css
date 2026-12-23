import type { MasterCSSToolingSession } from '@master/css-tooling'
import type { RuleContext } from '@typescript-eslint/utils/ts-eslint'
import { decodeHTMLAttribute, type HTMLAttributeText } from './html-attribute'

const attributes = new WeakMap<object, { text: string, decoded: HTMLAttributeText }>()

// Vue parses JavaScript after HTML character-reference decoding, but reports AST
// ranges in the original file. Map through the enclosing attribute as a whole so
// reference lookahead and encoded JavaScript delimiters retain their real spans.
export function resolveVueLiteral(node: any, sourceCode: RuleContext<any, any[]>['sourceCode'], tooling: Pick<MasterCSSToolingSession, 'decodeHTMLAttribute'>) {
  let container = node.parent
  while (container && container.type !== 'VExpressionContainer') container = container.parent
  if (container?.parent?.type !== 'VAttribute') return
  const [attributeStart, attributeEnd] = container.range
  const attribute = sourceCode.text.slice(attributeStart, attributeEnd)
  const quote = attribute[0] === '"' || attribute[0] === "'" ? attribute[0] : ''
  const start = attributeStart + (quote ? 1 : 0)
  const end = attributeEnd - (quote ? 1 : 0)
  const text = sourceCode.text.slice(start, end)
  let cached = attributes.get(container)
  if (!cached || cached.text !== text) {
    cached = { text, decoded: decodeHTMLAttribute(text, quote, tooling) }
    attributes.set(container, cached)
  }
  const { decoded } = cached
  const from = decoded.decodedOffset(node.range[0] - start, false)
  const to = decoded.decodedOffset(node.range[1] - start, true)
  if (from === undefined || to === undefined) return
  const raw = decoded.value.slice(from, to)
  const expected = node.type === 'TemplateElement' ? '`' + node.value.raw + '`' : node.raw
  if (raw !== expected) return
  return {
    raw,
    sourceRange(a: number, b: number): [number, number] {
      const [first, last] = decoded.sourceRange(from + a, from + b)
      return [start + first, start + last]
    },
    encode: decoded.encode
  }
}
