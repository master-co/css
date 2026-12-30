import { centered, measured, propertyOf, sizeOf } from './readings.ts'

const svg = new Set(['stroke', 'stroke-width', 'fill'])

export function paintStage(id: string, markup: string) {
  if (id === 'background' || id === 'background-color') {
    const css = 'body { width: 210px; } section { border-radius: 12px; }'
    return measured(markup, propertyOf('background-color'), css)
  }
  if (id === 'background-image') {
    const css = centered + `
      body { width: 200px; }
      p { margin: 0 0 8px; font-weight: 500; }
      div { position: relative; }
      div::after {
        content: "";
        position: absolute;
        inset: 20px 0 auto;
        height: 6px;
        opacity: .45;
        background: repeating-linear-gradient(90deg, CanvasText 0 1px, transparent 1px 10%);
        box-shadow: 1px 0 CanvasText;
      }
    `
    return { html: markup, css }
  }
  if (id === 'background-position' || id === 'background-repeat' || id === 'background-size') {
    return measured(markup, sizeOf())
  }
  if (id === 'background-clip' || id === 'background-origin') {
    return { html: markup, css: centered + 'body { width: 202px; }' }
  }
  if (id === 'background-attachment') {
    return measured(markup, '<output aria-live="off" data-scroll-readout="item"></output>', `
      body { width: 200px; }
      div:focus-visible { outline: 2px solid CanvasText; outline-offset: 3px; }
    `)
  }
  if (id === 'background-blend-mode') {
    return measured(markup, propertyOf('background-color'), 'body { width: 200px; }')
  }
  if (id === 'color') {
    const html = markup.replace('<span>', '<span id="dot">')
    return measured(html, '● ' + propertyOf('background-color', 'dot'), 'div { border-radius: 12px; } span { margin-right: 4px; }')
  }
  if (svg.has(id)) {
    return measured(markup, propertyOf(id), 'svg { display: block; border-radius: 8px; }')
  }
  if (id === 'mix-blend-mode' || id === 'opacity') {
    // Preserve the intended white backdrop even on a dark page.
    const css = centered + 'body { width: 208px; } section { border-radius: 8px; } section > div { justify-content: center; }'
    return { html: markup, css }
  }
}
