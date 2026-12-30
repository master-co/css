import { ink, label, path, plate, rect, ruler, tint } from './plate'

// 36px Plex Mono occupies 21.6 units per cell. A wide flex row keeps
// the stem's intrinsic width; only the short row needs a marker.
const ch = 36 * .6
const start = (720 - 26 * ch) / 2
function file(y: number, available: number, stem: string, suffix: string) {
  const edge = start + available * ch
  const split = start + stem.length * ch
  return rect(start, y, stem.length * ch, 70, tint(ink.blue, 13))
    + rect(split, y, suffix.length * ch, 70, tint(ink.violet, 22))
    + label(start, y + 35, stem, 36, ink.text, 'start')
    + label(split, y + 35, suffix, 36, ink.text, 'start')
    + path(`M${edge} ${y - 7}v84`, ink.muted, '4 5')
}

export default plate('text-overflow',
  ruler(start, 85, 26 * ch, '26ch', ink.text, 23)
  + file(110, 26, 'ticket-sales-august', '.csv')
  + ruler(start, 259, 18 * ch, '18ch', ink.text, 23)
  + file(284, 18, 'ticket-sales-…', '.csv')
  + file(366, 18, 'ticket-sales-…', '.pdf'))
