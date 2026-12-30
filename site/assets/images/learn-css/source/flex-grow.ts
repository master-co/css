import { ink, label, path, plate, rect, ruler, tint } from './plate'

// Each tile starts at 60px. The darker end section is the actual gain.
function line(y: number, widths: number[]) {
  const scale = 1.9
  let x = 56
  return widths.map((width, i) => {
    const w = width * scale, start = x + 60 * scale
    const color = [ink.blue, ink.violet, ink.green][i]
    const tile = rect(x, y, w, 76, tint(color, 10), tint(color, 54), 4)
      + rect(start, y, w - 60 * scale, 76, tint(color, 32))
      + path(`M${start} ${y}v76`, color, '3 3')
      + label(x + 57, y + 38, 'ABC'[i] + ' · 60', 20)
      + label((start + x + w) / 2, y + 38, '+' + (width - 60), 19)
      + label(x + w / 2, y + 104, width + 'px', 22)
    x += w + 10 * scale
    return tile
  }).join('')
}
export default plate('flex-grow',
  ruler(56, 57, 608, '320px', ink.text, 22)
  + label(56, 99, 'flex-grow', 20, ink.muted, 'start')
  + label(248, 99, '2 : 1 : 1', 22)
  + label(664, 99, 'gap: 10px', 20, ink.muted, 'end')
  + line(132, [120, 90, 90])
  + label(56, 292, 'A  max-width: 90px', 21, ink.text, 'start')
  + path('M227 316V405', ink.blue, '', 2)
  + line(322, [90, 105, 105]))
