import type { Article } from './catalog'
import { alignmentStage } from './stages/alignment.ts'
import { animationStage } from './stages/animation.ts'
import { boxStage } from './stages/boxes.ts'
import { controlStage } from './stages/controls.ts'
import { effectStage } from './stages/effects.ts'
import { frameStage } from './stages/frames.ts'
import { geometryStage } from './stages/geometry.ts'
import { paintStage } from './stages/paint.ts'
import { recipeStage } from './stages/recipes.ts'
import { scrollStage } from './stages/scrolling.ts'
import { textFlowStage } from './stages/text-flow.ts'
import { spacingStage } from './stages/spacing.ts'
import { typeStage } from './stages/typography.ts'
import { centered as center } from './stages/readings.ts'

// Stage only intrinsically sized specimens. Percentage, viewport and
// containing-block lessons can depend on the unmodified document geometry.
const centered = new Set([
  'text-overflow',
  'container-queries', 'container-query-inactive', 'specificity', 'cascade-order',
  'inheritance', 'subgrid', 'bidi-isolation', 'writing-axes', 'important-layer-order',
  'print-page-split', 'scrollbar-layout-shift', 'flex-cross-axis', 'intrinsic-sizes',
  'grid-auto-placement', 'grid-line-names',
  'selector-not-matching', 'relational-selectors'
])

const rulers = new Set(['flex-grow', 'flex-shrink', 'flex-free-space', 'flex-negative-space', 'grid-fr', 'calc-mixed-units'])
const measure = `
  output {
    position: absolute;
    display: block;
    color: CanvasText;
    font: 500 12px/18px ui-monospace, monospace;
    text-align: center;
    white-space: nowrap;
    pointer-events: none;
    inset-inline: 0;
    top: calc(100% + 14px);
    border-top: 1px solid color-mix(in srgb, CanvasText 45%, transparent);
    padding-top: 5px;
  }
  output::before, output::after {
    content: "";
    position: absolute;
    inline-size: 1px;
    block-size: 7px;
    top: -4px;
    left: 0;
    background: currentColor;
  }
  output::after { left: auto; right: 0; }
`
const above = (parent: string, distance = 12) => `
  ${parent} > output {
    top: auto;
    bottom: calc(100% + ${distance}px);
    border-top: 0;
    border-bottom: 1px solid color-mix(in srgb, CanvasText 45%, transparent);
    padding: 0 0 5px;
  }
  ${parent} > output::before, ${parent} > output::after { top: auto; bottom: -4px; }
`
const widthOf = (target: string) =>
  `<output data-style-readout="${target}" data-style-property="width" data-round-pixels></output>`

/** Use the shared viewport's browser measurements. Never predict a number
 * from the selected value or include a measuring overlay in copied code. */
