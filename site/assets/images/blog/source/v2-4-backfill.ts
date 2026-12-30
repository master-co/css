import { illustrations } from '../../../../content/blog/master-css-v2-4/illustrations'
import { drawing, type Theme } from '@master/internal-site/demo/illustration-materials.ts'

const figure = illustrations['backfill']

/** One line of CSS in the site's syntax inks: `[token, ink]` pairs, or plain punctuation. */
const line = (label: (value: string, kind?: 'code') => string, ...parts: (string | [string, 'function' | 'property' | 'number' | 'keyword'])[]) =>
  `<span class="code" data-rule data-label style="display:block;height:20px;font-size:11.5px;white-space:pre">${parts.map(part => typeof part === 'string'
    ? `<span style="color:var(--ui-code-punctuation)">${part}</span>`
    : `<span style="color:var(--ui-code-${part[1]})">${part[0]}</span>`).join('')}</span>`

// Reader question: what happens to a class the build never saw? The notice is what the reader sees. Its class list
// splits in two: the built stylesheet already holds one part, and only the other goes through the engine.
export default {
  id: 'v2-4-backfill',
  render(theme: Theme) {
    const { scene, label, icon, leader } = drawing(theme)
    const l = figure.labels
    const part = (id: string, value: string, tone: string) =>
      `<span class="code-part"${tone}><span class="code" data-label style="font-size:15px;line-height:24px">${value}</span><i class="code-bracket" data-anchor="${id}"></i></span>`
    const plain = (value: string) => `<span class="code" style="padding-block:4px;font-size:15px;line-height:24px;white-space:pre;color:var(--ui-text-disabled)">${value}</span>`
    const stylesheet = (id: string, x: number, width: number, title: string, note: string, css: string) =>
      `<div class="sheet anchor-center" data-anchor="${id}" style="left:${x}px;top:288px;width:${width}px;height:150px">
        <div class="row" style="justify-content:space-between"><span class="row" style="display:flex;gap:8px;align-items:center">${icon('fileCode')}${label(title)}</span>${label(note, 'edge')}</div>
        <div class="rule" style="flex:none"></div>
        <div>${css}</div>
      </div>`
    return scene(figure.title, figure.alt, `
      <style>.routes path[data-tone="neutral"] { --annotation-ink: var(--ui-text-muted); }</style>
      <div class="anchor-center" style="left:360px;top:44px;border-radius:var(--ui-radius-xl);background:var(--ui-surface-sheet);box-shadow:var(--ui-elevation-rise-1)">
        <div style="display:flex;gap:12px;padding:14px 18px;border-radius:inherit;background:color-mix(in oklab, oklch(91.5% .1909 101.1) 10%, transparent)">
          ${label(l.noticeTitle)}
          <span class="body" data-label style="font-size:14px">${l.notice}</span>
        </div>
      </div>
      <div class="annotated-code anchor-center" style="left:360px;top:130px">
        ${plain('class="')}${part('known', l.known, ' style="--annotation-ink:var(--ui-text-muted)"')}${plain(' ')}${part('missing', l.missing, ' data-tone="amber"')}${plain('"')}
      </div>
      ${leader('known', 'delivered', 192, 'neutral' as 'blue')}
      ${leader('missing', 'engine', 192, 'amber')}
      <div class="chip anchor-center" data-anchor="engine" style="left:518px;top:216px">${icon('cpu')}<span data-label>${l.engine}</span></div>
      ${leader('engine', 'added', 264, 'amber')}
      ${stylesheet('delivered', 184, 288, l.delivered, l.deliveredNote, [
        line(label, ['.flex', 'function'], ' { ', ['display', 'property'], ': ', ['flex', 'keyword'], '; }'),
        line(label, ['.gap-sm', 'function'], ' { ', ['gap', 'property'], ': var(', ['--spacing-sm', 'property'], '); }'),
        line(label, ['.p-md', 'function'], ' { ', ['padding', 'property'], ': var(', ['--spacing-md', 'property'], '); }')
      ].join(''))}
      ${stylesheet('added', 518, 324, l.added, l.addedNote, [
        line(label, ['.bg-yellow\\/\\.1', 'function'], ' {'),
        line(label, '  ', ['background-color', 'property'], ': color-mix(', ['in oklab', 'keyword'], ','),
        line(label, '    var(', ['--color-yellow', 'property'], ') ', ['10%', 'number'], ', transparent);'),
        line(label, '}')
      ].join(''))}
    `)
  }
}
