import { ink, label, path, plate, rect, ruler, tint } from './plate'

function row(y: number, mode: string, outside: number, gap = 0) {
  const inside = (80 - 2 * outside) / 2
  function space(x: number, size: number, gutter: number) {
    return size ? rect(x, y, size * 3, 54, tint(ink.line, 13))
      + (gutter ? rect(x, y, gutter * 3, 54, tint(ink.amber, 31))
        + path(`M${x + gutter * 3} ${y}v54`, ink.amber, '3 3') : '')
      + label(x + (size + gutter) * 1.5, y + 27, size.toString(), 21) : ''
  }
  return label(60, y - 27, mode, 21, ink.text, 'start')
    + label(660, y - 27, 'gap: ' + gap + 'px', 20, ink.muted, 'end')
    + path(`M60 ${y - 3}v60 M660 ${y - 3}v60`, ink.line)
    + space(60, outside, 0)
    + [0, 1, 2].map(i => {
      const x = 60 + (outside + i * (40 + inside)) * 3
      return rect(x, y, 120, 54, tint(ink.blue, 14), tint(ink.blue, 57), 3)
        + label(x + 60, y + 27, 'ABC'[i], 23)
        + space(x + 120, i === 2 ? outside : inside, i === 2 ? 0 : gap)
    }).join('')
}

export default plate('justify-content',
  ruler(60, 58, 600, '200px', ink.text, 22)
  + row(125, 'space-between', 0)
  + row(249, 'space-evenly', 20)
  + row(373, 'space-evenly', 16, 8))
