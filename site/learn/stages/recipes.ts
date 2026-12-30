import { centered, instrument, measured, offsetOf, propertyOf, sizeOf } from './readings.ts'

// Keep the browser's original 12px margins and the full inline axis
// for demos where the next 1px changes the result.
const vertical = `
  body {
    min-height: calc(100vh - 24px);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: center;
  }
`
const focus = ':focus-visible { outline: 2px solid light-dark(#105c96, #82c8ff); outline-offset: 3px; }'
const group = 'color-mix(in srgb, CanvasText 6%, transparent)'
const hairline = 'color-mix(in srgb, CanvasText 25%, transparent)'
const wide = new Set([
  'striped-surface', 'full-bleed-band', 'center-dialog', 'split-toolbar',
  'media-object', 'equal-card-actions', 'holy-grail-layout'
])
const small = new Set(['status-pill', 'striped-table', 'gradient-text', 'speech-bubble', 'quotation-mark'])

export function recipeStage(id: string, markup: string) {
  if (wide.has(id)) return { html: markup, css: vertical }
  if (small.has(id)) return { html: markup, css: centered }
  if (id === 'focus-within-field') {
    const css = centered + `
      fieldset { border: 1px solid ${hairline}; border-radius: 10px; }
      legend { font: 600 12px/20px ui-monospace, monospace; padding: 0 6px; }
      label { font-size: 14px; margin: 2px 4px; }
      input {
        border-radius: 4px;
        border: 1px solid ${hairline};
        padding: 6px;
        font: 16px/20px ui-monospace, monospace;
        background: ${group};
        color: CanvasText;
      }
      input:focus { outline: 2px solid CanvasText; outline-offset: 1px; }
    `
    return { html: markup, css }
  }
  if (id === 'checklist-state') {
    const css = centered + focus + `
      body { width: 152px; }
      label { cursor: pointer; border-radius: 8px; background: ${group}; }
      label + label { margin-top: 6px; }
      input { width: 16px; height: 16px; accent-color: #226da0; cursor: pointer; }
    `
    return { html: markup, css }
  }
  if (id === 'disclosure-marker') {
    const css = centered + focus + `
      body { width: 184px; height: 84px; }
      summary { font-weight: 600; padding: 10px 16px; background: ${group}; border-radius: 8px; }
      p { margin: 0; padding: 10px 0 0 35px; }
    `
    return { html: markup, css }
  }
  if (id === 'skip-link') {
    const css = focus + `
      nav { margin-bottom: 6px; }
      nav a, main { padding: 8px 12px; }
      nav a { display: inline-block; }
      main { border-radius: 6px; background: ${group}; }
      a.sample { outline-color: #105c96; border: 1px solid #99bed9; border-radius: 4px; }
    `
    return { html: markup, css }
  }
  if (id === 'visually-hidden') {
    const css = centered + focus + `
      body { width: 180px; }
      a { background: ${group}; border-radius: 6px; }
      [aria-hidden] { padding-inline: 4px; }
      p { margin: 10px 0 0; padding: 8px; border-top: 1px solid ${hairline}; font-family: ui-monospace, monospace; }
      p:target { background: ${group}; }
    `
    return { html: markup, css }
  }
  if (id === 'horizontal-gallery' || id === 'pinned-table-column' || id === 'code-scroll') {
    const tag = id === 'code-scroll' ? '<pre ' : '<section '
    const html = markup.replace(tag, tag + 'id="port" ')
      + '<output aria-live="off" data-scroll-readout="port"></output>'
    const css = vertical + focus + `
      section { width: 100%; margin-inline: auto; }
      section:focus-visible { outline-color: CanvasText; }
      output { display: block; min-height: 18px; margin-top: 14px; text-align: center; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'loading-dots') {
    let i = 0
    const label = ['dot1', 'dot2', 'dot3'].map(target => propertyOf('animation-delay', target)).join(' · ')
    const html = markup.replaceAll('<i ', () => '<i id="dot' + ++i + '" ') + '<footer id="reading">' + label + '</footer>'
    const css = instrument + 'div { padding: 10px 18px; background: ' + group + '; border-radius: 9px; } span { margin-left: 6px; }'
    return { html, css }
  }
  if (id === 'print-link-urls') {
    const css = centered + focus + `
      body { width: 180px; height: 100px; }
      label { display: block; background: ${group}; padding: 8px; border-radius: 6px; cursor: pointer; }
      p { margin: 8px 12px; }
    `
    return { html: markup, css }
  }
  if (id === 'avatar-stack') {
    const html = markup.replace('<ul>', '<ul id="row">') + '<footer id="reading">' + propertyOf('width', 'row') + '</footer>'
    return { html, css: instrument + 'ul { margin: 0; }' }
  }
  if (id === 'notification-dot' || id === 'progress-meter') {
    const html = id === 'notification-dot'
      ? markup.replace('<span>', '<span id="origin">')
      : markup.replace('<div ', '<div id="origin" ')
    return measured(html, offsetOf(), id === 'progress-meter' ? 'span { display: block; margin-bottom: 8px; }' : '')
  }
  if (id === 'star-rating') {
    const css = centered + 'body { text-align: center; } div { border-radius: 6px; } strong { display: block; margin-top: 10px; }'
    return { html: markup, css }
  }
  if (id === 'aspect-video') {
    return measured(markup, sizeOf(), 'body { margin-block: 6px; align-self: start; justify-self: stretch; } body div { margin-inline: auto; } #reading { bottom: 6px; }')
  }
  if (id === 'cover-caption') {
    return { html: markup, css: vertical + 'body figure { margin-inline: auto; overflow: hidden; border-radius: 8px; }' }
  }
  if (id === 'intrinsic-card-grid') {
    return { html: markup, css: 'article { text-align: center; }' }
  }
  if (id === 'responsive-nav') {
    return { html: markup, css: 'a { border-radius: 6px; } a:focus-visible { outline: 2px solid currentColor; outline-offset: -4px; }' }
  }
  if (id === 'breadcrumb-trail') {
    return { html: markup, css: vertical + focus + 'nav { background: ' + group + '; padding-inline: 16px; border-radius: 8px; }' }
  }
  if (id === 'fluid-type-scale') {
    const html = markup.replace('<h2 ', '<h2 id="heading" ').replace('<p>', '<p id="copy">')
      .replace('</h2>', propertyOf('font-size', 'heading') + '</h2>')
      .replace('</p>', propertyOf('font-size', 'copy') + '</p>')
    const css = centered + `
      h2, p { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; width: 192px; padding-block: 8px; }
      p { border-top: 1px solid ${hairline}; }
      output { font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'reading-measure' || id === 'balanced-heading') {
    return measured(markup, propertyOf('width'), 'body { justify-self: stretch; min-width: 0; } body h2 { margin-inline: auto; }')
  }
  if (id === 'hanging-list') {
    const css = centered + `
      ol { position: relative; }
      ol::before { content: ""; position: absolute; inset: 0 auto 0 4ch; border-right: 1px dashed CanvasText; opacity: .35; }
    `
    return { html: markup, css }
  }
  if (id === 'numbered-headings') {
    const css = centered + 'h2 { width: 128px; padding-block: 4px; } h2 + h2 { border-top: 1px solid ' + hairline + '; }'
    return { html: markup, css }
  }
}
