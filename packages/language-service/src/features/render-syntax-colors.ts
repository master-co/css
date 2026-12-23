import Color from 'colorjs.io'
import type { ColorInformation } from 'vscode-languageserver-protocol'
import type { TextDocument } from 'vscode-languageserver-textdocument'
import type { MasterCSSLanguageColorExpression } from '@master/css-tooling/language'
import type { MasterCSSLanguageService } from '../core'

const colorJsSpaces: Readonly<Record<string, string>> = {
  'display-p3': 'p3',
  'a98-rgb': 'a98rgb',
  'prophoto-rgb': 'prophoto',
  'xyz': 'xyz-d65'
}

function evaluateColorExpression(expression: MasterCSSLanguageColorExpression): Color {
  if (expression.kind === 'literal') {
    const color = new Color(expression.value)
    if (expression.alpha !== undefined) color.alpha *= expression.alpha
    return color
  }
  const color = Color.mix(
    evaluateColorExpression(expression.left),
    evaluateColorExpression(expression.right),
    expression.progress,
    {
      space: colorJsSpaces[expression.space] || expression.space,
      premultiplied: true,
      hue: expression.hue as 'shorter' | 'longer' | 'increasing' | 'decreasing' | undefined
    }
  )
  color.alpha *= expression.alphaMultiplier
  return color
}

/** Maps an offset in `token` back to `raw`, which writes it with backslashes or character references. */
function toRawOffset(session: MasterCSSLanguageService['session'], raw: string, token: string, offset: number) {
  const references = raw.includes('&') && session.decodeHTMLAttribute(raw)
  if (references && references.value === token) {
    return references.spans.find(({ range }) => range.end > offset)?.sourceRange.start ?? raw.length
  }
  let rawOffset = 0
  for (let index = 0; index < offset; index++) {
    if (raw[rawOffset] !== token[index]) rawOffset++
    rawOffset++
  }
  return rawOffset
}

export default async function renderSyntaxColors(
  this: MasterCSSLanguageService,
  document: TextDocument
): Promise<ColorInformation[]> {
  const classPositions = this.getClassPositions(document)
  const candidates = classPositions.map(({ token, range }) => ({
    className: token,
    start: range.start
  }))
  const escapedPositions = classPositions.filter(({ raw, token }) => raw !== token)
  const positionAt = (offset: number) => {
    const escaped = escapedPositions.find(({ range }) => offset >= range.start && offset <= range.end)
    return document.positionAt(escaped
      ? escaped.range.start + toRawOffset(this.session, escaped.raw, escaped.token, offset - escaped.range.start)
      : offset)
  }
  const colors: ColorInformation[] = []
  for (const token of this.session.colorTokens(candidates).tokens) {
    try {
      const color = evaluateColorExpression(token.expression)
      const srgb = color.to('srgb')
      const clamp = (value: number) => Number.isFinite(value)
        ? Math.min(1, Math.max(0, value))
        : 0
      colors.push({
        range: {
          start: positionAt(token.range.start),
          end: positionAt(token.range.end)
        },
        color: {
          red: clamp(srgb.r ?? 0),
          green: clamp(srgb.g ?? 0),
          blue: clamp(srgb.b ?? 0),
          alpha: clamp(Number(srgb.alpha))
        }
      })
    } catch { }
  }
  return colors
}
