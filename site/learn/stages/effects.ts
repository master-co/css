import { centered, measured, offsetOf, propertyOf, sizeOf } from './readings.ts'

const tone = 'color-mix(in srgb, CanvasText 42%, transparent)'
const shapes = new Set(['shape-outside', 'shape-margin', 'shape-image-threshold'])
const controls = new Set(['transition', 'transition-delay', 'transition-duration', 'transition-property', 'transition-timing-function'])

// Leave the authored sibling selectors intact. Paint a lane behind each
// moving tile with its entire travel visible even before the first click.
function transitionStage(id: string, html: string) {
  const duration = id === 'transition-duration'
  const comparison = id === 'transition-timing-function'
  const property = id === 'transition-property'
  const width = comparison ? 168 : property ? 158 : duration ? 152 : 156
  const height = comparison ? 28 : property ? 48 : duration ? 18 : 36
  const rules = `
    body { width: ${width}px; position: relative; }
    label {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 40px;
      margin-bottom: 12px;
      cursor: pointer;
      font-weight: 600;
    }
    input { width: 18px; height: 18px; margin: 0; accent-color: #246b9b; cursor: pointer; }
    body::before, body::after {
      position: absolute;
      z-index: -1;
      inset-inline: 0;
      bottom: 0;
      height: ${height}px;
      border-radius: 6px;
      background: color-mix(in srgb, CanvasText 9%, transparent);
    }
    body::before { content: ""; }
    div, b, i { border-radius: 6px; }
  `
  const both = `
    body::after { content: ""; bottom: 36px; }
    b, i { line-height: 28px; font-style: normal; }
    b { margin-bottom: 8px; }
  `
  return { html, css: centered + rules + (comparison ? both : '') }
}

export function effectStage(id: string, markup: string) {
  if (controls.has(id)) return transitionStage(id, markup)
  if (shapes.has(id)) {
    // Keep the first line still when fewer letters fit, and mark where
    // rectangular float exclusion would have stopped each line.
    const css = centered + `
      div { min-height: 120px; }
      i { position: relative; }
      i::after {
        content: "";
        position: absolute;
        inset: -8px 0;
        z-index: -1;
        border-right: 1px dashed color-mix(in srgb, CanvasText 20%, transparent);
      }
    `
    return { html: markup, css }
  }
  if (id === 'clip-path') {
    const css = `
      section { position: relative; }
      section::before { content: ""; position: absolute; inset: -1px auto -1px -1px; width: 140px; border: 1px dashed ${tone}; }
    `
    return measured(markup, sizeOf(), css)
  }
  if (id === 'mask-image' || id === 'mask-size') {
    const css = centered + `
      html { background: Canvas; }
      body {
        --tint: color-mix(in srgb, CanvasText 9%, transparent);
        background: repeating-conic-gradient(var(--tint) 0 25%, transparent 0 50%) center / 16px 16px;
      }
    `
    return { html: markup, css }
  }
  if (id === 'filter' || id === 'backdrop-filter') {
    return { html: markup, css: centered + 'div { border-radius: 8px; text-align: center; } section { border-radius: 14px; } span, b { margin: 1px; border-radius: 6px; }' }
  }
  if (id === 'transform') {
    // Bounding rectangles grow when turned. A pair of zero-area markers
    // measures the shift of the center independently of the rotation.
    const html = markup.replace('<div>', '<div><i id="origin"></i>').replace('</b>', '<i id="point"></i></b>')
    const css = `
      body { width: 124px; height: 108px; }
      div, b { position: relative; }
      b { border-radius: 4px; }
      i { position: absolute; top: 50%; left: 50%; width: 0; height: 0; }
    `
    return measured(html, offsetOf('point'), css)
  }
  if (id === 'transform-origin') {
    return measured(markup, propertyOf('transform-origin'), 'b { border-radius: 4px; }')
  }
  if (id === 'transform-box') {
    const html = markup.replace('<svg ', '<svg id="origin" ')
    return measured(html, offsetOf(), 'svg { display: block; outline: 1px dashed ' + tone + '; }')
  }
  if (id === 'transform-style') {
    return { html: markup, css: centered + 'div, b { border-radius: 6px; }' }
  }
  if (id === 'perspective') {
    const html = markup.replace('<b>', '<b id="card">')
    return measured(html, sizeOf('card'), 'b { border-radius: 4px; }')
  }
  if (id === 'perspective-origin') {
    return measured(markup, propertyOf('perspective-origin'))
  }
  if (id === 'rotate') {
    const css = centered + `
      html { background: Canvas; }
      body {
        display: grid;
        place-items: center;
        border-radius: 50%;
        width: 110px;
        height: 110px;
        background: repeating-conic-gradient(CanvasText 0 1deg, transparent 1deg 45deg);
        box-shadow: inset 0 0 0 1px ${tone};
      }
      body::before { content: ""; background: Canvas; width: 96px; height: 96px; border-radius: 50%; }
      body::before, span { grid-area: 1 / 1; }
    `
    return { html: markup, css }
  }
  if (id === 'scale') {
    const css = `
      body { width: 168px; }
      section { position: relative; }
      section::before { content: ""; position: absolute; z-index: -1; inset: -12px -60px -12px -12px; background: #f4f9ff; border-radius: 8px; }
    `
    // The paint plane, including the extra 48px, must be light enough
    // for the translucent fill and the original dark letter in dark mode.
    return measured(markup, sizeOf(), css)
  }
  if (id === 'translate') {
    const html = markup.replace('<section>', '<section id="origin">')
    return measured(html, offsetOf(), 'section, div { border-radius: 6px; }')
  }
  if (id === 'will-change') {
    return { html: markup, css: centered + 'b, section { border-radius: 6px; }' }
  }
}
