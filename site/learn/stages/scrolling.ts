import { centered, instrument, measured, propertyOf, sizeOf } from './readings.ts'

const port = `
  body { width: min(216px, 100% - 36px); }
  body > section { border-radius: 6px; outline: 1px solid color-mix(in srgb, CanvasText 25%, transparent); }
  section:focus-visible { outline: 2px solid CanvasText; outline-offset: 2px; }
`
const edges = `
  body { margin-block: 5px; }
  a { display: inline-block; padding-inline: 4px; line-height: 30px; font-weight: 600; text-underline-offset: 3px; }
  header { z-index: 1; }
  :is(header, section > div) { padding-inline: 10px; }
  section > div { line-height: 28px; }
  section > div::after {
    display: block;
    content: "";
    height: 80px;
    background: repeating-linear-gradient(transparent 0 9px, color-mix(in srgb, currentColor 12%, transparent) 9px 14px);
  }
  div:target { background-color: #e1f4fc; color: #173652; }
`
const scroll = (id: string) => `<output aria-live="off" data-scroll-readout="${id}"></output>`
const distance = (id: string, horizontal = false) =>
  `<output aria-live="off" data-scroll-offset="${id}" data-scrollport="port"${horizontal ? ' data-scroll-axis="x"' : ''}></output>`

export function scrollStage(id: string, markup: string) {
  if (id === 'overscroll-behavior') {
    const html = markup.replace('<section>', '<section id="outer" tabindex="0">')
    const css = port + 'body { margin-block: 6px; } section div { padding-inline: 8px; }'
    return measured(html, 'Outer · ' + scroll('outer'), css)
  }
  if (id === 'scroll-margin' || id === 'scroll-padding' || id === 'scroll-behavior') {
    const targets = id === 'scroll-margin' ? 'Note 7 · ' + distance('note')
      : id === 'scroll-padding' ? 'East · ' + distance('east') + '　West · ' + distance('west')
      : scroll('port')
    const html = markup.replace('<section', '<section id="port" tabindex="0"')
      + '<footer id="reading">' + targets + '</footer>'
    return { html, css: instrument + port + edges + '#reading { bottom: 6px; }' }
  }
  if (id === 'scroll-snap-align' || id === 'scroll-snap-skips' || id === 'scroll-snap-type') {
    const css = (id === 'scroll-snap-type' ? port : '') + `
      section { border-radius: 6px; outline: 1px solid color-mix(in srgb, CanvasText 25%, transparent); }
      section:focus-visible { outline: 2px solid CanvasText; outline-offset: 3px; }
      b, div { border-radius: 6px; }
      b.sample { background: #235396; color: white; }
    `
    if (id === 'scroll-snap-type') return measured(markup, scroll('item'), css)
    const html = markup.replace('<section ', '<section id="port" ')
    const label = id === 'scroll-snap-align' ? 'B · x ' + distance('item', true) : '09:00 · y ' + distance('item')
    return measured(html, label, css)
  }
  if (id === 'scrollbar-gutter') {
    const html = markup.replace('<summary>', '<summary id="bar">')
    return measured(html, sizeOf('bar'), 'body { width: 196px; } summary { cursor: pointer; }')
  }
  if (id === 'scrollbar-width' || id === 'scrollbar-color') {
    // Measure the room left for the text, excluding any scrollbar track.
    const html = markup.replace('tabindex="0">', 'tabindex="0"><div id="line">').replace('</section>', '</div></section>')
    return measured(html, propertyOf('width', 'line'),
      'section { border-radius: 6px; } div { text-align: center; }')
  }
  if (id === 'box-shadow-scroll-cut') {
    const css = centered + 'section, b { border-radius: 4px; } section:focus-visible { outline-offset: 3px; }'
    return { html: markup, css }
  }
}
