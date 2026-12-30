import batch0 from './effects/animation.json' with { type: 'json' }
import batch1 from './effects/border.json' with { type: 'json' }
import batch2 from './effects/edges.json' with { type: 'json' }
import batch3 from './effects/frame.json' with { type: 'json' }
import batch4 from './effects/recipe-access.json' with { type: 'json' }
import batch5 from './effects/recipe-badges.json' with { type: 'json' }
import batch6 from './effects/recipe-layout.json' with { type: 'json' }
import batch7 from './effects/recipe-type.json' with { type: 'json' }
import batch8 from './effects/shape.json' with { type: 'json' }
import batch9 from './effects/transform.json' with { type: 'json' }
import batch10 from './effects/transitions.json' with { type: 'json' }
import batch11 from './layout/alignment.json' with { type: 'json' }
import batch12 from './layout/columns.json' with { type: 'json' }
import batch13 from './layout/containment.json' with { type: 'json' }
import batch14 from './layout/diagnose-flex-grid.json' with { type: 'json' }
import batch15 from './layout/diagnose-flow.json' with { type: 'json' }
import batch16 from './layout/flex.json' with { type: 'json' }
import batch17 from './layout/grid.json' with { type: 'json' }
import batch18 from './layout/margin.json' with { type: 'json' }
import batch19 from './layout/padding.json' with { type: 'json' }
import batch20 from './layout/positioning.json' with { type: 'json' }
import batch21 from './layout/sizing.json' with { type: 'json' }
import batch22 from './practice/cascade.json' with { type: 'json' }
import batch23 from './practice/containers.json' with { type: 'json' }
import batch24 from './practice/defaults.json' with { type: 'json' }
import batch25 from './practice/direction.json' with { type: 'json' }
import batch26 from './practice/fix-context.json' with { type: 'json' }
import batch27 from './practice/fix-interactions.json' with { type: 'json' }
import batch28 from './practice/fix-motion.json' with { type: 'json' }
import batch29 from './practice/fix-rules.json' with { type: 'json' }
import batch30 from './practice/fix-viewport.json' with { type: 'json' }
import batch31 from './practice/flex-space.json' with { type: 'json' }
import batch32 from './practice/flow.json' with { type: 'json' }
import batch33 from './practice/grid.json' with { type: 'json' }
import batch34 from './practice/inline.json' with { type: 'json' }
import batch35 from './practice/motion.json' with { type: 'json' }
import batch36 from './practice/painting.json' with { type: 'json' }
import batch37 from './practice/selectors.json' with { type: 'json' }
import batch38 from './practice/sizing.json' with { type: 'json' }
import batch39 from './practice/units.json' with { type: 'json' }
import batch40 from './type/backgrounds.json' with { type: 'json' }
import batch41 from './type/color-and-svg.json' with { type: 'json' }
import batch42 from './type/control-diagnostics.json' with { type: 'json' }
import batch43 from './type/controls.json' with { type: 'json' }
import batch44 from './type/decoration.json' with { type: 'json' }
import batch45 from './type/font-selection.json' with { type: 'json' }
import batch46 from './type/glyphs.json' with { type: 'json' }
import batch47 from './type/line-layout.json' with { type: 'json' }
import batch48 from './type/lists.json' with { type: 'json' }
import batch49 from './type/media-diagnostics.json' with { type: 'json' }
import batch50 from './type/scrolling.json' with { type: 'json' }
import batch51 from './type/text-diagnostics.json' with { type: 'json' }
import batch52 from './type/wrapping.json' with { type: 'json' }

// A static list works in Astro's SSR bundle and in the Node export scripts.
// The collection path also identifies the subject area of each chapter file.
export const collections: [string, unknown[]][] = [
  ['effects/animation.json', batch0],
  ['effects/border.json', batch1],
  ['effects/edges.json', batch2],
  ['effects/frame.json', batch3],
  ['effects/recipe-access.json', batch4],
  ['effects/recipe-badges.json', batch5],
  ['effects/recipe-layout.json', batch6],
  ['effects/recipe-type.json', batch7],
  ['effects/shape.json', batch8],
  ['effects/transform.json', batch9],
  ['effects/transitions.json', batch10],
  ['layout/alignment.json', batch11],
  ['layout/columns.json', batch12],
  ['layout/containment.json', batch13],
  ['layout/diagnose-flex-grid.json', batch14],
  ['layout/diagnose-flow.json', batch15],
  ['layout/flex.json', batch16],
  ['layout/grid.json', batch17],
  ['layout/margin.json', batch18],
  ['layout/padding.json', batch19],
  ['layout/positioning.json', batch20],
  ['layout/sizing.json', batch21],
  ['practice/cascade.json', batch22],
  ['practice/containers.json', batch23],
  ['practice/defaults.json', batch24],
  ['practice/direction.json', batch25],
  ['practice/fix-context.json', batch26],
  ['practice/fix-interactions.json', batch27],
  ['practice/fix-motion.json', batch28],
  ['practice/fix-rules.json', batch29],
  ['practice/fix-viewport.json', batch30],
  ['practice/flex-space.json', batch31],
  ['practice/flow.json', batch32],
  ['practice/grid.json', batch33],
  ['practice/inline.json', batch34],
  ['practice/motion.json', batch35],
  ['practice/painting.json', batch36],
  ['practice/selectors.json', batch37],
  ['practice/sizing.json', batch38],
  ['practice/units.json', batch39],
  ['type/backgrounds.json', batch40],
  ['type/color-and-svg.json', batch41],
  ['type/control-diagnostics.json', batch42],
  ['type/controls.json', batch43],
  ['type/decoration.json', batch44],
  ['type/font-selection.json', batch45],
  ['type/glyphs.json', batch46],
  ['type/line-layout.json', batch47],
  ['type/lists.json', batch48],
  ['type/media-diagnostics.json', batch49],
  ['type/scrolling.json', batch50],
  ['type/text-diagnostics.json', batch51],
  ['type/wrapping.json', batch52],
]
