import { illustrations } from '../../../../content/blog/master-css-v2-2/illustrations'
import { drawing, type Theme } from '@master/internal-site/demo/illustration-materials.ts'

const figure = illustrations['computed-names']

// Reader question: why must every candidate be in @theme static? The build side ends before the name exists;
// only the browser side has the --mode that completes it.
export default {
  id: 'v2-2-computed-names',
  render(theme: Theme) {
    const { scene, sheet, label, text, divider, codeScope, rule, route, row } = drawing(theme)
    const l = figure.labels
    return scene(figure.title, figure.alt, `
      ${text(56, 56, l.build, 'eyebrow')}
      ${text(424, 56, l.browser, 'eyebrow')}
      ${divider(372, 56, 424)}
      ${sheet(56, 104, 236, undefined, codeScope(l.static, row(label(l.light, 'code')) + row(label(l.dark, 'code'))))}
      ${route('M292 157H412')}
      ${sheet(424, 104, 240, undefined, label(l.root) + rule + label(l.deliveredLight, 'code') + label(l.deliveredDark, 'code'))}
      ${sheet(56, 292, 236, undefined, codeScope(l.theme, label(l.unused, 'code')))}
      ${text(56, 396, l.pruned, 'note')}
      ${sheet(424, 316, 240, undefined, label(l.card) + rule + label(l.mode, 'code'))}
      ${route('M496 316V226', { emphasis: true })}
      ${text(510, 262, l.picks, 'edge')}
    `)
  }
}
