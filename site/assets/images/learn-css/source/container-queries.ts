import { ink, label, path, plate, rect, ruler, tint } from './plate'

// One drawing unit per CSS pixel. The condition and the relative length
// refer to different edges even though they occur in the same style rule.
export default plate('container-queries',
  ruler(60, 66, 600, '600px', ink.text, 25)
  + rect(60, 88, 600, 340, tint(ink.blue, 5), tint(ink.blue, 60), 14)
  + label(91, 127, '@container page (width >= 400px)', 23, ink.text, 'start')
  + path('M91 156H629', tint(ink.blue, 34))
  + ruler(92, 221, 240, '240px', ink.text, 24)
  + rect(92, 240, 240, 154, tint(ink.violet, 8), tint(ink.violet, 60), 10)
  + label(112, 267, '.slot', 22, ink.text, 'start')
  + rect(92, 299, 144, 63, tint(ink.violet, 34), tint(ink.violet, 62), 6)
  + label(164, 330, '144px', 24)
  + path('M236 330H370', ink.muted, '4 4')
  + label(389, 260, '60cqi', 25, ink.text, 'start')
  + label(389, 301, '240px × 0.6', 23, ink.text, 'start')
  + label(389, 348, '= 144px', 25, ink.text, 'start'))
