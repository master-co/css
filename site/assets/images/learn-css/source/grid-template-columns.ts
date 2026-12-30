import { ink, label, path, plate, rect, ruler, tint } from './plate'

// One diagram unit is one CSS pixel. Track and gap measurements share the same scale.
function tracks(y: number, name: number) {
  const tail = 504 - name
  return rect(44, y, 96, 76, tint(ink.green, 14), tint(ink.green, 55), 3)
    + label(92, y + 38, '96px', 21)
    + rect(156, y, name, 76, tint(ink.blue, 13), tint(ink.blue, 55), 3)
    + label(156 + name / 2, y + 38, name + 'px', 22)
    + rect(172 + name, y, tail, 76, tint(ink.violet, 12), tint(ink.violet, 55), 3)
    + label(676 - tail / 2, y + 38, tail + 'px', 22)
}

export default plate('grid-template-columns',
  ruler(44, 61, 632, '632px', ink.text, 22)
  + label(44, 109, '96px 1fr 2fr', 21, ink.text, 'start')
  + label(676, 109, 'gap: 16px', 20, ink.muted, 'end')
  + tracks(140, 168)
  + path('M508 141v21m0 32v21', ink.violet, '4 3')
  + path('M324 216V235M324 272V334M372 274V334', ink.blue, '4 4')
  + path('M324 278H372m-6 -6 6 6 -6 6', ink.blue, '', 1.5)
  + label(348, 254, '+48px', 19)
  + tracks(334, 216)
  + label(264, 439, 'min-width: 216px', 20, ink.text))
