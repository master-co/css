import { ink, label, path, plate, rect, tint } from './plate'

// The two fonts stay at the same scale. Only the line boxes change.
// At 2.8× a one-pixel dotted border occupies a 2.8-unit strip.
function lines(x: number, factor: number) {
  const scale = 2.8, y = 122
  const first = 24 * factor, second = 15 * factor
  const gap = y + first * scale
  const lower = gap + scale
  return label(x + 140, 63, 'line-height: ' + factor, 23)
    + rect(x, y, 280, first * scale, tint(ink.blue, 14))
    + rect(x, lower, 280, second * scale, tint(ink.violet, 12))
    + path(`M${x} ${gap + scale / 2}h280`, ink.muted, '2.8 4', scale)
    + label(x + 9, y + first * scale / 2, 'Harbor', 24 * scale, ink.text, 'start')
    + label(x + 9, lower + second * scale / 2, 'Gate 09', 15 * scale, ink.text, 'start')
    + label(x + 140, 356, factor === 1 ? '24 + 1 + 15' : '38.4 + 1 + 24', 23, ink.muted)
    + label(x + 140, 406, factor === 1 ? '40px' : '63.4px', 28)
}

export default plate('line-height', lines(52, 1) + lines(388, 1.6))
