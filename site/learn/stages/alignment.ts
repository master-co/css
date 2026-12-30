import { centered, instrument, measured, offsetOf, propertyOf, sizeOf } from './readings.ts'

const follows: Record<string, string> = {
  'align-content': 'C',
  'align-self': 'B',
  'justify-content': 'A',
  'justify-self': 'B',
  'place-content': 'A',
  'place-self': 'B',
  'break-before': 'B',
  'break-after': 'C',
  'flex-direction': 'C',
  'row-gap': 'C',
  'grid-auto-flow': 'C'
}

const dimensions: Record<string, string> = {
  display: 'A',
  'flex-wrap': 'C',
  'column-gap': 'A',
  grid: 'C',
  'grid-template': 'C',
  'grid-template-areas': 'B',
  'grid-auto-rows': 'C'
}

const pane = `
  section { position: relative; }
  b, i { border-radius: 4px; }
  section::after {
    content: "";
    position: absolute;
    pointer-events: none;
    border-color: color-mix(in srgb, CanvasText 35%, transparent);
    border-style: dashed;
    border-width: 0;
  }
`

function guide(id: string) {
  if (id === 'justify-items' || id === 'place-self' || id === 'place-items') {
    return pane + 'section::after { inset: 0 50% 0 auto; border-right-width: 1px; }'
  }
  if (id === 'justify-self') {
    return pane + 'section::after { inset: auto 0 50%; border-bottom-width: 1px; }'
  }
  if (id === 'place-content') {
    return pane + 'section::after { grid-area: 2 / 2; inset: 0; border-width: 1px; border-radius: 4px; }'
  }
  if (id === 'break-before' || id === 'break-after' || id === 'break-inside') {
    return 'section { column-rule: 1px dashed color-mix(in srgb, CanvasText 35%, transparent); }'
  }
  return 'b, i { border-radius: 4px; }'
}

function label(markup: string, letter: string) {
  return markup.replace(new RegExp('<(b|i)([^>]*)>' + letter + '<'), '<$1$2 id="tile">' + letter + '<')
}

export function alignmentStage(id: string, markup: string) {
  if (id === 'align-items') {
    const html = markup.replace(/([AB])</g, '<span></span>$1<')
    const css = centered + `
      b, i { border-radius: 4px; }
      span { display: inline-block; width: 0; height: 0; vertical-align: baseline; position: relative; }
      span::before {
        content: "";
        position: absolute;
        top: 0;
        left: -7px;
        width: calc(1em + 16px);
        border-top: 1px dashed currentColor;
        opacity: .65;
      }
    `
    return { html, css }
  }
  if (id === 'justify-items' || id === 'place-items' || id === 'break-inside') {
    return { html: markup, css: centered + guide(id) }
  }
  const target = follows[id]
  if (target) {
    const html = label(markup.replace('<section', '<section id="origin"'), target)
      + '<footer id="reading">' + target + ' · ' + offsetOf('tile') + '</footer>'
    return { html, css: instrument + guide(id) }
  }
  if (id === 'grid-auto-columns' || id === 'grid-template-columns' || id === 'grid-template-rows') {
    // The template readback includes the sizes of implicit tracks too.
    const property = id === 'grid-template-rows' ? id : 'grid-template-columns'
    return measured(markup, propertyOf(property), guide(id))
  }
  if (id === 'flex-basis' || id === 'grid-column' || id === 'grid-row' || id === 'grid-area') {
    const name = id === 'grid-area' ? 'B' : 'A'
    return measured(markup, name + ' · ' + sizeOf(), guide(id))
  }
  if (dimensions[id]) {
    const tile = dimensions[id]
    const html = label(markup, tile) + '<footer id="reading">' + tile + ' · ' + sizeOf('tile') + '</footer>'
    return { html, css: instrument + guide(id) }
  }
  if (id === 'columns' || id === 'column-span') {
    const target = id === 'columns' ? 'A' : 'C'
    const html = label(markup, target)
      + '<footer id="reading">' + target + ' · ' + sizeOf('tile') + '</footer>'
    const css = instrument + 'body { height: 128px; }'
    return { html, css }
  }
}
