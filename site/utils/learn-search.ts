import type { SearchNode, SearchPage } from '@master/internal-site/utils/search-pages'
import { articles, byId, describe, local, type Article } from '../learn/catalog'
import { chaptersFor } from '../learn/chapters'
import { propertyTerm } from '../learn/terms'
import { supplement } from '../learn/directory'
import { searchPhrases } from '../learn/queries'
import { chapterClasses, declarationAliases, documentedCalls, propertyAliases, utilityNames } from './learn-identifiers'
import { propertyGroups } from './learn-properties'

const properties = new Set(supplement('property'))
const topics: Record<string, string[]> = {
  position: ['position', 'static', 'relative', 'absolute', 'fixed', 'position: absolute'],
  sticky: ['sticky', 'position: sticky', 'position sticky', 'sticky top(0)'],
  'z-index': ['z-index', 'z index', 'stacking context', 'z-index:'],
  overflow: ['overflow', 'overflow: hidden', 'overflow-hidden'],
  'auto-fit': ['auto-fit', 'auto-fill', 'auto-fit vs auto-fill'],
  gap: ['gap', 'flex gap', 'gap(12)']
}

// The search dialog runs a fuzzy match on every keystroke. Index the actual
// chapter titles and technical vocabulary, without duplicating two complete
// programs or matching a different lesson's title in Related reading.
function chapterNodes(article: Article, locale: string): SearchNode[] {
  const { property, troubleshooting } = describe(article, locale)
  const declaration = property + ': ' + article.after
  const nodes: SearchNode[] = [
    { id: 'master-example', tag: 'code', text: declaration + ' → ' + article.classes }
  ]
  if (article.kind === 'property') {
    nodes.push({ id: 'values', tag: 'code', text: article.values.join(' · ') })
  }
  const indexed = new Set([property, article.classes, declaration, ...article.values])
  for (const { id, title, keys, classes, body } of chaptersFor(article, locale)) {
    nodes.push({ id, tag: 'h2', text: title })
    const literals = body.flatMap(line => line.split('`').filter((_, i) => i % 2 === 1))
    const vocabulary = [...keys ?? [], ...classes?.split(/\s+/) ?? [], ...literals].filter(term => {
      if (indexed.has(term)) return false
      indexed.add(term)
      return true
    })
    if (vocabulary.length) nodes.push({ id, tag: 'code', text: vocabulary.join(' · ') })
  }
  nodes.push({ id: 'check', tag: 'p', text: troubleshooting.replaceAll('`', '') })
  return nodes
}

/** The shared search only returns exact identifiers once one matches. Keep
 * Reference ahead of the lessons for existing aliases, then offer a row link. */
