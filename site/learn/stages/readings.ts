// Keep the number out of the measured formatting context. Reserve its
// position before hydration so a long reading can't shift the specimen.
export const centered = ':where(html) { min-height: 100%; display: grid; place-items: center; }'
export const instrument = centered + `
  body { padding-block-end: 26px; }
  #reading {
    position: absolute;
    bottom: 14px;
    inset-inline: 0;
    text-align: center;
    font: 500 12px/18px ui-monospace, monospace;
    font-variant-numeric: tabular-nums;
    color: CanvasText;
    pointer-events: none;
  }
`
export const propertyOf = (name: string, target = 'item') =>
  `<output data-style-readout="${target}" data-style-property="${name}" data-round-pixels></output>`
export const sizeOf = (target = 'item') => `<output data-size-readout="${target}"></output>`
export const offsetOf = (target = 'item', origin = 'origin') =>
  `<output data-position-readout="${target}" data-position-origin="${origin}"></output>`
export function measured(markup: string, label: string, css = '') {
  const html = markup.replace('class="sample"', 'class="sample" id="item"')
    + '<footer id="reading">' + label + '</footer>'
  return { html, css: instrument + css }
}
