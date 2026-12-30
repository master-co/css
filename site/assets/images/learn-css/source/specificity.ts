import { ink, label, path, plate, rect, tint } from './plate'

const columns = [388, 492, 596]
function selector(y: number, name: string, weights: number[], accent: string) {
  return label(60, y, name, 24, ink.text, 'start')
    + weights.map((n, i) => {
      const x = columns[i]
      const tone = n ? accent : ink.line
      return rect(x - 38, y - 26, 76, 52, n ? tint(tone, 19) : 'none', tone, 8)
        + label(x, y, n.toString(), 26, n ? ink.text : ink.muted)
    }).join('')
}

// The border thickness is in the same 8:5 ratio as the second state.
function tile(x: number, name: string, thickness: number, color: string) {
  return rect(x, 344, 220, 94, tint(color, 72), 'none', 16)
    + rect(x + thickness, 344 + thickness, 220 - 2 * thickness, 94 - 2 * thickness, ink.base, 'none', 16 - thickness)
    + label(x + 110, 391, name + ' · ' + thickness + 'px', 25)
}

export default plate('specificity',
  label(60, 54, '@layer utilities', 23, ink.muted, 'start')
  + columns.map((x, i) => label(x, 54, ['#b', '.sample', 'div'][i], 20, ink.muted)).join('')
  + path('M60 84H634')
  + selector(132, ':where(div)', [0, 0, 0], ink.line)
  + selector(203, '.sample', [0, 1, 0], ink.blue)
  + selector(274, ':is(#b, aside)', [1, 0, 0], ink.violet)
  + tile(110, 'A', 8, ink.blue)
  + tile(390, 'B', 5, ink.violet))
