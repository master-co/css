import { readFileSync } from 'node:fs'
import { drawing, type Theme } from '@master/internal-site/demo/illustration-materials.ts'
import { releaseFigures, type ReleaseFigureName } from '../../../../content/blog/master-css-v2/illustrations'
import { fieldworkMarkup, fieldworkSource, themeSource, releaseTheme, componentSource, componentMarkup } from '../../../../content/blog/master-css-v2/examples'
import { configuredExampleCSS, configuredMarkupClasses } from '@master/internal-site/css/configured-example.ts'

type Drawing = ReturnType<typeof drawing>

function inlinePhotos(markup: string) {
  return markup.replace(/src="(\/images\/blog\/v2\/[^"]+)"/g, (_, path) => `src="data:${path.endsWith('.webp') ? 'image/webp' : 'image/jpeg'};base64,${readFileSync(new URL(`../../../../public${path}`, import.meta.url)).toString('base64')}"`)
}

function fieldwork(d: Drawing) {
  const markup = fieldworkMarkup.replace(/<(span|p|h2|h3)\b/g, '<$1 data-label')
  return `<div class="release-board">${inlinePhotos(markup)}</div>`
}

function anatomy(d: Drawing) {
  return d.text(360, 56, 'A state and a condition, attached to one value', 'eyebrow', 'center')
    + '<div class="release-anatomy-source"><span class="edge" data-label>HTML / class attribute</span></div>'
    + d.codeParts(360, 122, [
      { id: 'color', value: 'fg-blue-70', tone: 'blue' },
      { id: 'state', value: ':hover', tone: 'violet' },
      { id: 'media', value: '@sm', tone: 'amber' }
    ])
    + d.annotation(155, 230, 'color-note', 'Color token', '--color-blue-70', 'blue')
    + d.annotation(360, 230, 'state-note', 'Element state', 'While hovered', 'violet')
    + d.annotation(565, 230, 'media-note', 'Media condition', 'Width ≥ 52.125rem', 'amber')
    + d.leader('color', 'color-note', 195, 'blue')
    + d.leader('state', 'state-note', 182, 'violet')
    + d.leader('media', 'media-note', 195, 'amber')
    + d.sheet(360, 306, undefined, undefined,
      d.row(d.icon('fileCode') + d.label('Generated CSS'))
      + d.codeScope('@media (width >= 52.125rem) {',
        d.codeScope('.fg-blue-70\\:hover\\@sm:hover {', '<span class="code release-color-value" data-label>color: var(--color-blue-70);</span>', 'violet'), 'amber'), 'center')
}

export const tokenMarkup = `<article class="grid gap-sm p-story r-lg bg-surface-raised fg-text-body"><p class="m(0) text-xs fg-brand" data-label>FIELD NOTES</p><h3 class="m(0) text-lg font-regular fg-text-strong" data-label>A shared visual language</h3><p class="m(0) text-xs fg-text-muted" data-label>Same content. Same spacing.</p><p class="m(0) text-xs fg-brand" data-label>Read the notes →</p></article>`

function tokens(d: Drawing) {
  return d.sheet(360, 30, undefined, undefined,
    d.row(d.icon('fileCode') + d.label('app.css') + '<span class="release-file-note">Project tokens</span>')
    + d.codeScope('@theme {', d.row(d.label(`--color-brand: light-dark(${releaseTheme.light}, ${releaseTheme.dark});`, 'code'))
      + d.row(d.label(`--spacing-story: ${releaseTheme.inset};`, 'code'))), 'center')
    + d.route('M360 164V178H192V204') + d.route('M360 178H528V204')
    + d.text(192, 213, 'Light scheme', 'eyebrow', 'center') + d.text(528, 213, 'Dark scheme', 'eyebrow', 'center')
    + `<div class="release-theme" data-mode="light" style="left:48px">${tokenMarkup}</div>`
    + `<div class="release-theme" data-mode="dark" style="left:384px">${tokenMarkup}</div>`
    + `<div class="release-token-ruler" style="left:48px">${d.label(`p-story · ${releaseTheme.inset}`, 'edge')}</div>`
    + `<div class="release-token-ruler" style="left:384px">${d.label(`p-story · ${releaseTheme.inset}`, 'edge')}</div>`
}

