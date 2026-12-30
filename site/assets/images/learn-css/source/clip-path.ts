import { ink, label, path, plate, rect, ruler, tint } from './plate'

// The full 140 × 88 background and the 40px radius share one 3.5× scale.
// Paint the example's gradient in the unclipped coordinate system.
const length = 490 * Math.sin(Math.PI / 3) + 308 / 2
const dx = length * Math.sin(Math.PI / 3) / 2
const dy = length / 4
const gradient = `<defs>
  <linearGradient id="fill" gradientUnits="userSpaceOnUse" x1="${323 - dx}" y1="${242 - dy}" x2="${323 + dx}" y2="${242 + dy}">
    <stop stop-color="#2f86b9"/><stop offset="1" stop-color="#936ec7"/>
  </linearGradient>
</defs>`

export default plate('clip-path',
  gradient
  + ruler(78, 69, 490, '140px')
  + path('M78 88H568V396H78Z', ink.muted, '6 5', 1.5)
  + '<circle cx="323" cy="242" r="140" fill="url(#fill)"/>'
  + label(596, 242, 'B', 44, ink.text, 'start')
  + rect(568, 88, 28, 308, tint(ink.amber, 15))
  + path('M463 242V436M596 88V436', ink.muted, '5 5')
  + path('M463 430H596M463 424v12M596 424v12')
  + label(529.5, 410, '38px', 21)
  + label(78, 429, 'circle(40px)', 22, ink.text, 'start'))
