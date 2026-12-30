import { centered, measured, offsetOf, propertyOf, sizeOf } from './readings.ts'

// Describe physical sides in the current writing mode. The direction on
// the item must never reverse the order of the readings below the sample.
const sides: Record<string, string> = {
  'border-top': 'top',
  'border-bottom': 'bottom',
  'border-block': 'left right',
  'border-inline': 'left right',
  'border-top-style': 'top',
  'border-block-style': 'top bottom',
  'border-inline-style': 'top bottom',
  'border-inline-start-style': 'right',
  'border-inline-end-style': 'left',
  'border-block-start-style': 'right'
}

export function frameStage(id: string, markup: string) {
  if (sides[id]) {
    const label = sides[id].split(' ').map(edge => edge + ' ' + propertyOf('border-' + edge + '-width')).join(' · ')
    return measured(markup, label)
  }
  if (id === 'border-width') {
    // The article's content box shrinks inside a fixed border box.
    const html = markup.replace('160px', '<span id="content">' + propertyOf('width', 'content') + '</span>')
    const css = `
      #content { display: block; font: 500 12px/22.4px ui-monospace, monospace; background: #cfe6ff; color: #143f64; }
    `
    return measured(html, sizeOf(), css)
  }
  if (id === 'border-bottom-style') {
    // An empty inline-block sits on the actual baseline of the glyphs.
    const html = markup.replace('<p>', '<p><i></i>')
    const css = `
      i { display: inline-block; position: relative; }
      i::before { content: ""; border-top: 1px dotted CanvasText; opacity: .4; position: absolute; top: 0; left: -20px; width: 90px; }
    `
    return { html, css: centered + css }
  }
  if (id === 'border-radius' || id === 'border-start-start-radius') {
    // Trace the original unrounded outline just beyond the filled area.
    const css = `
      div { position: relative; }
      div::after { content: ""; position: absolute; inset: -2px; border: 1px dashed CanvasText; opacity: .4; }
    `
    return { html: markup, css: centered + css }
  }
  if (id === 'border-color' || id === 'outline-color') {
    return measured(markup, propertyOf(id === 'outline-color' ? id : 'border-left-color'))
  }
  if (id === 'border-right' || id === 'outline' || id === 'outline-width') {
    const html = markup.replace(/<(div|section)>/, '<$1 id="origin">').replace('<span>', '<span id="second">')
    return measured(html, (id === 'border-right' ? '02' : 'B') + ' · ' + offsetOf('second'))
  }
  if (id === 'border-block-end-style') {
    // Pin the header so removing the border moves B by the entire width.
    const html = markup.replace('<section>', '<section id="origin">').replace('<div>', '<div id="next">')
    return measured(html, 'B · ' + offsetOf('next'), 'section { height: 68px; }')
  }
  if (id === 'border-left') {
    return measured(markup, sizeOf(), 'body { width: 180px; }')
  }
  if (id === 'border-left-style') {
    return { html: markup, css: centered + 'ol { margin: 0; } li { width: 68px; background: color-mix(in srgb, CanvasText 5%, transparent); }' }
  }
  if (id === 'border-right-style') {
    return { html: markup, css: centered + 'section { background: color-mix(in srgb, CanvasText 5%, transparent); border-radius: 8px; }' }
  }
  if (id === 'box-decoration-break') {
    return { html: markup, css: centered + 'p { height: 120px; margin: 0; }' }
  }
  if (id === 'outline-offset' || id === 'box-shadow' || id === 'border' || id === 'border-collapse' ||
    id === 'border-spacing' || id.startsWith('border-image')) {
    return measured(markup, sizeOf())
  }
  if (id === 'outline-style' || id === 'border-style') {
    return { html: markup, css: centered }
  }
}