/** Alternative clients converge on the same contract, not on one shared running process. */
function mcp(d: Drawing, theme: Theme) {
  const clients = ['Codex', 'Claude Code', 'Cursor', 'Gemini CLI']
  const logos = ['openai', 'claude', 'cursor', 'googlegemini'].map(name =>
    `<span class="release-client-logo" data-brand="${name}">${readFileSync(new URL(`./brands/${name}.svg`, import.meta.url), 'utf8')}</span>`)
  const master = readFileSync(new URL(`../../../../public/brand/v2/logo/mark/master-mark-small-on-${theme}.svg`, import.meta.url), 'utf8')
  const positions = [108, 276, 444, 612]
  return d.text(360, 36, 'Choose your AI coding tool', 'eyebrow', 'center')
    + clients.map((client, index) => d.sheet(positions[index], 70, 144, undefined,
      `<div class="release-client">${logos[index]}${d.label(client, 'title')}</div>`, 'center')).join('')
    + positions.map(x => d.route(`M${x} 153V171`, { arrow: false })).join('')
    + d.route('M108 171H612', { arrow: false })
    + d.route('M360 171V213', { arrow: false })
    + d.text(386, 180, 'Local MCP / stdio', 'edge')
    + d.sheet(360, 215, 320, undefined,
      d.row(`<span class="release-master-logo">${master}</span>` + d.label('Master CSS MCP')) + d.rule
      + d.label('Inspect · lint · preview fixes', 'body'), 'center')
    + d.route('M360 312V355', { arrow: false })
    + d.sheet(360, 357, 430, undefined,
      d.row(d.icon('fileCode') + d.label('Your project definitions'))
      + d.label('Theme tokens · utilities · native CSS', 'note'), 'center')
    + d.text(360, 450, 'The server reads the project root you configure.', 'note', 'center')
}

function layers(d: Drawing) {
  const rail = `<div class="release-layer-order">${['theme', 'base', 'defaults', 'components', 'utilities'].map((name, index) => `<span data-label data-active="${index > 2}">${name}</span>`).join('')}</div>`
  return d.text(48, 32, 'Cascade order', 'eyebrow')
    + d.text(672, 32, 'Normal declarations →', 'edge', 'end') + rail
    + d.sheet(180, 137, undefined, undefined,
      d.row(d.icon('layers') + d.label('Shared component')) + d.rule
      + d.label('.story-link', 'code') + d.label('padding-inline: 1rem;', 'code'), 'center')
    + d.sheet(540, 137, undefined, undefined,
      d.row(d.icon('layers') + d.label('Local utility')) + d.rule
      + d.label('.px-lg', 'code') + d.label('padding-inline: var(--spacing-lg);', 'code'), 'center')
    + d.route('M180 250V284') + d.route('M540 250V284')
    + d.text(180, 294, 'story-link', 'code', 'center')
    + d.text(540, 294, 'story-link px-lg', 'code', 'center')
    + `<div class="release-links">${componentMarkup.replace(/<a /g, '<a data-label ')}</div>`
    + `<div class="release-padding-guide" style="left:180px">${d.label('1rem each side', 'edge')}</div>`
    + `<div class="release-padding-guide" style="left:540px">${d.label('1.5rem each side', 'edge')}</div>`
    + d.text(360, 439, 'A later layer changes the padding. The component stays shared.', 'note', 'center')
}

