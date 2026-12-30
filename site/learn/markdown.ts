import { describe, local, seeAlso, type Article } from './catalog'
import { programs } from './experiment'
import { translateSite } from '../utils/translations'
import { language } from './language'

const code = (value: string) => '`' + value + '`'
const section = (id: string, title: string) => '<a id="' + id + '"></a>\n\n## ' + title
const fenced = (lang: string, value: string) => ['```' + lang, value, '```'].join('\n')

export function articleMarkdown(article: Article, locale: string) {
  const { observation, troubleshooting, extension, spec, urlSource } = describe(article, locale)
  const t = language(locale)
  const example = programs(article)
  return [
    ...article.kind !== 'property' ? [] : [
      section('values', t.values), article.values.map(code).join(' · '),
      spec.initial !== undefined && t.initial + ' · ' + code(spec.initial),
      spec.inherits !== undefined && t.inherits + ' · ' + (spec.inherits ? t.yes : t.no),
      extension && t.special
    ],
    section('try', t.try), observation, code(article.before) + ' → ' + code(article.after),
    section('master-example', t.code), code(example.declaration) + ' → ' + code(article.classes),
    '**CSS**', fenced('html', example.native), '**Master CSS**', fenced('html', example.master),
    '**' + t.generated + '**', fenced('css', example.compiled),
    section('check', t.check), troubleshooting, section('related', t.related),
    [
      ...article.related.map(id => seeAlso(id, locale)),
      { title: translateSite(locale, 'Learn CSS'), href: '/learn-css' },
      { title: t.install, href: '/guide/installation' }
    ].map(({ title, href }) => '- [' + title + '](' + local(locale, href) + ')')
      .concat('- [' + t.source + '](' + urlSource + ')').join('\n')
  ].filter(Boolean).join('\n\n')
}
