import { ink, label, path, plate, rect, tint } from './plate'

function pair(x: number, a: number, b: number, result: number) {
  const edge = 212, next = edge + 3 * result
  const width = 144, line = x + width + 17
  return label(x + width / 2, 79, a + ' / ' + b, 21, ink.muted)
    + rect(x, edge - 84, width, 84, tint(ink.blue, 13), tint(ink.blue, 55), 3)
    + rect(x, next, width, 84, tint(ink.violet, 13), tint(ink.violet, 55), 3)
    + (result < 0 ? rect(x, next, width, edge - next, tint(ink.red, 20), tint(ink.red, 60)) : '')
    + label(x + width / 2, edge - 54, 'p', 25)
    + label(x + width / 2, next + 54, 'h2', 25)
    + path(`M${line - 5} ${edge}h10m-5 0V${next}m-5 0h10`, ink.text)
    + path(`M${x + width} ${edge}h12M${x + width} ${next}h12`, ink.muted, '3 3')
    + label(x + width / 2, 418, result + 'px', 26)
}
export default plate('margin',
  label(360, 36, 'margin-bottom / margin-top  (px)', 19)
  + pair(54, 16, 24, 24)
  + pair(276, 16, -10, 6)
  + pair(498, -6, -10, -10)
  + path('M248 73V440M470 73V440', ink.line, '4 5'))
