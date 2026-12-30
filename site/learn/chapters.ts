import { readFileSync } from 'node:fs'
import { experimentSource, type Article } from './catalog.ts'
import type { Language } from './language.ts'
import { figureFor } from './figures.ts'
import { referenceLinks } from '../reference/lesson-map.ts'
import { readingFor } from './reading.ts'

type Draft = Record<Language, [string, ...string[]]> & {
  id: string
  keys?: string[]
  css?: string
  html?: string
  classes?: string
  source?: string
}

export type Chapter = Pick<Draft, 'id' | 'keys' | 'css' | 'html' | 'classes' | 'source'> & {
  title: string
  body: string[]
  figure?: ReturnType<typeof figureFor>
  next?: ReturnType<typeof readingFor>
}

/** Astro watches each article. The CLI runs outside Vite and reads the very
 * same files for translations, dates, portable Markdown and local search. */
const pages = import.meta.env?.SSR
  ? import.meta.glob<Draft[]>('./chapters/*/*.json', { eager: true, import: 'default' })
  : undefined
const cache = new Map<string, Draft[]>()

export function chapterFile(article: Article) {
  return 'chapters/' + article.file.split('/')[0] + '/' + article.id + '.json'
}

function readChapters(article: Article) {
  const file = chapterFile(article)
  let content = pages ? pages['./' + file] : cache.get(file)
  if (!pages && !content) {
    content = JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')) as Draft[]
    cache.set(file, content)
  }
  if (!Array.isArray(content) || !content.length) throw new Error('Missing Learn CSS chapters in ' + file)
  return content
}

/** Only the selected edition contributes to an article's revision. All
 * editions share the same comparison keys, code, citations and anchors. */
export function chaptersFor(article: Article, locale: string): Chapter[] {
  const anchors = new Set(['try', 'values', 'master-example', 'check', 'related'])
  return readChapters(article).map(chapter => {
    const { id, keys, css, html, classes, source } = chapter
    const text = chapter[locale as Language]
    if (!id || anchors.has(id) || !Array.isArray(text) || text.length < 2
      || text.some(line => !line.trim()) || (keys && keys.length !== text.length - 1)) {
      throw new Error(`Invalid Learn CSS chapter: ${article.id} [${locale}] #${id}`)
    }
    anchors.add(id)
    const [title, ...body] = text
    return {
      id, title, body, keys, html, css, classes, source,
      figure: figureFor(article.id, id, locale),
      next: readingFor(article.id, id, locale)
    }
  })
}

export function articleSource(article: Article, locale: string) {
  return JSON.stringify([...experimentSource(article, locale), ...referenceLinks(article.id, locale), chaptersFor(article, locale)])
}
