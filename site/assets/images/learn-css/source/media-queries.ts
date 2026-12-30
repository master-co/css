import { ink, label, path, plate, rect, ruler, tint } from './plate'

// The inner grid has the same physical width in both equally scaled frames.
const scale = 0.84
function panel(x: number, width: number) {
  const wide = width >= 360
  const w = width * scale
  const mid = x + w / 2
  const start = mid - 60 * scale
  const card = (y: number, left: number, value: string, role: string) =>
    rect(left, y, (wide ? 56 : 120) * scale, 44 * scale, tint(role, 18), tint(role, 42), 7)
    + label(left + (wide ? 28 : 60) * scale, y + 22 * scale, value, 23)
  return ruler(x, 122, w, width + 'px', ink.text, 25)
    + rect(x, 144, w, 238, 'none', ink.line, 13)
    + path(`M${x} 174h${w}`)
    + [16, 27, 38].map(dx => rect(x + dx, 156, 6, 6, ink.line, 'none', 3)).join('')
    + ruler(start, 230, 120 * scale, '120px', ink.text, 24)
    + card(252, start, 'A', ink.blue)
    + card(wide ? 252 : 252 + 52 * scale, wide ? start + 64 * scale : start, 'B', ink.violet)
    + label(mid, 419, wide ? '56 + 8 + 56' : '120', 24)
}
export default plate('media-queries',
  label(360, 51, '@media (min-width: 360px)', 26)
  + panel(39, 359) + panel(379, 360))