function delivery(d: Drawing) {
  return d.text(48, 30, 'Author once. Choose where CSS is generated.', 'eyebrow')
    + [145, 239, 333].map(top => `<div class="release-lane-rule" style="top:${top}px"></div>`).join('')
    + d.text(48, 79, '01', 'code') + d.text(86, 76, 'Static', 'title')
    + d.text(86, 101, 'At build time', 'note')
    + d.sheet(245, 66, undefined, undefined, d.row(d.icon('scan') + d.label('Source classes')) + d.label('p-md  fg-brand', 'code'))
    + d.route('M416 103H481')
    + d.mark(493, 78, 'fileCode', 'CSS stylesheet') + d.text(493, 105, 'No Master runtime', 'note')
    + d.text(48, 173, '02', 'code') + d.text(86, 170, 'Prerender', 'title')
    + d.text(86, 195, 'With the HTML', 'note')
    + d.sheet(245, 160, undefined, undefined, d.row(d.icon('file') + d.label('Rendered HTML')) + d.label('Classes in the page', 'edge'))
    + d.route('M418 197H481')
    + d.mark(493, 172, 'window', 'Page with CSS') + d.text(493, 199, 'No Master runtime', 'note')
    + d.text(48, 267, '03', 'code') + d.text(86, 264, 'Runtime', 'title')
    + d.text(86, 289, 'In the browser', 'note')
    + d.sheet(245, 254, undefined, undefined, d.row(d.icon('code') + d.label('DOM classes')) + d.label('New classes appear', 'edge'))
    + d.route('M418 291H481')
    + d.mark(493, 266, 'cpu', 'Generate rules') + d.text(493, 293, 'Browser engine', 'note')
    + d.text(48, 361, '04', 'code') + d.text(86, 358, 'Progressive', 'title')
    + d.text(86, 383, 'Initial + on demand', 'note')
    + d.sheet(245, 348, undefined, undefined, d.row(d.icon('file') + d.label('Rendered HTML')) + d.label('Classes in the page', 'edge'))
    + d.route('M418 385H481')
    + d.mark(493, 364, 'window', 'Page with CSS')
    + d.route('M508 394V418', { dashed: true })
    + d.chip(493, 425, undefined, 'cpu', 'Load engine')
    + d.text(521, 397, 'Uncovered class', 'edge')
}

function tools(d: Drawing) {
  return d.text(48, 30, 'Understand the conflict. Preview the change.', 'eyebrow')
    + d.window(48, 70, 624, 270,
      `<div class="release-editor">
        <div class="release-editor-file">${d.icon('code')}${d.label('journal.html', 'body')}${d.label('Fieldwork / src', 'edge')}</div>
        <div class="release-editor-code">
          <div class="release-code-line"><span class="release-line-number">12</span>${d.label('<article', 'code')}</div>
          <div class="release-code-line"><span class="release-line-number">13</span>${d.label('  class="', 'code')}<span class="code" data-label>p-md <u>p-lg</u></span>${d.label('">', 'code')}</div>
          <div class="release-code-line"><span class="release-line-number">14</span>${d.label('  Field notes', 'code')}</div>
          <div class="release-code-line"><span class="release-line-number">15</span>${d.label('</article>', 'code')}</div>
        </div>
        <div class="release-diagnostic"><span class="release-diagnostic-heading">${d.label('p-lg is overridden by p-md', 'body')}<span class="release-diagnostic-count">1 conflict</span></span>${d.label('@master/css/no-conflicting-classes', 'edge')}</div>
      </div>`)
    + d.sheet(360, 366, undefined, undefined,
      d.row(d.icon('check') + d.label('Fix preview') + '<span class="release-file-note">Remove the overridden class</span>')
      + d.label('<article class="p-md">Field notes</article>', 'code'), 'center')
    + d.text(360, 449, 'Editor · ESLint · MCP — one project vocabulary', 'note', 'center')
}

const renderers = { fieldwork, anatomy, tokens, layers, delivery, tools, mcp }

/** Each scene is a different visual argument. The generated CSS is real preset/compiler output. */
export function renderRelease(name: ReleaseFigureName, theme: Theme) {
  const figure = releaseFigures[name]
  const d = drawing(theme)
  const result = d.scene(figure.title, figure.description.join(' '), renderers[name](d, theme))
  const css = name === 'fieldwork'
    ? configuredExampleCSS(fieldworkSource, configuredMarkupClasses(fieldworkMarkup))
    : name === 'tokens' ? configuredExampleCSS(themeSource, configuredMarkupClasses(tokenMarkup))
    : name === 'layers' ? configuredExampleCSS(componentSource, configuredMarkupClasses(componentMarkup)) : ''
  const style = new URL('./illustration.css', import.meta.url).href
  return { ...result, html: result.html.replace('</head>', `<link rel="stylesheet" href="${style}"><style>@layer theme, base, defaults, components, utilities;${css}</style></head>`) }
}

/** Social artwork reuses the actual journal specimen, with a separate 1200 × 630 composition. */
