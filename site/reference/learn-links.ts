import { translateSite } from '../utils/translations'
import { byId, seeAlso } from '../learn/catalog'
import { chaptersFor } from '../learn/chapters'
import { lessons } from './lesson-map'

/** Link text should describe the exercise. Sometimes a chapter answers a
 * different question from its parent, e.g. a returning panel in an exit demo. */
export function learnLinks(id: string, locale: string) {
  if (!lessons[id]) return []
  const links = lessons[id].map(([exercise, , label]) => {
    const [slug, anchor] = exercise.split('#')
    const href = '/learn-css/' + exercise
    if (label === 'heading') {
      const article = byId.get(slug)!
      const chapter = chaptersFor(article, locale).find(item => item.id === anchor)
      if (!chapter) throw new Error('Missing lesson for ' + id + ' → ' + exercise)
      return { title: chapter.title, href }
    }
    const title = slug === 'auto-fit' ? 'auto-fit / auto-fill' : seeAlso(slug, locale).title
    return { title, href }
  })
  return [{ title: translateSite(locale, 'Learn CSS'), href: '/learn-css' }, ...links]
}
