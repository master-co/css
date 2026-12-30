import { articles, byId, type Kind } from './catalog'
import { language } from './language'

// Six standalone tutorials live in MDX. Four also have a row in the lookup
// table. Count a task once, even when readers can reach it in several ways.
const tutorials: Record<Kind, string[]> = {
  property: ['position', 'gap', 'overflow', 'z-index'],
  principle: ['auto-fit'],
  diagnostic: ['sticky'],
  recipe: []
}

export function sections(locale: string) {
  const t = language(locale)
  return (Object.keys(tutorials) as Kind[]).map(kind => ({
    anchor: kind === 'property' ? 'properties' : kind,
    title: t[kind],
    count: articles.filter(article => article.kind === kind).length + tutorials[kind].length
  }))
}

export function supplement(kind: Kind) {
  return tutorials[kind]
}

/** The six long-form MDX lessons and the chapter-based lessons share
 * one directory. The header returns to the matching row or section. */
export function directoryEntry(id: string, locale: string) {
  const kind = byId.get(id)?.kind
    ?? (Object.keys(tutorials) as Kind[]).find(key => tutorials[key].includes(id))
  if (!kind) return
  return {
    category: language(locale)[kind],
    href: '/learn-css#' + (kind === 'property' ? 'css-' + id : kind)
  }
}
