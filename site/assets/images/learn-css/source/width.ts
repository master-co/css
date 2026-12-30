import { ink, label, path, plate, rect, tint } from './plate'

// IBM Plex Mono advances by 0.6em. Draw each cell at 1½× the 16px/24px example.
function frame(y: number, cells: number) {
  const ch = 14.4, x = 211
  const width = Math.max(6, Math.min(cells, 11))
  const words = cells < 11 ? ['FAST', 'TICKET'] : ['FAST TICKET']
  const height = words.length * 36
  const edge = x + cells * ch
  return label(119, y, cells + 'ch', 23, ink.muted)
    + rect(x, y - height / 2, width * ch, height, tint(ink.blue, 17))
    + words.map((word, i) => label(x, y - height / 2 + i * 36 + 18, word, 24, ink.text, 'start')).join('')
    + path(`M${x} ${y - height / 2}h${cells * ch}v${height}h-${cells * ch}z`, ink.muted, '4 4')
    + path(`M${x + width * ch} ${y - height / 2 - 6}v${height + 12}`, ink.blue, '', 2)
    + (cells === 4 ? path(`M${edge} ${y + 43}v9h${2 * ch}v-9`, ink.red)
      + label(edge + ch, y + 70, '2ch', 18) : '')
    + path(`M451 ${y}h34m-6 -6 6 6 -6 6`, ink.muted)
    + label(580, y, width + 'ch', 24)
}
export default plate('width',
  label(119, 58, '.frame', 20, ink.muted)
  + label(307, 58, '.ticket', 20, ink.muted)
  + label(580, 58, 'fit-content', 20)
  + frame(127, 14)
  + path('M60 182H660', ink.line)
  + frame(247, 9)
  + path('M60 312H660', ink.line)
  + frame(375, 4))
