import { ink, label, path, plate, rect, tint } from './plate'

// Both samples use 2.75 drawing units per CSS pixel. The two line
// segments between the original and transformed centres have equal length.
function square(x: number, y: number, angle: number, accent: string) {
  const offset = 56 * 2.75
  const dx = angle ? offset / Math.SQRT2 : offset
  const dy = angle ? dx : 0
  const side = 36 * 2.75
  const cx = x + dx, cy = y + dy
  return path(`M${x - side / 2} ${y - side / 2}h${side}v${side}h-${side}z`, ink.muted, '5 5')
    + `<g transform="rotate(45 ${cx} ${cy})">`
    + rect(cx - side / 2, cy - side / 2, side, side, tint(accent, 16), accent)
    + '</g>'
    + path(`M${x} ${y}l${dx} ${dy}`, accent, '', 2)
    + rect(x - 5, y - 5, 10, 10, ink.base, ink.text, 5)
    + rect(cx - 5, cy - 5, 10, 10, ink.text, 'none', 5)
    + (angle
        ? path(`M${x + 6} ${y}H${cx}V${cy - 6}`, ink.muted, '4 5')
          + path(`M${cx - 10} ${y}v10h10`, ink.muted)
        : '')
}

export default plate('transform',
  label(183, 64, 'translateX(56px)', 23)
  + label(183, 100, 'rotate(45deg)', 23)
  + label(535, 64, 'rotate(45deg)', 23)
  + label(535, 100, 'translateX(56px)', 23)
  + path('M360 48V432')
  + square(101, 251, 0, ink.blue)
  + square(452, 192, 45, ink.violet)
  + label(180, 189, '56px', 20)
  + label(181, 406, '(56px, 0px)', 22)
  + label(535, 406, '≈ (39.6px, 39.6px)', 21))
