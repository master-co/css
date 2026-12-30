import type { FigureCopy } from '../../../utils/figure-copy'

/** The drawing and its source belong to the rendering modes: `assets/images/rendering-modes`. */
export const illustrations = {
  'vite-coverage': {
    title: 'One app, three sets of classes',
    alt: 'Static mode sees both source variants, prerender mode sees neither in the empty HTML mount point, and runtime mode sees the connected blue button.',
    caption: 'These are alternative generation inputs for the same client-rendered app. Changing a class can reuse existing static CSS; an empty HTML mount point provides no initial button rules.',
    description: [
      { title: 'Source → static CSS', text: 'The button source contains both bg-blue and bg-neutral. Static mode generates both rules before either state is selected.' },
      { title: 'Build HTML → pre-rendered CSS', text: 'The emitted HTML contains only an empty app mount point. It has neither button class, so prerender mode generates neither button rule.' },
      { title: 'Connected DOM → runtime CSS', text: 'The first browser render connects a button with bg-blue. Runtime mode generates that rule; switching to bg-neutral later generates its rule too.' }
    ]
  }
} satisfies Record<string, FigureCopy>
