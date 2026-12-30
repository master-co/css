import { ink, label, path, plate, rect, tint } from './plate'

function panel(x: number, definite: boolean) {
  return label(x + 125, 119, '.wrapper', 18, ink.muted)
    + label(x + 125, 151, 'height: ' + (definite ? '100%' : 'auto'), 22)
    + rect(x, 183, 250, 240, tint(ink.line, 9))
    + (definite
      ? rect(x, 183, 250, 120, tint(ink.blue, 18))
        + path(`M${x} 303h250`, ink.blue, '', 2)
        + label(x + 125, 242, '120px', 25)
      : path(`M${x} 183h250`, ink.blue, '', 4)
        + path(`M${x + 125} 225V188m-5 6 5 -6 5 6`, ink.blue, '', 1.5)
        + label(x + 125, 247, '0px', 25))
    + path(`M${x} 183h250v240h-250z`, ink.muted, '5 5')
}
export default plate('height',
  label(65, 52, '.panel  240px', 22, ink.text, 'start')
  + rect(470, 41, 22, 22, tint(ink.blue, 18), ink.blue, 2)
  + label(655, 52, '.graph  50%', 22, ink.text, 'end')
  + path('M65 83H655', ink.line)
  + panel(65, false)
  + panel(405, true))
