import { centered, instrument, measured, propertyOf } from './readings.ts'

const paired = new Set(['font-family', 'font-kerning', 'font-variant-numeric', 'font-feature-settings'])
const specimen = new Set([
  'text-decoration', 'text-decoration-line', 'text-decoration-style', 'text-decoration-skip-ink',
  'text-underline-position', 'font-style', 'text-shadow', 'text-align-last'
])
const read = new Set([
  'text-underline-offset', 'text-decoration-color', 'font-variation-settings', '-webkit-text-fill-color',
  '-webkit-text-stroke-color', '-webkit-text-stroke-width', 'text-indent'
])
const edge = '1px dashed color-mix(in srgb, CanvasText 38%, transparent)'

export function typeStage(id: string, markup: string) {
  if (specimen.has(id)) return { html: markup, css: centered }
  if (read.has(id)) {
    const css = id === 'text-indent' ? 'body { justify-self: stretch; } body p { margin-inline: auto; }' : ''
    return measured(markup, propertyOf(id), css)
  }
  if (id === 'text-decoration-thickness') {
    const html = markup.replace('<div ', '<div id="large" ').replace('<small ', '<small id="small" ')
      + '<footer id="reading">32px · ' + propertyOf(id, 'large') + '　16px · ' + propertyOf(id, 'small') + '</footer>'
    return { html, css: instrument }
  }
  if (id === 'font-size') {
    return measured(markup, propertyOf(id), 'section { width: 164px; height: 76px; }')
  }
  if (id === 'font-weight') {
    return measured(markup, propertyOf(id), 'body { width: 176px; }')
  }
  if (id === 'font') {
    return measured(markup, propertyOf('font-size') + ' / ' + propertyOf('line-height'), 'body { width: 152px; height: 92px; }')
  }
  if (paired.has(id)) {
    // Keep each run together. The font in use may give identical
    // readings, e.g. when a face has no alternate numeral forms.
    const html = markup.replace('class="sample">', 'class="sample"><span id="top">')
      .replace('<br>', '</span><br><span id="bottom">').replace('</div>', '</span></div>')
      + '<footer id="reading">1 · ' + propertyOf('width', 'top') + '　2 · ' + propertyOf('width', 'bottom') + '</footer>'
    const css = instrument + `
      div { width: 176px; }
      span { display: inline-block; white-space: nowrap; position: relative; }
      span::after { content: ""; position: absolute; inset: .12em -3px .12em auto; border-right: ${edge}; }
    `
    return { html, css }
  }
  if (id === 'font-optical-sizing') {
    const html = markup.replace('>edition ', '><span id="large">edition</span> ').replace('<small>', '<small id="small">')
    return measured(html, propertyOf('width', 'large') + ' · ' + propertyOf('width', 'small'),
      'small, span { display: block; width: fit-content; }')
  }
  if (id === 'font-stretch' || id === 'letter-spacing' || id === 'word-spacing') {
    const css = 'body { width: 192px; } p { width: fit-content; white-space: nowrap; }'
    return measured(markup, propertyOf('width'), css)
  }
  if (id === '-webkit-text-stroke') {
    return measured(markup, propertyOf('-webkit-text-stroke-width') + ' · ' + propertyOf('-webkit-text-stroke-color'))
  }
  if (id === '-webkit-font-smoothing') {
    return measured(markup, '<output data-style-readout="item" data-style-property="-webkit-font-smoothing" data-empty-value="—"></output>',
      'section { width: 156px; border-radius: 8px; }')
  }
  if (id === 'text-rendering') {
    return measured(markup, propertyOf(id), 'svg { display: block; }')
  }
  if (id === 'text-transform') {
    return { html: markup, css: centered + 'body { width: 148px; }' }
  }
  if (id === 'line-height') {
    const html = markup.replace('<small>', '<small id="gate">')
    return measured(html, '24px · ' + propertyOf(id) + '　15px · ' + propertyOf(id, 'gate'), 'body { width: 144px; }')
  }
  if (id === 'text-align' || id === 'direction') {
    const css = centered + 'section { width: 184px; border-radius: 8px; } b { border-radius: 4px; }'
    return { html: markup, css }
  }
  if (id === 'vertical-align') {
    const html = markup.replace('<p>', '<p><i></i>')
    const css = centered + `
      p { position: relative; }
      i { display: inline-block; height: 0; width: 0; }
      i::before { content: ""; position: absolute; inset-inline: -15px; border-top: ${edge}; }
    `
    return { html, css }
  }
  if (id === 'writing-mode' || id === 'text-orientation') {
    return { html: markup, css: centered }
  }
}
