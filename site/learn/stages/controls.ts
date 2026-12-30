import { centered, measured, offsetOf, propertyOf, sizeOf } from './readings.ts'

const label = `
  label { line-height: 26px; }
  input, textarea { border-radius: 6px; }
  :focus-visible { outline: 2px solid CanvasText; outline-offset: 3px; }
`
const pill = 'button { border-radius: 7px; font-size: 16px; }'

export function controlStage(id: string, markup: string) {
  if (id === 'accent-color') {
    const css = label + `
      fieldset { border-radius: 10px; }
      input { margin: 0; width: 18px; height: 18px; vertical-align: middle; }
      label { display: inline-block; cursor: pointer; }
      label + label { margin-left: 10px; }
    `
    return measured(markup.replace('<input ', '<input id="pdf" '), 'PDF · ' + propertyOf(id, 'pdf'), css)
  }
  if (id === 'color-scheme') {
    return measured(markup, propertyOf('background-color'), 'section { border-radius: 10px; } input { font: inherit; }')
  }
  if (id === 'click-through-overlay') {
    const css = centered + `
      body { height: 100px; }
      details { line-height: 32px; }
      div { border-radius: 8px; }
      summary:focus-visible { outline: 2px solid CanvasText; }
    `
    return { html: markup, css }
  }
  if (id === 'hidden-still-focusable') {
    const css = centered + pill + `
      span { border-radius: 7px; }
      button:focus-visible { outline: 2px solid CanvasText; outline-offset: 2px; }
    `
    return { html: markup, css }
  }
  if (id === 'disabled-looking-button') {
    // Keep both controls visually identical. The native top layer must
    // leave the trigger reachable after the popover opens.
    const css = centered + pill + `
      body { height: 100px; }
      [popover] { inset: 92px auto auto 50%; margin: 0; transform: translateX(-50%); border-radius: 8px; }
    `
    return { html: markup, css }
  }
  if (id === 'lost-focus-ring') {
    return { html: markup, css: centered + pill + 'section { border-radius: 12px; }' }
  }
  if (id === 'hover-stuck' || id === 'pointer-events') {
    const css = centered + 'button { border-radius: 8px; }'
    return { html: markup, css }
  }
  if (id === 'touch-target-size') {
    // A stable guide, outside the button's actual hit area.
    const css = `
      body { display: grid; place-items: center; width: 44px; height: 44px; }
      button, body::before { grid-area: 1 / 1; }
      body::before {
        content: "";
        pointer-events: none;
        width: 44px;
        height: 44px;
        outline: 1px dashed color-mix(in srgb, CanvasText 60%, transparent);
        border-radius: 6px;
      }
    `
    return measured(markup, sizeOf(), css)
  }
  if (id === 'appearance') {
    return measured(markup, propertyOf(id), 'select { margin-left: 4px; }')
  }
  if (id === 'field-sizing') {
    return measured(markup, sizeOf(), label + 'body { width: 206px; } label { white-space: nowrap; }')
  }
  if (id === 'caret-color') return measured(markup, propertyOf(id), label)
  if (id === 'cursor') {
    return { html: markup, css: centered + 'body { height: 96px; } summary { width: 176px; margin-bottom: 8px; }' }
  }
  if (id === 'user-select') return { html: markup, css: centered + 'code { border-radius: 6px; }' }
  if (id === 'user-drag') {
    const html = markup.replace('class="sample"', 'class="sample" data-target')
    const css = 'body { width: 180px; text-align: center; } div { margin-top: 16px; border-radius: 6px; }'
    return measured(html, 'dragstart · <output data-drag-readout="item">0</output>', css)
  }
  if (id === 'visibility') {
    const html = markup.replace('<div>', '<div id="origin">').replace('<b>C', '<b id="last">C')
    return measured(html, 'C · ' + offsetOf('last'), 'b { border-radius: 4px; }')
  }
  if (id === 'resize') {
    // Pin the top left corner during a drag, including at maximum height.
    const css = label + 'body { height: 128px; width: 208px; } textarea { display: block; }'
    return measured(markup, sizeOf(), css)
  }
  if (id === 'touch-action') {
    return measured(markup, '<output aria-live="off" data-scroll-readout="item"></output>',
      'section { border-radius: 6px; } section:focus-visible { outline: 2px solid CanvasText; outline-offset: 2px; }')
  }
}
