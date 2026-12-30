import { ink, label, path, plate, rect, tint } from './plate'

// At twice a 16px base, both the half-em dot and the 8px gap span 16.
function badge(x: number, y: number, width: number) {
  return rect(x, y, width, 50, tint(ink.blue, 10), tint(ink.blue, 50), 4)
    + rect(x, y + 17, 16, 16, ink.blue, 'none', 8)
    + rect(x + 16, y, 16, 50, tint(ink.amber, 24))
    + label(x + 32, y + 25, 'online', 32, ink.text, 'start')
    + path(`M${x + 16} ${y - 4}v-12h16v12`, ink.muted)
    + label(x + 24, y - 34, '8px', 18)
}

function words(x: number, y: number, widths: number[]) {
  return widths.map(width => {
    const block = rect(x, y + 14, width, 22, tint(ink.muted, 39), 'none', 5)
    x += width + 16
    return block
  }).join('')
}

export default plate('display',
  label(72, 56, 'display: inline-flex', 22, ink.text, 'start')
  + words(72, 126, [54, 124, 36])
  + badge(334, 126, 148)
  + words(498, 126, [104])
  + path('M72 226H648', ink.line)
  + label(72, 263, 'display: flex', 22, ink.text, 'start')
  + words(72, 283, [54, 124, 36])
  + badge(72, 364, 576)
  + words(72, 416, [104]))
