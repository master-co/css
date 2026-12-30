import { ink, label, path, plate, rect } from './plate'

// Each sample and the finished pass share a 256 × 88 painting area.
// The top image repeats in 16px tiles, with one pixel of radial fade.
const images = `<defs>
  <radialGradient id="dot"><stop offset="0.666667" stop-color="gold"/>
    <stop offset="1" stop-color="gold" stop-opacity="0"/></radialGradient>
  <pattern id="row" width="16" height="88" patternUnits="userSpaceOnUse">
    <circle cx="8" cy="8" r="3" fill="url(#dot)"/>
  </pattern>
  <linearGradient id="sea" gradientUnits="userSpaceOnUse" x1="12.947" y1="-22.426" x2="243.053" y2="110.426">
    <stop stop-color="#14436c"/><stop offset="1" stop-color="#18534f"/>
  </linearGradient>
</defs>`
const layer = (y: number, title: string, fill: string) =>
  label(174, y - 25, title, 21)
  + `<g transform="translate(46 ${y})">`
  + rect(0, 0, 256, 88, fill)
  + (fill === 'url(#row)' ? path('M0 0h256v88H0z', ink.line, '5 5') : '')
  + '</g>'

export default plate('background',
  images
  + layer(70, 'radial-gradient()', 'url(#row)')
  + layer(212, 'linear-gradient()', 'url(#sea)')
  + layer(354, '#173452', '#173452')
  + path('M322 114H354V398H322M322 256H398m-8 -8 8 8-8 8', ink.muted, '', 1.5)
  + '<g transform="translate(418 212)">'
  + rect(0, 0, 256, 88, '#173452')
  + rect(0, 0, 256, 88, 'url(#sea)')
  + rect(0, 0, 256, 88, 'url(#row)')
  + label(16, 48, 'Island pass', 24, 'white', 'start')
  + '</g>')
