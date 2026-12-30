import { ink, label, path, plate, rect, tint } from './plate'

// Anchor the text by its baseline, so the dashed rule touches both runs.
function price(y: number, last: boolean) {
  const baseline = y + (last ? 52 : 0)
  const word = (x: number, bottom: number, value: string, size: number) =>
    label(x, bottom, value, size, ink.text, 'start').replace('central', 'alphabetic')
  return label(58, y - (last ? 80 : 104), 'align-items: ' + (last ? 'last baseline' : 'baseline'), 21, ink.muted, 'start')
    + rect(145, baseline - 78, 146, 104, tint(ink.blue, 12), tint(ink.blue, 45), 4)
    + rect(311, y - 39, 249, 104, tint(ink.violet, 10), tint(ink.violet, 45), 4)
    + word(145, baseline, '$24', 80)
    + word(311, y, 'per member', 40)
    + word(311, y + 52, 'per month', 40)
    + path(`M80 ${baseline}H626`, ink.blue, '5 4', 1.5)
    + path(`M72 ${baseline - 6}l6 6 -6 6M634 ${baseline - 6}l-6 6 6 6`, ink.blue, '', 2)
}

export default plate('align-items',
  price(140, false)
  + path('M58 239H662', ink.line)
  + price(356, true))
