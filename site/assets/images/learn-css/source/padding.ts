import { ink, label, path, plate, rect, ruler, tint } from './plate'

// 1.8 units per pixel. The letter stands in for one line of content.
const u = 1.8
const x = 72, y = 99
const left = x + 40 * u, top = y + 40 * u
const gap = 24 * u
const line = 24 * u, h = 2 * gap + line
const width = 120 * u, outer = width + 2 * gap

export default plate('padding',
  ruler(x, 65, 320 * u, '320px', ink.text, 22)
  + rect(x, y, 320 * u, 80 * u + h, tint(ink.line, 12), ink.line)
  + rect(left, top, 240 * u, h, ink.base, ink.line)
  + ruler(left, 153, 240 * u, '240px')
  + label(x + 36, top + h / 2, '40', 21, ink.muted)
  + label(x + 320 * u - 36, top + h / 2, '40', 21, ink.muted)
  + rect(left, top, outer, h, tint(ink.blue, 13), tint(ink.blue, 60))
  + rect(left + gap, top + gap, width, line, tint(ink.blue, 29), tint(ink.blue, 60))
  + label(left + outer / 2, top + h / 2, 'A · 120px', 21)
  + label(left + gap / 2, top + h / 2, '24', 19)
  + label(left + outer - gap / 2, top + h / 2, '24', 19)
  + label(left + outer / 2, top + gap / 2, '24', 19)
  + label(left + outer / 2, top + h - gap / 2, '24', 19)
  + path(`M${left + outer} ${top + h}v25H${left}v-25`, ink.muted)
  + label(left + outer / 2, top + h + 47, '168px', 20)
  + label(360, 426, 'padding: 10%  →  240px × 0.1 = 24px', 22))
