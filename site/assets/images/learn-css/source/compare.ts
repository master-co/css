import { themeStyle } from './materials'
import { drawing, type Theme } from '@master/internal-site/demo/illustration-materials.ts'

/** Each comparison keeps the viewport or item size constant. In the stacking
 * study B and C actually overlap, so the visible edge identifies the winner. */
export function comparison(id: string) {
  return { id, render(theme: Theme) {
    const { scene: draw, window, sheet, bars, text, label, divider, route } = drawing(theme)
    const scene = (...args: Parameters<typeof draw>) => {
      const result = draw(...args)
      return { ...result, html: result.html.replace('</head>', () => themeStyle + '</head>') }
    }
    const title = (x: number, y: number, value: string) => text(x, y, value, 'code', 'center')
    const tile = (x: number, y: number, width: number, name: string, height = 58) =>
      sheet(x, y, width, height, label(name, 'code'))
    const frames = (a: string, b: string, left: string, right: string) =>
      title(194, 66, a) + title(526, 66, b) + window(48, 104, 292, 252) + window(380, 104, 292, 252)
      + text(194, 380, left, 'body', 'center') + text(526, 380, right, 'body', 'center')
    switch (id) {
      case 'index':
        return scene('One layout, two spellings', 'The two declarations leave the same 24 pixel gap between A and B.',
          text(360, 62, '24px', 'title', 'center') + route('M348 99V87H372V99', { arrow: false, emphasis: true })
          + tile(188, 104, 160, 'A', 82) + tile(372, 104, 160, 'B', 82)
          + route('M360 208V250H190V284') + route('M360 250H530V284')
          + text(190, 304, 'CSS', 'eyebrow', 'center') + text(530, 304, 'Master CSS', 'eyebrow', 'center')
          + sheet(190, 338, undefined, undefined, label('display: flex', 'code') + label('gap: 24px', 'code'), 'center')
          + sheet(530, 338, undefined, undefined, label('flex gap(24)', 'code'), 'center'))
      case 'position':
        return scene('Containing block', 'B moves from the outer frame to the corner of A when A becomes positioned.',
          frames('A · static', 'A · relative', 'B uses the outer frame', 'B uses A')
          + [0, 332].map(d => sheet(84 + d, 204, 210, 116, label('A') + bars(58, 38, 52))).join('')
          + tile(265, 143, 60, 'B', 46) + tile(554, 216, 60, 'B', 46))
      case 'sticky':
        return scene('The scrollport', 'At the same scroll offset B leaves with A on the left and sticks at the top on the right.',
          frames('top: auto', 'top: 0', 'B scrolls out', 'B stays at the top')
          + [0, 332].map(d => tile(66 + d, 209, 256, 'D') + tile(66 + d, 280, 256, 'E')).join('')
          + tile(66, 138, 256, 'C') + tile(398, 138, 256, 'B · sticky')
          + route('M352 300V148', { emphasis: true }) + route('M684 300V148', { emphasis: true }))
      case 'z-index': {
        const stack = (x: number, front: boolean) => {
          const group = sheet(x, 150, 178, 116, label(front ? 'A · 3' : 'A · 1', 'code') + bars(34))
            + tile(x + 22, 201, 134, 'B · 99', 82)
          const peer = tile(x + 38, 213, 204, 'C · 2', 110)
          return front ? peer + group : group + peer
        }
        return scene('Stacking contexts', 'B stays in A. Raising A changes the overlap with its sibling C.',
          frames('A < C', 'A > C', 'C paints over B', 'B paints over C') + stack(70, false) + stack(402, true))
      }
      case 'overflow': {
        const card = (x: number) => sheet(x, 183, 184, 122, label('A') + bars(62, 92, 47))
        // The same elevation on both sides. The ancestor's clip is the only change.
        const comparisonStyle = '<style>.scene .sheet { box-shadow: var(--ui-elevation-overlay) } .scene .clip { position: absolute; inset: 183px auto auto 102px; width: 184px; height: 122px; overflow: hidden; border-radius: var(--ui-radius-xl) } .scene .clip .sheet { position: static }</style>'
        return scene('Clip boundary', 'A tight ancestor cuts off the shadow. Moving the clip inside the shadow keeps it visible.',
          frames('overflow: hidden', 'overflow: visible', 'Outer clip', 'Inner clip')
          + comparisonStyle + '<div class="clip">' + card(102) + '</div>' + card(434))
      }
      case 'auto-fit':
        return scene('Empty tracks', 'Both rows fit three tracks. The empty third track collapses in the second row.',
          text(80, 54, 'auto-fill', 'code') + tile(80, 92, 176, 'A', 94) + tile(272, 92, 176, 'B', 94)
          + route('M464 92H640V186H464Z', { arrow: false, dashed: true }) + title(552, 129, 'empty')
          + text(80, 260, 'auto-fit', 'code') + tile(80, 298, 272, 'A', 94) + tile(368, 298, 272, 'B', 94)
          + route('M256 205L352 276') + route('M448 205L640 276'))
      case 'gap':
        return scene('Flex lines', 'The 24px row gap and 8px column gap stay put. B changes sides with C.',
          title(360, 62, 'gap: 24px 8px') + divider(360, 132, 366)
          + [0, 1].map(i => {
            const x = 90 + i * 334
            return title(x + 104, 132, i ? 'column' : 'row')
              + tile(x, 178, 100, 'A') + tile(x + 108, 178, 100, i ? 'C' : 'B')
              + tile(x, 260, 100, i ? 'B' : 'C') + tile(x + 108, 260, 100, 'D')
              + route(`M${x - 9} 236h-8v24h8`, { arrow: false, emphasis: true })
              + text(x - 23, 240, '24', 'edge', 'end')
              + route(`M${x + 100} 327v8h8v-8`, { arrow: false, emphasis: true })
              + text(x + 104, 339, '8', 'edge', 'center')
          }).join(''))
      default: throw new Error('Unknown lesson ' + id)
    }
  } }
}
