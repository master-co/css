// The preview can measure paused frames without running a separate clock.
// Keep the animated elements and all timing declarations in the article.
export function animationStage(id: string, markup: string) {
  const tile = markup.replace('class="sample"', 'class="sample" id="tile"')
  const position = '<output data-position-readout="tile" data-position-origin="track"></output>'
  const readout = 'output { display: block; min-height: 18px; text-align: center; margin-top: 18px; font: 500 12px/18px ui-monospace, monospace; }'

  if (id === 'animation-name') {
    // Reserve the same space for either direction. The two guides start
    // at the center of the square in its untransformed position.
    const html = '<section id="track">' + tile + '</section>' + position
    const css = readout + `
      section { position: relative; width: 160px; height: 120px; }
      section::before {
        content: "";
        position: absolute;
        inset: 20px 20px 0;
        border: 1px dashed color-mix(in srgb, CanvasText 45%, transparent);
        border-width: 1px 0 0 1px;
      }
      div { position: relative; border-radius: 6px; }
    `
    return { html, css }
  }
  if (id === 'animation-duration' || id === 'animation-iteration-count') {
    const html = '<section>' + tile + '</section>' + (id === 'animation-duration'
      ? '<output data-style-readout="tile" data-style-property="rotate"></output>' : '')
    const css = readout + `
      section {
        display: grid;
        place-items: center;
        width: 100px;
        aspect-ratio: 1;
        border-radius: 50%;
        box-shadow: inset 0 0 0 1px color-mix(in srgb, CanvasText 35%, transparent);
        background: repeating-conic-gradient(CanvasText 0deg 1.5deg, transparent 1.5deg 30deg);
      }
      section::before { content: ""; width: 88px; height: 88px; border-radius: 50%; background: Canvas; }
      section::before, div { grid-area: 1 / 1; }
    `
    return { html, css }
  }
  if (id === 'animation-fill-mode') {
    const html = tile + '<output data-style-readout="tile" data-style-property="background-color"></output>'
    return { html, css: readout + 'body { text-align: center; } span { border-radius: 8px; }' }
  }
  if (id === 'animation-timeline') {
    const html = markup.replace('<section ', '<section id="track" ') + '<output data-scroll-readout="track"></output>'
    const css = readout + `
      section {
        width: 184px;
        border-radius: 6px;
        box-shadow: inset 0 0 0 1px color-mix(in srgb, CanvasText 30%, transparent);
        text-align: center;
      }
    `
    return { html, css }
  }
  const track = tile.replace(/<(section|div)>/, '<$1 id="track">')
  if (id === 'animation-delay' || id === 'animation-timing-function') {
    const html = track + '<output data-size-readout="tile"></output>'
    const css = readout + `
      #track { position: relative; }
      #track::after {
        content: "";
        position: absolute;
        inset: -5px 0;
        box-shadow: 1px 0 0 CanvasText;
        background: repeating-linear-gradient(90deg, CanvasText 0 1px, transparent 1px 40px);
        opacity: .4;
      }
    `
    return { html, css }
  }
  if (id === 'animation' || id === 'animation-direction' || id === 'animation-play-state') {
    const html = track + (id === 'animation-play-state' ? '<output aria-live="off" data-animation-readout="tile"></output>' : position)
    const css = readout + `
      #track { border-radius: 6px; }
      b { border-radius: 6px; line-height: 32px; }
    `
    return { html, css }
  }
}
