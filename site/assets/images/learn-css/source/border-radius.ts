import { ink, label, path, plate, tint } from './plate'

// The left radii use the full height. Draw the two actual outlines and
// the centres of the arcs at opposite ends of the top edge.
function shape(x: number, h: number) {
  const scale = 1.75, y = 160
  const factor = h / 96
  const r = 72 * factor * scale, s = 24 * factor * scale
  const height = h * scale
  const large = `a${r} ${r} 0 0 1 ${r} -${r}`
  const corner = `a${s} ${s} 0 0 1`
  const d = `M${x} ${y + r}${large}h${280 - r - s}${corner} ${s} ${s}v${height - 2 * s}${corner} -${s} ${s}h${2 * s - 280}${corner} -${s} -${s}Z`
  const color = h === 96 ? ink.blue : ink.violet
  return label(x + 140, 115, '160 × ' + h, 22)
    + path(`M${x} ${y}h280v${height}h-280Z`, ink.line, '5 5')
    + `<path d="${d}" fill="${tint(color, 12)}" stroke="${color}" stroke-width="2" />`
    + path(`M${x + r} ${y}v${r}h-${r}M${x + 280 - s} ${y}v${s}h${s}`, color, '5 4', 1.5)
    + label(x + r * .55, y + r - 22, 72 * factor + 'px', 20)
    + label(x + 266 - s, y + s, 24 * factor + 'px', 20, ink.text, 'end')
    + path(`M${x + s} ${y + r}v${s}`, color, '5 4', 1.5)
    + label(x + s + 14, y + r + s / 2, 24 * factor + 'px', 20, ink.text, 'start')
    + label(x + 140, 399, 72 * factor + ' + ' + 24 * factor + ' = ' + h, 23)
}

export default plate('border-radius',
  label(360, 54, 'border-radius: 72px 24px 24px 24px', 24)
  + shape(56, 96) + shape(384, 80))
