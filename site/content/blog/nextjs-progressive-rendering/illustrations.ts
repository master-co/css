import type { FigureCopy } from '../../../utils/figure-copy'

/** The drawing and its source belong to the rendering modes: `assets/images/rendering-modes`. */
export const illustrations = {
  nextjs: {
    title: 'Next.js progressive boundary',
    alt: 'The Next.js adapter processes build-time HTML; request-time dynamic SSR relies on browser rule generation.',
    caption: 'Verify a pre-rendered page and a dynamic route separately. Build-time CSS coverage does not establish request-time SSR coverage.',
    description: [
      { title: 'Build-time HTML', text: 'Next.js emits static or pre-rendered HTML. The Master CSS build adapter inserts the generated CSS and supplies page hydration data.' },
      { title: 'Request-time HTML', text: 'A dynamic SSR response is produced after the build adapter has finished. This integration does not pre-render its generated CSS; progressive mode relies on the browser runtime for those rules.' }
    ]
  }
} satisfies Record<string, FigureCopy>
