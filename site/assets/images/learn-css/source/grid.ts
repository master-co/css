import { ink, label, path, plate, rect, ruler, tint } from './plate'

function flow(x: number, horizontal: boolean) {
  const scale = 1.25
  const w = (horizontal ? 98 : 80) * scale
  return label(x + 125, 72, horizontal ? 'auto-flow 36px / …' : '… / auto-flow 80px', 21)
    + ruler(x, 150, 250, '200px')
    + rect(x, 175, 250, 150, tint(ink.line, 12), ink.line)
    + [...'ABCDE'].map((letter, i) => {
      const first = i % 2, next = Math.floor(i / 2)
      const left = x + (horizontal ? first : next) * (w + 5)
      const top = 175 + (horizontal ? next : first) * 50
      const color = i === 4 ? ink.green : first ? ink.violet : ink.blue
      return rect(left, top, w, 45, tint(color, 15), tint(color, 55), 3)
        + label(left + w / 2, top + 22.5, letter, 24)
    }).join('')
    + (horizontal
      ? label(x + 125, 386, '3 × 36 + 2 × 4', 19, ink.muted)
        + label(x + 125, 423, '↓ 116px', 23)
      : path(`M${x + 250} 162V336`, ink.red, '4 3', 1.5)
        + path(`M${x + 250} 244v12h60v-12`, ink.red)
        + label(x + 280, 280, '48px', 19)
        + label(x + 125, 386, '3 × 80 + 2 × 4', 19, ink.muted)
        + label(x + 125, 423, '→ 248px', 23))
}

export default plate('grid', flow(44, true)
  + path('M331 56V431', ink.line, '5 5')
  + flow(372, false))
