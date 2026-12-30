import { illustrations } from '../../../../content/blog/master-css-v2-4/illustrations'
import { drawing, type Theme } from '@master/internal-site/demo/illustration-materials.ts'

const figure = illustrations['backfill']

// Reader question: what does the page load for a class the build never saw? Three names end at the delivered
// stylesheet; only the one without a rule goes on through the engine, to a stylesheet of its own.
export default {
  id: 'v2-4-backfill',
  render(theme: Theme) {
    const { scene, sheet, label, text, mark, route } = drawing(theme)
    const l = figure.labels
    const rows = [110, 170, 230]
    return scene(figure.title, figure.alt, `
      ${text(56, 64, l.page, 'eyebrow')}
      ${text(496, 64, l.rules, 'eyebrow')}
      ${l.known.map((name, i) => sheet(56, rows[i], undefined, undefined, label(name, 'code'))).join('')}
      ${route('M152 134H440a8 8 0 0 1 8 8V194', { arrow: false })}
      ${route('M152 194H484')}
      ${route('M152 254H440a8 8 0 0 0 8 -8V194', { arrow: false })}
      ${mark(496, 184, 'fileCode', l.delivered)}
      ${text(520, 210, l.deliveredNote, 'note')}
      ${sheet(56, 354, undefined, undefined, label(l.missing, 'code'))}
      ${route('M200 378H276', { dashed: true })}
      ${mark(288, 368, 'cpu', l.engine)}
      ${text(312, 394, l.engineNote, 'note')}
      ${route('M384 378H484', { emphasis: true })}
      ${mark(496, 368, 'fileCode', l.added)}
      ${text(520, 394, l.addedRule, 'code')}
    `)
  }
}
