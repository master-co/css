import { centered, instrument, measured, offsetOf, sizeOf } from './readings.ts'

const cutoffs: Record<string, number> = {
  'overflow-x': 72,
  'overflow-y': 128,
  'flex-scroll-child': 128,
  'clip-sticky-scroll': 92
}
const wider = new Set(['width-breaks-padding', 'flex-overflow', 'grid-track-overflow'])
const positionB = new Set(['flex-wrap-early', 'grid-gaps-too-wide', 'empty-block-gap', 'grid-column-overlap'])
const radius = 'b, i { border-radius: 4px; }'
const line = '1px dashed color-mix(in srgb, CanvasText 36%, transparent)'

export function boxStage(id: string, markup: string) {
  if (id === 'contain') {
    const html = markup.replace('<b>', '<b id="band">')
    return measured(html, 'A · ' + sizeOf('band'), 'body { width: 184px; }')
  }
  if (id === 'container-type') {
    return measured(markup, sizeOf(), 'body { height: 64px; }' + radius)
  }
  if (id === 'container-name') {
    const html = markup.replace('<article>', '<article id="inner">')
    return measured(html, sizeOf('inner'), 'article { outline: ' + line + '; }')
  }
  if (id === 'container' || id === 'content-visibility') return measured(markup, sizeOf(), radius)
  if (id === 'content') {
    return measured(markup, '::before · <output data-style-readout="item" data-style-pseudo="::before" data-style-property="content"></output>')
  }
  if (cutoffs[id]) {
    const port = id === 'flex-scroll-child' ? 'div' : 'section'
    const html = markup.replace('<' + port, '<' + port + ' id="port"')
      + '<footer id="reading"><output aria-live="off" data-scroll-readout="port"></output></footer>'
    const css = instrument + 'body { height: ' + cutoffs[id] + 'px; }'
      + '#port:focus-visible { outline: 2px solid CanvasText; outline-offset: 2px; }'
    return { html, css }
  }
  if (id === 'object-fit' || id === 'object-position') {
    return measured(markup, sizeOf(), 'img { outline: ' + line + '; }')
  }
  if (id === 'table-layout') {
    const html = markup.replace('<td>A', '<td id="first">A').replace('<td>B', '<td id="last">B')
    return measured(html, 'A · ' + sizeOf('first') + '<br>B · ' + sizeOf('last'),
      'body { width: 200px; height: 100px; padding-bottom: 40px; } td { border-radius: 4px; }')
  }
  if (id === 'margin-auto-no-center' || id === 'inline-width-ignored') {
    return measured(markup, sizeOf(), id === 'inline-width-ignored' ? 'body { width: 148px; }' : '')
  }
  if (id === 'percent-height-zero') {
    return measured(markup.replace('<div>', '<div id="bar">'), sizeOf('bar'), 'body { height: 128px; }')
  }
  if (wider.has(id)) {
    // The deliberately oversized first state fits in this much room.
    // Keep the left edge fixed, including after the overflow is resolved.
    const css = 'body { width: 204px; }'
    if (id === 'grid-track-overflow') {
      const html = markup.replace('<article>', '<article id="track">')
      return measured(html, sizeOf('track'), css)
    }
    return measured(markup, sizeOf(), css)
  }
  if (positionB.has(id)) {
    const html = markup.replace('<section', '<section id="origin"')
      .replace(/<i([^>]*)>B/, '<i$1 id="tile">B')
      + '<footer id="reading">B · ' + offsetOf('tile') + '</footer>'
    return { html, css: instrument + radius }
  }
  if (id === 'flex-grow-unequal' || id === 'flex') {
    const html = markup.replace('<i>', '<i id="second">')
    const sizes = 'A · ' + sizeOf() + '　B · ' + sizeOf('second')
    return measured(html, sizes, radius)
  }
  if (id === 'dense-reading-order') {
    const css = centered + 'a { border-radius: 4px; } a:focus-visible { outline-offset: -3px; }'
    return { html: markup, css }
  }
  if (id === 'grid-stretched-images') return measured(markup, sizeOf())
  if (id === 'baseline-image-gap') {
    const html = markup.replace('<article>', '<article id="line">')
    return measured(html, sizeOf('line'))
  }
  if (id === 'float-parent-collapse') {
    return measured(markup, sizeOf(), 'body { height: 80px; }')
  }
  if (id === 'fixed-inside-transform') {
    // The untransformed case needs the real viewport as containing block.
    return { html: markup, css: centered + 'body { width: 196px; height: 132px; }' }
  }
  if (id === 'absolute-lost-center') {
    const html = markup.replace('<section>', '<section id="origin">')
    return measured(html, offsetOf())
  }
  if (id === 'dropdown-clipped') {
    return measured(markup, sizeOf(), 'body { height: 100px; } aside { box-shadow: 0 6px 16px #21365526; }')
  }
}
