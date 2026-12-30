import { collections } from './collections.ts'
import { language, type Language } from './language.ts'
import specs from './specifications.json' with { type: 'json' }

export type Kind = 'property' | 'principle' | 'diagnostic' | 'recipe'
interface Experiment {
  id: string
  kind?: Kind
  property?: string
  selector?: string
  layer?: boolean
  values: string[]
  before: string
  after: string
  classes: string
  css: string
  html: string
  related: string[]
  source?: string
  title?: Record<Language, string>
  height?: number
  responsive?: boolean
}
export type Article = Experiment & Record<Language, string[]> & { file: string, kind: Kind }
type Specification = { url: string, initial?: string, inherits?: boolean }
const standards: Record<string, Specification> = specs
export const articles = collections.flatMap(([file, items]) =>
  (items as Article[]).map(item => ({ ...item, kind: item.kind ?? 'property', file })))
export const byId = new Map(articles.map(article => [article.id, article]))
if (articles.length !== byId.size) throw new Error('Duplicate Learn CSS article')

export function describe(article: Article, locale: string) {
  const lang = locale as Language
  const { id, property = id, kind } = article
  const spec = standards[property]
  const [definition, observation, troubleshooting] = article[lang]
  const title = article.title?.[lang] ?? {
    en: 'CSS ' + id, tw: 'CSS ' + id + ' 屬性', cn: 'CSS ' + id + ' 属性',
    ja: 'CSS の ' + id + ' プロパティ', ko: 'CSS ' + id + ' 속성', th: 'พร็อพเพอร์ตี ' + id + ' ใน CSS'
  }[lang]
  return {
    id, title, definition, description: definition.replaceAll('`', ''), observation, troubleshooting,
    category: language(locale)[kind], property, spec,
    url: '/learn-css/' + id, sourcePath: 'site/learn/' + article.file,
    urlSource: article.source ?? spec.url,
    extension: property === 'user-drag' || property === '-webkit-font-smoothing'
  }
}

export const topicGroups = ['principle', 'diagnostic', 'recipe'] as const
export const local = (locale: string, pathname: string) => (locale === 'en' ? '' : '/' + locale) + pathname

export function seeAlso(id: string, locale: string) {
  const other = byId.get(id)
  return { title: other ? describe(other, locale).title : id, href: '/learn-css/' + id }
}

/** Dates and reviews include the experiment and conditions, while each language
 * depends only on its own copy and the shared source. */
export function articleSource(article: Article, locale: string) {
  const { en, tw, cn, ja, ko, th, title, file, ...experiment } = article
  const lang = locale as Language
  return JSON.stringify([title?.[lang], { en, tw, cn, ja, ko, th }[lang], experiment, standards[article.property ?? article.id]])
}
