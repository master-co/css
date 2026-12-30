import { ink, label, path, plate, rect, tint } from './plate'

const selectors = { reset: '#label', app: '.sample' }
type Layer = keyof typeof selectors

function example(y: number, first: Layer, last: Layer) {
  const rule = (x: number, layer: Layer, winner: boolean) => {
    const swatch = layer === 'reset' ? 'purple' : 'teal'
    const role = layer === 'reset' ? ink.violet : ink.green
    return rect(x, y + 52, 197, 87, winner ? tint(role, 12) : 'none', winner ? role : ink.line, 9)
      + label(x + 98.5, y + 78, layer, 20, ink.muted)
      + label(x + 98.5, y + 111, selectors[layer], 24)
      + (winner ? rect(544, y + 78, 34, 34, swatch, role, 17) + label(595, y + 94, swatch, 22, ink.text, 'start') : '')
  }
  return label(43, y, '@layer ' + first + ', ' + last + ';', 25, ink.text, 'start')
    + rule(43, first, false)
    + rule(272, last, true)
    + path(`M469 ${y + 95}h54m-7 -7 7 7-7 7`, ink.muted, '', 1.5)
}

export default plate('cascade-order',
  example(53, 'reset', 'app')
  + path('M43 239H677', ink.line)
  + example(294, 'app', 'reset'))
