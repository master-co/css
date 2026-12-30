import { ink, label, path, plate, rect, tint } from './plate'

// The same two strings are drawn as live type, not placed character
// by character. The nine cells below use the Plex Mono .6em advance.
const rows = (y: number) =>
  label(256, y, 'iiii 1111', 60, ink.text, 'start')
  + label(256, y + 78, 'WWWW 8888', 60, ink.text, 'start')
const cells = Array.from({ length: 9 }, (_, i) =>
  rect(256 + i * 36, 278, 36, 156, tint(ink.blue, i % 2 ? 12 : 5), ink.line)).join('')

export default plate('font-family',
  label(62, 122, 'serif', 24, ink.text, 'start')
  + path('M256 45V200', ink.muted, '4 5')
  + '<g font-family="serif">' + rows(83) + '</g>'
  + path('M60 239H660')
  + label(62, 356, 'monospace', 24, ink.text, 'start')
  + cells + path('M256 356H580')
  + rows(317))
