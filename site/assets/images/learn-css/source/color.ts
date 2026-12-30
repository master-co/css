import { ink, label, path, plate, rect } from './plate'

// Keep the sample pixels invariant across themes. Only the explanatory
// text uses the page ink: a reader need not distinguish the faint sample.
function pair(y: number, foreground: string, ratio: string) {
  return label(158, y, 'Aa', 60, foreground)
    + rect(278, y - 14, 28, 28, foreground, 'none', 14)
    + label(329, y, foreground, 24, ink.text, 'start')
    + label(653, y, ratio + ' : 1', 24, ink.text, 'end')
}

export default plate('color',
  rect(68, 52, 180, 376, '#e0f6f2', ink.line, 16)
  + label(158, 97, '#e0f6f2', 22, '#283e58')
  + label(278, 97, 'color', 20, ink.muted, 'start')
  + label(653, 97, 'WCAG 2.2', 20, ink.muted, 'end')
  + path('M278 128H653')
  + pair(181, '#283e58', '9.70')
  + pair(277, '#00645e', '6.24')
  + pair(373, '#70ada8', '2.26'))
