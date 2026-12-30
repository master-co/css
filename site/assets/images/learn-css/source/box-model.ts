import { ink, label, path, plate, rect, ruler, tint } from './plate'

// At 3.5×, a 4px border occupies 14 units and a 12px inset occupies 42.
// Align both outer starts. Only the two content spans differ in length.
function sample(y: number, sizing: string, content: number) {
  const width = (content + 32) * 3.5
  return label(94, y - 43, sizing, 20, ink.text, 'start')
    + ruler(94, y - 18, width, (content + 32) + 'px')
    + rect(94, y, width, 144, tint(ink.blue, 76), 'none', 8)
    + rect(108, y + 14, width - 28, 116, tint(ink.blue, 10))
    + rect(150, y + 56, width - 112, 32, tint(ink.blue, 23), tint(ink.blue, 50), 4)
    + label(94 + width / 2, y + 72, content + 'px', 21)
    + label(129, y + 72, '12', 19)
    + label(59 + width, y + 72, '12', 19)
    + path(`M60 ${y + 72}H94`, ink.blue)
    + label(44, y + 72, '4', 19, ink.blue)
}
export default plate('box-model',
  sample(82, 'content-box', 120)
  + path('M626 228V445', ink.line, '4 5')
  + sample(301, 'border-box', 88)
  + ruler(514, 373, 112, '32px', ink.text))
