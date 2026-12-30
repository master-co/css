import { ink, label, path, plate, rect, ruler } from './plate'

// 240ms spans 528 units. The second curve is the CSS ease-out Bézier
// (0, 0, .58, 1) stretched over that interval. Sampled at 150ms it gives
// .807978 of the distance, while the linear opacity is already complete.
const sampledY = 373 - 229 * 0.807978
const dot = (x: number, y: number, color: string) => rect(x - 6, y - 6, 12, 12, color, 'none', 6)

export default plate('transition',
  path('M65 48h38', ink.blue, '9 5', 4)
  + label(118, 48, 'opacity · linear', 20, ink.text, 'start')
  + path('M356 48h38', ink.violet, '', 4)
  + label(409, 48, 'translate · ease-out', 20, ink.text, 'start')
  + ruler(430, 115, 198, '90ms', ink.muted)
  + path('M100 144H628V373H100V144M100 258.5H628')
  + path('M430 144V373', ink.muted, '4 5')
  + label(85, 144, '100%', 19, ink.muted, 'end')
  + label(85, 258.5, '50%', 19, ink.muted, 'end')
  + label(85, 373, '0%', 19, ink.muted, 'end')
  + path('M100 373C100 373 406.24 144 628 144', ink.violet, '', 4)
  + path('M100 373L430 144H628', ink.blue, '9 5', 3)
  + dot(430, 144, ink.blue)
  + dot(628, 144, ink.violet)
  + dot(430, sampledY, ink.violet)
  + label(451, sampledY + 16, '≈ 81%', 20, ink.text, 'start')
  + label(100, 412, '0ms', 22)
  + label(430, 412, '150ms', 22)
  + label(628, 412, '240ms', 22))
