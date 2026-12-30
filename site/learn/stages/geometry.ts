import { centered, instrument, measured, offsetOf, propertyOf, sizeOf } from './readings.ts'

const inset: Record<string, string> = {
  bottom: 'bottom',
  'inset-block-start': 'left',
  'inset-block-end': 'bottom',
  'inset-inline-start': 'right',
  'inset-inline-end': 'bottom',
  top: 'top',
  left: 'left'
}
const sizes = new Set([
  'inset', 'inset-block', 'right', 'width', 'height', 'inline-size', 'block-size',
  'min-inline-size', 'min-block-size'
])

export function geometryStage(id: string, markup: string) {
  if (inset[id]) {
    const edge = inset[id]
    return measured(markup, edge + ' ' + propertyOf(edge))
  }
  if (sizes.has(id)) return measured(markup, sizeOf())
  if (id === 'inset-inline') {
    return measured(markup, 'left ' + propertyOf('left') + ' · right ' + propertyOf('right'))
  }
  if (id === 'float') {
    return { html: markup, css: centered + 'body { height: 136px; } b { border-radius: 6px; }' }
  }
  if (id === 'clear') {
    const html = markup.replace('<article>', '<article id="origin">').replace('<footer ', '<footer id="row" ')
      + '<samp id="reading">C · ' + offsetOf('row') + '</samp>'
    return { html, css: instrument + 'body { height: 120px; }' }
  }
  if (id === 'isolation') {
    return { html: markup, css: centered + 'b, i { border-radius: 6px; }' }
  }
  if (id === 'order') {
    const html = markup.replace('<section>', '<section id="origin">')
    return measured(html, 'B · ' + offsetOf(), 'b, i { border-radius: 4px; }')
  }
  if (id === 'aspect-ratio') {
    return measured(markup, sizeOf(), 'body { height: 128px; } b { border-radius: 8px; }')
  }
  if (id === 'box-sizing' || id === 'max-width' || id === 'min-width') {
    return measured(markup, sizeOf(), 'body { width: 208px; }')
  }
  if (id === 'max-block-size' || id === 'max-height') {
    const css = 'article:focus-visible { outline: 2px solid CanvasText; outline-offset: 2px; }'
    return measured(markup, sizeOf(), css)
  }
  if (id === 'max-inline-size') {
    return measured(markup, sizeOf(), 'body { justify-self: stretch; min-width: 0; }')
  }
  if (id === 'min-height') {
    // The containing block has to keep its automatic height for the
    // percentage option. Start the content at a fixed point in the frame.
    return measured(markup, sizeOf(), 'body { align-self: start; margin-top: 24px; }')
  }
}
