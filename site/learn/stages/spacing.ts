import { instrument, measured, offsetOf, propertyOf, sizeOf } from './readings.ts'

// Name the physical edges in these particular writing modes. Read
// both sides of a shorthand separately (the CSSOM can collapse equal values).
const margins: Record<string, string[]> = {
  'margin-block': ['top', 'bottom'],
  'margin-block-start': ['right'],
  'margin-block-end': ['bottom'],
  'margin-inline': ['left', 'right'],
  'margin-inline-start': ['right'],
  'margin-inline-end': ['bottom'],
  'margin-left': ['left'],
  'margin-right': ['right'],
  'margin-bottom': ['bottom']
}

// A percent padding on these two examples resolves against the body.
// Center the fixed-width specimen without shrinking its containing block.
const stretch = 'body { justify-self: stretch; min-width: 0; } body article { margin-inline: auto; }'

export function spacingStage(id: string, markup: string) {
  if (id === 'margin') {
    const html = markup.replace('<section>', '<section id="origin">')
    return measured(html, 'A · ' + offsetOf())
  }
  if (margins[id]) {
    const edges = margins[id].map(edge => edge + ' ' + propertyOf('margin-' + edge))
    return measured(markup, edges.join(' · '))
  }
  if (id === 'margin-top') {
    // Sibling margins can collapse. Use B's actual coordinate here.
    const html = markup.replace('<section>', '<section id="origin">')
    return measured(html, 'B · ' + offsetOf())
  }
  if (id === 'padding') {
    return measured(markup, sizeOf(), 'body { width: 148px; height: 72px; text-align: center; }')
  }
  if (id === 'padding-inline') {
    const html = markup.replace('<b>', '<b id="inner">')
    return measured(html, 'A · ' + sizeOf('inner'))
  }
  if (id === 'padding-block') {
    return measured(markup, sizeOf(), 'body { height: 88px; }')
  }
  if (id === 'padding-block-start') {
    return measured(markup, 'top ' + propertyOf('padding-top'), stretch + 'body { height: 96px; }')
  }
  if (id === 'padding-block-end') {
    return measured(markup, 'left ' + propertyOf('padding-left'), 'body { width: 108px; }')
  }
  if (id === 'padding-inline-start' || id === 'padding-inline-end' || id === 'padding-right') {
    // This inline-start example is RTL. All three affect the right edge.
    return measured(markup, 'right ' + propertyOf('padding-right'), id === 'padding-right' ? stretch : '')
  }
  if (id === 'padding-top') {
    return measured(markup, 'top ' + propertyOf('padding-top'))
  }
  if (id === 'padding-bottom') {
    const html = markup.replace('<article ', '<article id="port" ')
      + '<footer id="reading"><output aria-live="off" data-scroll-readout="port"></output></footer>'
    return { html, css: instrument + 'article:focus-visible { outline: 2px solid CanvasText; outline-offset: 3px; }' }
  }
  if (id === 'padding-left') {
    return measured(markup, propertyOf('width') + ' · ' + sizeOf(), 'body { width: 180px; }')
  }
}
