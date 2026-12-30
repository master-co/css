import { ink, label, path, plate, rect, tint } from './plate'

// Fifteen 30-unit cells per line at 50px in Plex Mono. Preserve the
// source spaces inside the SVG even though XML usually collapses them.
function schedule(y: number, rows: string[], spaces: number) {
  const h = rows.length * 70
  return rect(204 + 3 * 30, y, spaces * 30, 70, tint(ink.blue, 20))
    + Array.from({ length: 15 }, (_, i) => rect(204 + i * 30, y, 30, h, 'none', ink.line)).join('')
    + rows.map((row, i) =>
      (i === 0 ? '' : path(`M204 ${y + i * 70}h450`))
      + label(204, y + 35 + i * 70, row.replaceAll(' ', '\u00a0'), 50, ink.text, 'start')).join('')
}

export default plate('white-space',
  label(47, 118, 'normal', 23, ink.text, 'start')
  + schedule(48, ['Bay 04 Gate 12', 'opens soon'], 1)
  + label(47, 329, 'pre-wrap', 23, ink.text, 'start')
  + schedule(224, ['Bay    04', 'Gate   12 opens', 'soon'], 4))
