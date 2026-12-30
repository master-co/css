import { ink, label, path, plate, rect, ruler, tint } from './plate'

// Content boxes at 3×. Each 6px inset occupies 18 drawing units.
function tile(x: number, y: number, width: number, name: string, color: string) {
  const w = (width + 12) * 3
  return rect(x, y, w, 88, tint(color, 27), tint(color, 62), 5)
    + rect(x + 18, y + 18, w - 36, 52, tint(color, 8), tint(color, 55), 4)
    + label(x + w / 2, y + 44, name + ' · ' + width + 'px', 19)
    + path(`M${x} ${y + 109}v-10m0 5h${w}m0 -5v10`, ink.muted)
    + label(x + w / 2, y + 130, (width + 12) + 'px', 21)
}

function line(y: number, value: string, a: number) {
  return label(60, y - 48, 'flex: ' + value, 22, ink.text, 'start')
    + ruler(60, y - 16, 600, '200px')
    + tile(60, y, a, 'A', ink.blue)
    + tile(60 + (a + 12) * 3, y, 40, 'B', ink.violet)
}

export default plate('flex',
  line(84, 'none', 60)
  + path('M436 84H660V172H436', ink.muted, '5 5')
  + label(546, 128, '76px', 22, ink.muted)
  + line(305, '1 1 0px', 136))
