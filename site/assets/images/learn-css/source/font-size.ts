import { ink, label, path, plate, rect, ruler, tint } from './plate'

// 3× view. Set seven monospaced characters at 20px (advance .6em)
// on a 24px line. The measurements concern the padding, not the ink.
export default plate('font-size',
  label(360, 68, '16px × 1.25 = 20px', 30)
  + ruler(174, 162, 60, '20px')
  + ruler(486, 162, 60, '20px')
  + rect(174, 187, 372, 132, tint(ink.blue, 22), ink.blue, 16)
  + rect(234, 217, 252, 72, ink.base, ink.line)
  + label(360, 253, 'Confirm', 60)
  + path('M562 187h12m-6 0v30m-6 0h12M562 289h12m-6 0v30m-6 0h12', ink.text)
  + label(587, 202, '10px', 20, ink.text, 'start')
  + label(587, 304, '10px', 20, ink.text, 'start')
  + label(360, 397, 'padding: 0.5em 1em', 26))
