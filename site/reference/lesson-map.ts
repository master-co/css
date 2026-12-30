import { referenceText } from './copy.ts'

// A reference page points to the exercise that uses the feature. Supply the
// relevant heading on this reference page when it also helps the reader return
// from the lesson to the exact definition, syntax or set of generated rules.
export const lessons: Record<string, [exercise: string, definition?: string, label?: 'heading'][]> = {
  'rules/declarations': [['position'], ['sticky'], ['z-index'], ['cursor']],
  'rules/named-conditions': [
    ['media-queries#preset-at-2xs', 'condition-2xs'],
    ['container-queries#preset-container', 'container-md'],
    ['scroll-behavior#motion-preference', 'condition-motion-safe', 'heading']
  ],
  'rules/selectors': [
    ['specificity#generated-selector', 'specificity', 'heading'],
    ['relational-selectors#let-state-choose-width', 'has'],
    ['focus-within-field#apply-the-group-rule', 'pseudo-classes']
  ],
  'rules/conditions': [['transition-display-none#show-again', 'starting-style', 'heading']],
  'rules/layers': [
    ['cascade-layers#project-entry', 'establishing-the-order', 'heading'],
    ['important-layer-order#two-rows', 'normal-and-important-declarations']
  ],
  'rules/modes': [
    ['variable-invalid-value#compiled-fallback', 'missing-names-and-invalid-values'],
    ['custom-property-fallback#inherited-alias', 'where-the-remaining-variable-resolves']
  ],
  'tokens/families': [['gap'], ['padding']],
  'tokens/spacing': [['gap']],
  'tokens/radius': [['border-radius#circles-and-capsules', 'rounding-and-clipping', 'heading'], ['overflow']],
  'tokens/shadow': [['box-shadow'], ['box-shadow-scroll-cut#separate-layers', 'paint-and-layout'], ['overflow']],
  'tokens/tracking': [['letter-spacing#inherited-tracking', 'computed-spacing']],
  'tokens/leading': [
    ['line-height#master-example', 'inherited-ratio'],
    ['line-height-inheritance#inherit-or-recompute', 'inherited-ratio']
  ],
  'tokens/color': [['color#theme-foreground', 'usage', 'heading']],
  'tokens/container': [['max-width#property-or-query', 'size-limits', 'heading']],
  'tokens/motion': [['reduced-motion#static-first', 'usage']],
  'tokens/font': [
    ['font-family#preset-families', 'font-family'],
    ['font-weight#project-weights', 'font-weight'],
    ['font-size#preset-scale', 'font-size', 'heading']
  ],
  'tokens/text': [['font-size#preset-scale', 'primary-and-companions', 'heading']],
  'grid-tracks': [['grid#choose-a-preset', 'tracks-and-flow'], ['grid-column#edge-or-count', 'examples'], ['auto-fit']],
  'direct-values': [
    ['padding#expand-sides', 'number-meaning'],
    ['flex-grow#factor-choices', 'number-meaning'],
    ['flex-shrink#pick-a-factor', 'number-meaning']
  ],
  'sr-only': [['visually-hidden#pieces', 'visual-and-accessible'], ['skip-link#reveal-shortcut', 'visual-and-accessible']],
  truncation: [
    ['text-overflow#one-line-label', 'visible-lines', 'heading'],
    ['multiline-cutoff#two-line-preview', 'examples', 'heading'],
    ['ellipsis-missing#automatic-minimum', 'visible-lines']
  ]
}

// Other lessons need the same definition without crowding the reference page.
const definitions: Record<string, string[]> = {
  'grid-template-columns': ['grid-tracks#overview'],
  'grid-template-rows': ['grid-tracks#tracks-and-flow'],
  'grid-auto-flow': ['grid-tracks#tracks-and-flow'],
  'grid-row': ['grid-tracks#overview'],
  opacity: ['rules/declarations#units']
}
for (const [id, links] of Object.entries(lessons)) {
  for (const [exercise, heading] of links) {
    if (!heading) continue
    const [slug] = exercise.split('#')
    const entries = definitions[slug] ??= []
    entries.push(id + '#' + heading)
  }
}

export function referenceLinks(slug: string, locale: string) {
  return (definitions[slug] ?? []).map(path => ({
    title: referenceText('overview', 'title', locale) + ' · ' + referenceText(path.split('#')[0], 'title', locale),
    href: '/reference/' + path
  }))
}