export function stage(article: Article, markup: string) {
  const { id } = article
  if (id === 'animation' || id.startsWith('animation-')) {
    const sample = animationStage(id, markup)
    if (sample) return { html: sample.html, css: center + sample.css }
  }
  const specimen = frameStage(id, markup) ?? recipeStage(id, markup) ?? effectStage(id, markup)
    ?? alignmentStage(id, markup) ?? boxStage(id, markup) ?? spacingStage(id, markup) ?? geometryStage(id, markup)
    ?? paintStage(id, markup) ?? controlStage(id, markup) ?? typeStage(id, markup)
    ?? scrollStage(id, markup) ?? textFlowStage(id, markup)
  if (specimen) return specimen
  if (id === 'transition-display-none') {
    const html = markup.replace('<div ', '<div id="panel" ')
      + '<aside>A · <output data-style-readout="panel" data-style-property="display"></output></aside>'
    const css = center + `
      /* Keep the control still when the panel leaves the layout. */
      body { position: relative; width: 180px; height: 148px; }
      label { display: flex; gap: 8px; align-items: center; height: 40px; cursor: pointer; font: 500 13px/18px ui-monospace, monospace; }
      input { margin: 0; }
      div, footer { border-radius: 6px; font-weight: 600; }
      footer { line-height: 26px; margin-top: 4px; padding-inline: 12px; background: color-mix(in srgb, CanvasText 8%, transparent); }
      aside { position: absolute; inset: auto 0 0; text-align: center; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'transition-no-start') {
    const html = markup.replace('<button ', '<button id="edge" ')
      + '<aside><output data-style-readout="edge" data-style-property="padding-inline-start" data-round-pixels></output>'
      + ' · <output data-style-readout="edge" data-style-property="padding-inline-end" data-round-pixels></output></aside>'
    const css = center + `
      body { text-align: center; }
      button {
        appearance: none;
        cursor: pointer;
        border: 1px solid #72a8cc;
        border-radius: 8px;
        color: #103859;
        font: 600 16px/24px system-ui, sans-serif;
        background: linear-gradient(#f5faff 0 0) content-box, #c2e3fa;
      }
      button:focus-visible { outline: 2px solid CanvasText; outline-offset: 3px; }
      aside { margin-top: 16px; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'anchor-under-header') {
    const html = markup.replace('<section ', '<section id="port" ')
      + '<aside>B · <output data-scroll-offset="target" data-scrollport="port"></output></aside>'
    const css = center + `
      section { width: 196px; border-radius: 6px; outline: 1px solid color-mix(in srgb, CanvasText 22%, transparent); }
      header { z-index: 1; }
      a { display: block; padding-inline: 12px; }
      a:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
      div { padding-inline: 12px; line-height: 32px; }
      div::after {
        display: block;
        content: "";
        height: 108px;
        background: repeating-linear-gradient(transparent 0 8px, color-mix(in srgb, CanvasText 9%, transparent) 8px 14px);
      }
      #target { background: color-mix(in srgb, #e6a648 16%, transparent); }
      aside { margin-top: 12px; text-align: center; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'reduced-motion') {
    const html = '<section>' + markup.replace('<div ', '<div id="tile" ') + '</section>'
      + '<aside><output data-style-readout="tile" data-style-property="--motion" data-empty-value="∅"></output>'
      + ' → <output data-style-readout="tile" data-style-property="transition-property"></output></aside>'
    const css = center + `
      section { position: relative; width: 144px; margin: auto; isolation: isolate; }
      label { display: flex; gap: 6px; align-items: center; width: fit-content; min-width: 44px; min-height: 44px; cursor: pointer; }
      input { margin: 0; }
      div { line-height: 32px; border-radius: 6px; }
      section::before {
        content: "";
        position: absolute;
        inset: auto 0 0;
        z-index: -1;
        height: 32px;
        border-radius: 6px;
        background: color-mix(in srgb, CanvasText 8%, transparent);
      }
      @media (prefers-reduced-motion: no-preference) { div { --motion: no-preference; } }
      @media (prefers-reduced-motion: reduce) { div { --motion: reduce; } }
      aside { margin: 16px 0; min-width: 28ch; text-align: center; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'transform-overwritten') {
    // Rotating a square changes its bounding rectangle. Measure two
    // dimensionless points so the readout follows the center of the tile.
    const tile = markup.replace('</div>', '<i id="point"></i></div>')
    const html = '<section><i id="origin"></i>' + tile + '</section>'
      + '<output data-position-readout="point" data-position-origin="origin"></output>'
    const css = center + `
      section { position: relative; width: 48px; margin: 0 60px 48px 0; }
      section::before {
        position: absolute;
        content: "";
        inset: 0;
        outline: 1px dashed color-mix(in srgb, CanvasText 48%, transparent);
        border-radius: 6px;
      }
      i { position: absolute; left: 50%; top: 50%; }
      #origin::before, #origin::after {
        position: absolute;
        content: "";
        width: 10px;
        height: 1px;
        left: -5px;
        background: CanvasText;
      }
      #origin::after { transform: rotate(90deg); }
      div { position: relative; border-radius: 6px; }
      output { display: block; text-align: center; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'animation-restarts') {
    const html = markup.replace('<b ', '<b id="tile" ')
      + '<output aria-live="off" data-animation-readout="tile"></output>'
    const css = center + `
      section { width: 180px; border-radius: 6px; background: color-mix(in srgb, CanvasText 8%, transparent); }
      b { line-height: 32px; border-radius: 6px; }
      output { display: block; text-align: center; margin-top: 16px; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'motion-curves') {
    const html = markup.replace('<b ', '<b id="tile" ')
      + '<output data-style-readout="tile" data-style-property="translate" data-round-pixels></output>'
    const css = center + `
      section { position: relative; width: 176px; padding-block: 12px; }
      section::before {
        content: "";
        position: absolute;
        bottom: 0;
        width: 144px;
        height: 6px;
        border: solid color-mix(in srgb, CanvasText 50%, transparent);
        border-width: 0 1px 1px;
        left: -1px;
      }
      b { position: relative; line-height: 32px; border-radius: 5px; }
      b::after {
        position: absolute;
        content: "";
        top: calc(100% + 8px);
        left: -4px;
        width: 8px;
        height: 8px;
        background: #438abf;
        border-radius: 50%;
      }
      output { display: block; text-align: center; margin-top: 18px; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'transform-order') {
    const html = markup.replace('<section>', '<section id="slot">').replace('<b ', '<b id="tile" ')
      + '<output data-position-readout="tile" data-position-origin="slot"></output>'
    const css = center + `
      body { width: 84px; height: 84px; margin-bottom: 44px; position: relative; }
      #slot { margin: 0; }
      b { border-radius: 6px; }
      body::before, body::after {
        position: absolute;
        content: "";
        width: 36px;
        height: 36px;
        outline: 1px dashed color-mix(in srgb, CanvasText 25%, transparent);
        border-radius: 6px;
      }
      body::before { top: 0; right: 0; }
      body::after { bottom: 0; left: 0; }
      output {
        position: absolute;
        top: calc(100% + 16px);
        left: 50%;
        transform: translateX(-50%);
        font: 500 12px/18px ui-monospace, monospace;
        white-space: nowrap;
      }
    `
    return { html, css }
  }
  if (id === 'alpha-compositing') {
    const css = center + `
      section { position: relative; margin-top: 30px; border-radius: 10px; }
      section::before, section::after {
        position: absolute;
        bottom: calc(100% + 12px);
        width: 50%;
        text-align: center;
        font: 500 13px/18px ui-monospace, monospace;
      }
      section::before { content: "#fff"; left: 0; }
      section::after { content: "#58bcec"; right: 0; }
    `
    return { html: markup, css }
  }
  if (id === 'currentcolor') {
    const html = markup.replace(/([AB]) <i class="sample"><\/i>/g, (_, name) =>
      `<span>${name}</span><i id="${name}" class="sample"></i><output data-style-readout="${name}" data-style-property="background-color"></output>`)
    const css = center + `
      article, aside {
        display: grid;
        grid-template-columns: 38px 1fr;
        grid-template-rows: 24px 20px;
        align-items: center;
        width: 172px;
        border-radius: 10px;
        text-align: center;
      }
      aside { margin-top: 8px; }
      span { grid-row: 1 / 3; }
      i { justify-self: center; border-radius: 4px; }
      output { grid-column: 2; color: #273449; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'color-interpolation') {
    const html = markup.replace('<b class=', '<b id="mix" class=')
      + '<output data-style-readout="mix" data-style-property="background-color"></output>'
    const css = center + `
      body { width: min(272px, 100% - 28px); }
      div { justify-content: center; gap: 6px; }
      b { border-radius: 9px; }
      .sample { outline: 1px solid CanvasText; outline-offset: 3px; }
      output { display: block; min-height: 36px; text-align: center; margin-top: 18px; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'pseudo-elements') {
    // Measure around the label so the strong element still has exactly
    // one text node and no element children.
    const html = '<section><div id="label">' + markup + widthOf('label') + '</div></section>'
    const css = center + measure + `
      section { width: 142px; margin-bottom: 28px; font-size: 24px; }
      div { position: relative; width: fit-content; }
    `
    return { html, css }
  }
  if (id === 'structural-selectors') {
    // A CSS counter skips display:none. Label the actual matches instead.
    const css = center + `
      section { text-align: center; }
      b { width: 24px; margin: 2px; border-radius: 8px; }
      b::after { display: block; font: 500 12px/16px ui-monospace, monospace; margin-top: 6px; }
      b:nth-child(1)::after { content: "1"; }
      b:nth-child(2)::after { content: "2"; }
      b:nth-child(3)::after { content: "3"; }
      b:nth-child(4)::after { content: "4"; }
    `
    return { html: markup, css }
  }
  if (id === 'feature-queries') {
    const css = center + `
      section { width: 186px; }
      b { text-align: center; }
      section > b:last-child { background: #bde8dd; color: #123f37; }
    `
    return { html: markup, css }
  }
  if (id === 'min-max-clamp') {
    const css = center + `
      section { position: relative; }
      b { line-height: 36px; text-align: center; }
      output {
        position: absolute;
        left: 174px;
        width: 38px;
        text-align: end;
        top: 0;
        font: 500 12px/36px ui-monospace, monospace;
        color: CanvasText;
      }
    `
    const html = markup.replace(/<b class="sample">([ABC])<\/b>/g, (_, name) =>
      `<b class="sample" id="${name}">${name}${widthOf(name)}</b>`)
    return { html, css }
  }
  if (id === 'relative-font-units') {
    const reading = (id: string) => `<output data-style-readout="${id}" data-style-property="font-size"></output>`
    const html = markup.replace('<article>A', '<article id="parent"><b>A' + reading('parent') + '</b>')
      .replace('<span ', '<span id="child" ').replace('</span>', reading('child') + '</span>')
    const css = center + `
      b, span { display: block; position: relative; width: 116px; font-weight: inherit; }
      output {
        position: absolute;
        inset-inline-end: 0;
        top: 50%;
        transform: translateY(-50%);
        font: 500 12px/16px ui-monospace, monospace;
        color: CanvasText;
      }
    `
    return { html, css }
  }
  if (id === 'percentage-bases') {
    const css = center + measure + above('article', 10) + `
      article, aside { position: relative; }
      div { text-align: center; line-height: 26px; position: relative; }
      div::before {
        position: absolute;
        inset: 0 0 26px;
        content: "";
        background: repeating-linear-gradient(-45deg, #1c507622 0 3px, transparent 3px 6px);
      }
      article, aside { display: flow-root; }
      article > div, aside > div { margin-bottom: 0; }
      aside { margin-top: 8px; }
      div output {
        position: absolute;
        inset: auto 6px 0 auto;
        font: 500 12px/26px ui-monospace, monospace;
        color: inherit;
        border: 0;
        padding: 0;
      }
      div output::before, div output::after { display: none; }
    `
    const html = markup.replace(/<(article|aside)><div class="sample">([AB])<\/div>/g, (_, tag, name) =>
      `<${tag} id="${tag}"><div class="sample" id="${name}">${name}<output data-style-readout="${name}" data-style-property="padding-top"></output></div>${widthOf(tag)}`)
    return { html, css }
  }
  if (id === 'inline-formatting') {
    const css = center + `
      section {
        background: repeating-linear-gradient(transparent 0 calc(1lh - 1px),
          color-mix(in srgb, CanvasText 24%, transparent) 0 1lh);
        border-inline: 1px dashed color-mix(in srgb, CanvasText 40%, transparent);
      }
    `
    return { html: markup, css }
  }
  if (id === 'baseline-alignment') {
    // A zero-sized inline-block's bottom sits on the text baseline.
    // Keep the measuring marks in the parent's typeface for real ex units.
    const html = markup.replace('<div>', '<div><i aria-hidden="true"></i>')
    const css = center + `
      div { position: relative; width: max-content; }
      i { display: inline-block; width: 0; height: 0; font: inherit; }
      i::before, i::after {
        content: "";
        display: block;
        position: absolute;
        inset-inline: -28px;
        border-top: 1px solid color-mix(in srgb, CanvasText 55%, transparent);
        pointer-events: none;
      }
      i::after { transform: translateY(-.5ex); border-top-style: dashed; }
    `
    return { html, css }
  }
  if (id === 'replaced-elements') {
    const html = markup.replace('<img ', '<img id="photo" ')
      + '<output data-size-readout="photo"></output>'
    const css = center + `
      body { line-height: 0; }
      output { display: block; margin-top: 14px; text-align: center; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'formatting-context') {
    return { html: markup, css: center + 'body { width: min(220px, 100% - 24px); }' }
  }
  if (id === 'margin-collapse') {
    // Measure from the bottom of A to the top of B. An in-flow sibling
    // between them would prevent the very collapse this example teaches.
    const html = markup.replace('<b>A', '<b>A<span id="end"></span>')
      .replace('<i>', '<i id="next">')
      + '<output data-scroll-offset="next" data-scrollport="end"></output>'
    const css = center + `
      body { position: relative; width: 176px; }
      b, i { line-height: 32px; text-align: center; }
      b { position: relative; }
      b span { position: absolute; top: 100%; left: 0; }
      output {
        position: absolute;
        inset-block: 32px;
        inset-inline: 50% auto;
        transform: translateX(-50%);
        display: grid;
        align-items: center;
        font: 500 12px/16px ui-monospace, monospace;
        white-space: nowrap;
      }
      output::before, output::after {
        content: "";
        position: absolute;
        inset-block: 0;
        width: 1px;
        background: color-mix(in srgb, CanvasText 45%, transparent);
      }
      output::before { right: calc(100% + 10px); }
      output::after { left: calc(100% + 10px); }
    `
    return { html, css }
  }
  if (id === 'specificity-id') {
    // Keep the original selectors intact. Only the first label has #pin.
    const css = center + `
      section { position: relative; margin-bottom: 36px; }
      section > b { width: 32px; text-align: center; }
      output {
        position: absolute;
        top: calc(100% + 14px);
        display: block;
        width: 32px;
        color: CanvasText;
        font: 500 12px/18px ui-monospace, monospace;
      }
    `
    const html = markup.replace('<b class=', '<b id="other" class=')
      .replace(/([AB])<\/b>/g, (_, name) =>
        `<output data-style-readout="${name === 'A' ? 'pin' : 'other'}" data-style-property="padding-left"></output>${name}</b>`)
    return { html, css }
  }
  if (id === 'initial-unset-revert') {
    const css = center + `
      body { width: min(192px, 100% - 24px); text-align: center; }
      output { display: block; margin-top: 14px; font: 500 12px/18px ui-monospace, monospace; }
    `
    const html = markup.replace('<div ', '<div id="subject" ')
      + '<output data-style-readout="subject" data-style-property="display"></output>'
    return { html, css }
  }
  if (id === 'line-breaking') {
    // Seven columns in the same monospace face as the text. Backgrounds
    // preserve the text node and its original spaces and line feed.
    const css = center + `
      div {
        background: repeating-linear-gradient(90deg,
          color-mix(in srgb, CanvasText 10%, transparent) 0 1ch,
          color-mix(in srgb, CanvasText 3%, transparent) 1ch 2ch)
          content-box;
      }
    `
    return { html: markup, css }
  }
  if (id === 'white-space') {
    // The nowrap line should visibly cross its box, with room to read the end.
    return { html: markup, css: center + 'body { width: min(26ch, 100% - 24px); }' }
  }
  if (id === 'media-queries') {
    const css = measure + `
      body { min-height: calc(100vh - 24px); display: grid; align-content: center; }
      section { position: relative; margin-top: 28px; }
      output { left: 0; right: 0; bottom: 100%; top: auto; transform: translateY(-12px); }
    `
    const html = markup.replace('<section ', '<section id="pair" ')
      .replace('</section>', '<output data-style-readout="pair" data-style-property="width"></output></section>')
    return { html, css }
  }
  if (id === 'viewport-units' || id === 'horizontal-scroll-vw') {
    const bounded = id === 'viewport-units'
    const [parent, child] = bounded ? ['section', 'div'] : ['main', 'b']
    const css = measure + above(parent) + `
      ${parent}, ${child} { position: relative; }
    ` + (bounded
      ? center + 'body { width: max(162px, 50vw); }'
      : 'body { display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; min-height: calc(100vh - 16px); }')
    const html = markup.replace(`<${parent}>`, `<${parent} id="track">`)
      .replace(`<${child} `, `<${child} id="strip" `)
      .replace(`</${child}>`, `${widthOf('strip')}</${child}>${widthOf('track')}`)
    return { html, css }
  }
  if (id === 'intrinsic-sizes') {
    const css = center + measure + above('section') + `
      body { min-width: 15ch; font: 20px/1.5 monospace; }
      section, div { position: relative; }
    `
    const html = markup.replace(/<section\b/, '<section id="slot"')
      .replace('<div ', '<div id="words" ')
      .replace('</div>', widthOf('words') + '</div>' + widthOf('slot'))
    return { html, css }
  }
  if (id === 'container-queries') {
    const html = markup.replace(/<div class="sample"><p>([AB])<\/p>/g, (_, name) =>
      `<div class="sample" id="${name}"><p>${name}<output data-style-readout="${name}" data-style-property="width"></output></p>`)
    return { html, css: center }
  }
  if (id === 'container-query-inactive') {
    const css = center + measure + `
      section { position: relative; margin-bottom: 26px; }
    `
    const html = markup.replace('<section ', '<section id="slot" ')
      .replace('</section>', '<output data-style-readout="slot" data-style-property="width"></output></section>')
    return { html, css }
  }
  if (id === 'scrollbar-layout-shift') {
    const html = markup.replace('<summary>', '<summary id="line">')
      + '<output data-size-readout="line"></output>'
    const css = center + `
      output { display: block; margin-top: 14px; text-align: center; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'scroll-snap-stop') {
    const html = markup.replace('<section ', '<section id="stops" ')
      + '<output aria-live="off" data-scroll-readout="stops"></output>'
    const css = center + `
      body { width: min(260px, 100% - 36px); }
      section { outline: 1px solid color-mix(in srgb, CanvasText 30%, transparent); }
      b { font-size: 24px; }
      output { display: block; margin-top: 14px; text-align: center; font: 500 12px/18px ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'custom-property-fallback') {
    const html = markup.replace(/<b class="sample">([AB])<\/b>/g, (_, name) =>
      `<b id="${name}" class="sample">${name}</b><div>--ink: <output data-style-readout="${name}" data-style-property="--ink" data-empty-value="∅"></output>`
      + `<br><output data-style-readout="${name}" data-style-property="color"></output></div>`)
    const css = center + `
      section { display: flex; gap: 20px; align-items: center; }
      div { min-width: 18ch; font: 500 12px/1.6 ui-monospace, monospace; }
    `
    return { html, css }
  }
  if (id === 'variable-invalid-value') {
    const css = center + `
      section { text-align: center; }
      dl {
        display: grid;
        grid-template-columns: max-content 1fr;
        font: 500 12px/1.7 ui-monospace, monospace;
        margin: 12px 0 0;
        column-gap: 14px;
      }
      dd { margin: 0; }
    `
    const html = markup.replace('<b ', '<b id="child" ') + '<dl>'
      + ['--size', '--tone', 'color'].map(key =>
        `<dt>${key}</dt><dd><output data-style-readout="child" data-style-property="${key}" data-empty-value="∅"></output></dd>`
      ).join('') + '</dl>'
    return { html, css }
  }
  if (id === 'subgrid') {
    const css = center + measure + above('b') + `
      article > b, section > i { position: relative; text-align: center; }
    `
    const html = markup.replace(/<(b|i)>([ABCD])<\/(?:b|i)>/g, (_, tag, name) =>
      `<${tag} id="${name}">${name}<output data-style-readout="${name}" data-style-property="width"></output></${tag}>`)
    return { html, css }
  }
  if (id === 'grid-line-names') {
    // The annotations follow the same named lines as the item, without
    // taking any grid cells or deriving positions from fixed pixel offsets.
    const css = center + measure + `
      section, b { position: relative; }
      span { position: absolute; inset-block-end: 100%; padding-block-end: 16px; font: 500 12px/16px ui-monospace, monospace; }
      span::after { position: absolute; content: ""; inset-block-end: 4px; height: 8px; width: 1px; background: currentColor; }
      span:first-of-type { grid-column: rail / body; inset-inline-start: 0; }
      span:nth-of-type(2) { grid-column: body / end; inset-inline-start: 0; transform: translateX(-50%); }
      span:last-of-type { grid-column: body / end; inset-inline-end: 0; }
      span:first-of-type::after { left: 0; }
      span:nth-of-type(2)::after { left: 50%; }
      span:last-of-type::after { right: 0; }
    `
    const html = markup.replace('<b ', '<b id="range" ')
      .replace('</b>', widthOf('range') + '</b><span>rail</span><span>body</span><span>end</span>')
    return { html, css }
  }
  if (id === 'grid-auto-placement') {
    const css = center + `
      section { position: relative; isolation: isolate; }
      section::after {
        content: "";
        position: absolute;
        grid-area: 2 / 2;
        inset: 0;
        border: 1px dashed color-mix(in srgb, CanvasText 55%, transparent);
        z-index: -1;
      }
    `
    return { html: markup, css }
  }
  if (id === 'box-model') {
    const css = center + measure + above('section', 18) + `
      section, div { position: relative; }
      section > output { inset-inline: -4px; }
      div > output { top: calc(100% + 30px); }
    `
    const html = markup.replace('<section ', '<section id="outer" ')
      .replace('<div>A</div>', '<div id="inner">A<output data-style-readout="inner" data-style-property="width"></output></div><output data-size-readout="outer"></output>')
    return { html, css }
  }
  if (rulers.has(id)) {
    const total = id === 'flex-free-space' || id === 'flex-negative-space' || id === 'calc-mixed-units'
    const css = center + measure + 'section > * { position: relative; }'
      + (total ? above('body') + 'body { position: relative; } section > :is(b, i) { text-align: center; line-height: 40px; }' : '')
      + (id === 'calc-mixed-units' ? 'body { margin-right: 56px; margin-left: 8px; }' : '')
    let html = markup.replace(/<(b|i)([^>]*)>([AB])<\/(?:b|i)>/g, (_, tag, attributes, name) =>
      `<${tag}${attributes} id="${name}">${name}<output data-style-readout="${name}" data-style-property="width" data-round-pixels></output></${tag}>`)
    if (total) {
      // Keep the total outside the row. A third flex child would consume
      // space and stop the actual last item matching :last-child.
      html = html.replace('<section>', '<section id="line">') + widthOf('line')
    }
    return { html, css }
  }
  return { html: markup, css: centered.has(id) ? center : '' }
}
