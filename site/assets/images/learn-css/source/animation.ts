import { ink, label, path, plate, rect, ruler, tint } from './plate'

// The elapsed times line up with the travelling left edge. A further 40px
// of track is still needed at the end to accommodate the square itself.
function tick(second: number) {
  const x = 80 + second * 105
  const color = second === 2 ? ink.text : ink.muted
  return path(`M${x} 339v14`, color)
    + label(x, 378, second + 's', 21, color)
    + label(x, 413, second * 30 + 'px', 19, color)
}

export default plate('animation',
  label(360, 54, 'slide 4s linear -2s paused', 25)
  + ruler(80, 128, 560, '160px')
  + rect(80, 155, 560, 140, tint(ink.blue, 7), ink.line)
  + path('M80 155h140v140H80zM500 155h140v140H500z', ink.muted, '5 6')
  + rect(290, 155, 140, 140, tint(ink.blue, 26), ink.blue)
  + label(360, 225, 'A', 40)
  + path('M80 295v51h420v-51', ink.muted)
  + path('M290 295v51', ink.blue, '', 2)
  + [0, 1, 2, 3, 4].map(tick).join('')
  + '<circle cx="290" cy="346" r="7" fill="' + ink.blue + '"/>'
  + ruler(500, 346, 140, '40px', ink.muted, 18))
