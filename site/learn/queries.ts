import type { Language } from './language'
import { otherTerms } from './queries/alternatives'
import { concepts } from './queries/concepts'
import { diagnostics } from './queries/diagnostics'
import { recipes } from './queries/recipes'
import { tutorials } from './queries/tutorials'

// Readers often know the symptom before they know the name of the property.
// These phrases are shared by the directory and the search dialog only.
export const queries = { ...tutorials, ...diagnostics, ...concepts, ...recipes }

const terminology: Record<string, string[]> = {
  sticky: ['sticky header not sticking', 'position sticky not working', 'position: sticky', 'position: sticky;'],
  grid: ['display: grid', 'display: grid;'],
  flex: ['display: flex', 'display: flex;'],
  'container-queries': ['@container', 'CSS container queries'],
  'media-queries': ['@media', 'CSS media queries'],
  'feature-queries': ['@supports'],
  'cascade-layers': ['@layer'],
  'animation-name': ['@keyframes'],
  specificity: [':where()', ':is()', ':not()', ':where', ':is', ':not'],
  'relational-selectors': [':has()', ':has'],
  'structural-selectors': [':nth-child()', ':nth-child'],
  'pseudo-elements': ['::before', '::after'],
  'min-max-clamp': ['clamp()', 'min()', 'max()'],
  'custom-property-fallback': ['var()', 'CSS variables'],
  'calc-mixed-units': ['calc()'],
  'auto-fit': ['minmax()', 'repeat()', 'auto-fit', 'auto-fill'],
  'z-index': ['what is a stacking context'],
  'grid-track-overflow': ['grid item overflow', '1fr overflow'],
  'grid-template-columns': ['grid minmax'],
  'flex-overflow': ['flex item not shrinking', 'flexbox overflow'],
  'mobile-toolbar-height': ['vh vs dvh', '100vh vs 100dvh'],
  'overflow-wrap': ['word-break vs overflow-wrap', 'word break vs overflow wrap'],
  'text-overflow': ['text truncation ellipsis'],
  'multiline-cutoff': [
    'multiline ellipsis', 'multi-line ellipsis', 'clamp-lines', 'clamp-lines(2)', 'line-clamp', '-webkit-line-clamp',
    'line-clamp: 2', 'line-clamp: 2;', '-webkit-line-clamp: 2', '-webkit-line-clamp: 2;'
  ],
  'transition-display-none': ['transition display none', 'transition-behavior', 'allow-discrete', '@starting-style'],
  'reduced-motion': ['prefers-reduced-motion'],
  'column-gap': ['columns gap'],
  'lost-focus-ring': ['focus outline'],
  'object-fit': ['object-fit cover'],
  'white-space': ['white-space nowrap']
}

export function searchPhrases(id: string, locale: string) {
  const row = queries[id]
  return [...new Set([
    ...terminology[id] ?? [], ...otherTerms(id, locale as Language),
    ...row ? [row[locale as Language], row.en] : []
  ])]
}
