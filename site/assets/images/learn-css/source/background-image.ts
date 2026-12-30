import { ink, label, path, plate, rect, ruler } from './plate'

// A 200 × 16 track at 3×. Keep the underlying fill and the first stop
// identical so the changed second stop can be read against the guide.
function track(y: number, end: number) {
  return `<defs><linearGradient id="storage-${end}">
    <stop offset="65%" stop-color="#2c88b8"/>
    <stop offset="${end}%" stop-color="#2c88b8" stop-opacity="0"/>
  </linearGradient></defs>`
    + rect(60, y, 600, 48, '#cadaed', 'none', 24)
    + rect(60, y, 600, 48, `url(#storage-${end})`, 'none', 24)
    + label(360, y - 40, '#2c88b8 65%, transparent ' + end + '%', 22)
}

export default plate('background-image',
  track(98, 65)
  + path('M60 162v10m0 -5H660m0 -5v10M450 147v27', ink.muted)
  + label(255, 195, '130px', 22)
  + label(555, 195, '70px', 22)
  + path('M60 239H660')
  + track(328, 75)
  + path('M450 377v54M510 377v54', ink.muted, '4 4')
  + ruler(450, 430, 60, '20px', ink.text, 20))
