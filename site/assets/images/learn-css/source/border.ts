import { ink, label, path, plate, rect, tint } from './plate'

// Enlarge the borders equally on both lists. The 72-unit interiors
// remain identical, so only the two internal seams change the height.
function list(x: number, separate: boolean) {
  const stroke = 4
  const line = separate ? 2 * stroke : stroke
  const height = 3 * 72 + 2 * line + 2 * stroke
  const frame = tint(ink.blue, 75)
  const seam = 116 + stroke + 72 + line / 2
  return label(x + 120, 62, separate ? 'li' : 'li + li', 26)
    + rect(x, 116, 240, height, frame)
    + ['logo.svg', 'hero.avif', 'cover.webp'].map((file, i) => {
      const y = 116 + stroke + i * (72 + line)
      return rect(x + stroke, y, 240 - 2 * stroke, 72, ink.base)
        + label(x + 26, y + 36, file, 22, ink.text, 'start')
    }).join('')
    + path(`M${x + 239} ${seam}h27V414H${x + 209}`, ink.muted, '', 1.5)
    + rect(x + 234, seam - 5, 10, 10, ink.text, 'none', 5)
    + label(x + 120, 414, separate ? '1px + 1px' : '1px', 24)
}

export default plate('border', list(58, true) + list(396, false))