export function addLessonSearch(pages: SearchPage[], locale: string) {
  const prefix = locale === 'en' ? '' : '/' + locale
  const root = prefix + '/learn-css'
  const index = pages.find(page => page.url === root)
  const lessons: SearchPage[] = []
  const samples = new Map(articles.map(article => [article.id, chapterClasses(article)]))
  const calls = documentedCalls([
    ...pages.filter(page => page.url.startsWith(prefix + '/guide/')).flatMap(page => page.nodes.map(node => node.text)),
    ...Array.from(samples.values()).flat()
  ])
  const primary = new Set([
    ...propertyGroups.flatMap(group => group.rows.flatMap(row => utilityNames(row.property))),
    ...Array.from(calls.values()).flat()
  ])
  // A utility spelling such as flex, grid or sticky can be a lesson in
  // its own right. Keep those exact searches on their named articles.
  const belongsHere = (name: string, term: string) =>
    term === name || !(byId.has(term) || properties.has(term) || Object.hasOwn(topics, term))
  const propertyTerms = (name: string, values: string[]) => [
    propertyTerm(name, locale),
    ...declarationAliases(name, values),
    ...propertyAliases(name, locale),
    ...utilityNames(name).filter(text => !text.endsWith('()') && belongsHere(name, text)),
    ...calls.get(name) ?? []
  ]
  for (const page of pages) {
    if (page.url === prefix + '/reference/rules/declarations') {
      const native = ['opacity', '(opacity:.5)']
      page.identifiers = [...(page.identifiers ?? []).filter(item => !native.includes(item.text)),
        ...native.map(text => ({ text, id: 'units' }))]
    }
    if (page.url === prefix + '/reference/tokens/families') {
      const names = new Set(propertyGroups.flatMap(group => group.rows.map(row => row.property)))
      const identifiers = page.identifiers ?? []
      const existing = new Set(identifiers.map(item => item.text))
      const aliases = identifiers.flatMap(item => {
        if (!names.has(item.text)) return []
        const terms = [item.text + ':', propertyTerm(item.text, locale)]
        return terms.flatMap(text => {
          if (!text || existing.has(text)) return []
          existing.add(text)
          return [{ ...item, text }]
        })
      })
      page.identifiers = [...identifiers, ...aliases]
    }
    if (page.url === prefix + '/reference/truncation') {
      const head = page.identifiers?.find(item => item.text === 'clamp-lines()')
      if (head && !page.identifiers?.some(item => item.text === 'clamp-lines')) {
        page.identifiers = [...page.identifiers ?? [], { ...head, text: 'clamp-lines' }]
      }
    }
    if (page.url === prefix + '/reference/rules/conditions' && !page.identifiers?.some(item => item.text === page.title)) {
      page.identifiers = [...page.identifiers ?? [], { text: page.title }]
    }
    if (page.url === prefix + '/reference/rules/selectors' && !page.identifiers?.some(item => item.text === 'specificity')) {
      page.identifiers = [...page.identifiers ?? [], { text: 'specificity', id: 'specificity' }]
    }
    if (page.url === prefix + '/reference/tokens/spacing' && !page.identifiers?.some(item => item.text === 'spacing')) {
      page.identifiers = [...page.identifiers ?? [], { text: 'spacing' }]
    }
    if (!page.url.startsWith(root + '/')) continue
    const slug = page.url.slice(root.length + 1)
    if (byId.has(slug)) continue
    page.category = 'Learn CSS'
    const phrases = [page.title, ...searchPhrases(slug, locale)].flatMap(question => {
      const phrase = question.replace(/[?？]$/, '')
      return [phrase, phrase + '?', phrase + '？']
    })
    const keywords = properties.has(slug) ? propertyTerms(slug, []) : []
    page.identifiers = [...new Set([...(topics[slug] ?? []), ...phrases, ...keywords])].map(text => ({ text }))
    lessons.push(page)
  }
  if (index) {
    index.category = 'Learn CSS'
    index.identifiers = propertyGroups.flatMap(group => group.rows.flatMap(({ property, declaration, className }) =>
      [property, property + ':', className, declaration].map(text => ({ text, id: 'css-' + property, detail: declaration + ' → ' + className }))))
  }
  // Rebuild the article entries on both the full preparation and the
  // standalone Reference pass. Portable anchors match the HTML headings.
  // The shared dialog preserves index order for exact identifiers. Put
  // the property behind a class before examples that happen to use it.
  const ordered = [...articles].sort((a, b) => Number(b.kind === 'property') - Number(a.kind === 'property'))
  const indexed = ordered.map(article => {
    const { title, description, url, category } = describe(article, locale)
    const aliases = [title, article.id]
    for (const term of [article.classes, ...samples.get(article.id) ?? []]) {
      if (!primary.has(term) && belongsHere(article.id, term)) aliases.push(term)
    }
    for (const phrase of searchPhrases(article.id, locale)) {
      aliases.push(phrase, phrase + '?')
    }
    if (article.kind === 'property') aliases.push(article.id + ':', ...propertyTerms(article.id, article.values))
    else aliases.push(...calls.get(article.id) ?? [])
    return {
      title, description, url: local(locale, url), category,
      identifiers: [...new Set(aliases)].map(text => ({ text })),
      nodes: chapterNodes(article, locale)
    }
  })
  const rest = pages.filter(page => page !== index && !page.url.startsWith(root + '/'))
  return [...rest, ...lessons, ...indexed, ...index ? [index] : []]
}
