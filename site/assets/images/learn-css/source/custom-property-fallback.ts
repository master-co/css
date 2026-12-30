import { ink, label, path, plate, rect, tint } from './plate'

// Read down only when the current name is missing. Each swatch is
// painted with the exact CSS named color used by the two paragraphs.
function stop(y: number, property: string, color: string, accent: string, end = false) {
  const branch = end ? '' : path(`M201 ${y + 34}v52m-6 -6 6 6 6-6`, ink.muted, '', 1.5)
    + label(178, y + 59, '∅', 21, ink.muted)
  return rect(58, y - 33, 286, 66, tint(accent, 9), tint(accent, 55), 10)
    + label(201, y, property, 24)
    + path(`M344 ${y}H460m-7 -7 7 7-7 7`, ink.muted, '', 1.5)
    + rect(487, y - 22, 44, 44, color, ink.line, 22)
    + label(556, y, color, 24, ink.text, 'start')
    + branch
}

export default plate('custom-property-fallback',
  label(360, 52, 'var(--card-ink, var(--page-ink, teal))', 23)
  + path('M58 87H662')
  + stop(151, '--card-ink', 'olive', ink.amber)
  + stop(273, '--page-ink', 'purple', ink.violet)
  + stop(395, 'teal', 'teal', ink.green, true))
