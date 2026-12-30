import { illustrations } from '../../../../content/blog/master-css-v2-3/illustrations'
import { drawing, type Theme } from '@master/internal-site/demo/illustration-materials.ts'

const figure = illustrations['class-names']

// Reader question: why is md:flex listed and story-card not? Each row is one name followed to its source of CSS;
// only the name without a source goes on to a suggestion.
export default {
  id: 'v2-3-class-names',
  render(theme: Theme) {
    const { scene, sheet, label, text, mark, divider, route } = drawing(theme)
    const l = figure.labels
    const rows = [
      { y: 130, name: l.generated, by: l.generatedBy, report: l.generatedReport, icon: 'cpu' },
      { y: 230, name: l.defined, by: l.definedBy, report: l.definedReport, icon: 'fileCode' }
    ] as const
    return scene(figure.title, figure.alt, `
      ${text(56, 64, l.markup, 'eyebrow')}
      ${text(256, 64, l.source, 'eyebrow')}
      ${text(520, 64, l.report, 'eyebrow')}
      ${divider(488, 60, 420)}
      ${rows.map(row => `
        ${sheet(56, row.y, undefined, undefined, label(row.name, 'code'))}
        ${route(`M176 ${row.y + 24}H244`)}
        ${mark(256, row.y + 14, row.icon, row.by)}
        ${text(520, row.y + 14, row.report, 'note')}
      `).join('')}
      ${sheet(56, 330, undefined, undefined, label(l.unknown, 'code'))}
      ${route('M176 354H244', { dashed: true })}
      ${text(256, 344, l.unknownBy, 'title')}
      ${route('M328 354H508', { emphasis: true })}
      ${sheet(520, 330, undefined, undefined, label(l.unknownReport, 'code'))}
    `)
  }
}
