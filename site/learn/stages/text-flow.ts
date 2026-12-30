import { centered, measured, propertyOf, sizeOf } from './readings.ts'

const simple = new Set([
  'image-distortion', 'background-size-crop', 'transparent-gradient-fringe',
  'rounded-image-leak', 'opacity-fades-children', 'rtl-punctuation', 'underline-collision'
])

export function textFlowStage(id: string, markup: string) {
  if (id.startsWith('counter-')) {
    const css = centered + `
      section { width: 144px; font-variant-numeric: tabular-nums; }
      section > div { padding-inline: 12px; }
      div.sample { background: color-mix(in srgb, CanvasText 7%, transparent); border-radius: 5px; }
      div::before { font-weight: 600; color: light-dark(#245f9b, #9dcfff); }
    `
    return { html: markup, css }
  }
  if (id.startsWith('list-style')) {
    const css = centered + `
      body { width: 170px; }
      li { font-size: 17px; }
      ul, ol { margin: 0; }
      li::marker { font-weight: 600; }
      ${id === 'list-style' ? 'li { border-radius: 5px; } li::marker { color: #4379b4; }' : ''}
    `
    return { html: markup, css }
  }
  if (simple.has(id)) return { html: markup, css: centered }
  if (id === 'svg-icon-color') {
    return measured(markup, propertyOf('fill'), 'div { border-radius: 6px; }')
  }
  if (id === 'font-weight-unchanged') {
    const html = markup.replace('<div>', '<div id="parent">')
    return measured(html, 'Zone · ' + propertyOf('font-weight', 'parent') + '　A3 · ' + propertyOf('font-weight'))
  }
  if (id === 'line-height-inheritance') {
    const html = markup.replace('<div>', '<div id="child">')
    return measured(html, '14px · ' + propertyOf('line-height') + '　32px · ' + propertyOf('line-height', 'child'),
      'section { width: 158px; height: 118px; }')
  }
  if (id === 'font-fallback-shift') {
    return measured(markup, propertyOf('height'), 'section { height: 78px; }')
  }
  if (id === 'unbreakable-url' || id === 'ellipsis-missing') {
    const html = markup.replace('<div>', '<div tabindex="0">')
    return measured(html, sizeOf(), 'div:focus-visible { outline: 2px solid CanvasText; outline-offset: 3px; }')
  }
  if (id === 'overflow-wrap' || id === 'hyphens' || id === 'white-space' || id === 'text-wrap') {
    const html = markup.replace('class="sample"', 'class="sample" tabindex="0"')
    // Preserve the original wrap boundary while letting a keyboard user
    // inspect the full line when they choose nowrap or pre.
    return measured(html, sizeOf(), 'div { overflow: auto; } div:focus-visible { outline-offset: 3px; }')
  }
  if (id === 'multiline-cutoff' || id === 'border-not-showing' || id === 'spaces-disappear' ||
    id === 'text-wrap-mode' || id === 'word-break') {
    return measured(markup, sizeOf(), 'p { margin: 0; }')
  }
  if (id === 'text-wrap-style') {
    const css = centered + 'p { border-inline-end: 1px dashed color-mix(in srgb, CanvasText 44%, transparent); }'
    return { html: markup, css }
  }
}
