import { describe, local, seeAlso, type Article } from './catalog'
import { programs } from './experiment'
import { referenceLinks } from '../reference/lesson-map'
import { translateSite } from '../utils/translations'
import { language } from './language'
import { chaptersFor, type Chapter } from './chapters'
import { generatePresetCSS } from '@master/internal-site/css/generate-preset-css.ts'

const code = (value: string) => '`' + value + '`'
const section = (id: string, title: string) => '<a id="' + id + '"></a>\n\n## ' + title
const fenced = (lang: string, value: string) => ['```' + lang, value, '```'].join('\n')

function chapterMarkdown({ id, title, body, keys, html, css, classes, source, figure, next }: Chapter, locale: string) {
  const t = language(locale)
  return [
    section(id, title),
    keys ? keys.map((key, index) => '- ' + code(key) + ' — ' + body[index]).join('\n') : body.join('\n\n'),
    html && fenced('html', html),
    css && fenced('css', css),
    // The classes can be alternatives or belong to different elements.
    // Keep the actual HTML above as the source for class placement.
    classes && '**Master CSS** · ' + classes.split(/\s+/).map(code).join(' · '),
    classes && '**' + t.generated + '**',
    classes && fenced('css', generatePresetCSS(classes.split(/\s+/))),
    figure && '**' + figure.title + '**', figure?.alt, figure?.caption,
    source && '[' + t.source + ' · ' + new URL(source).hostname + '](' + source + ')',
    next && '[' + next.title + '](' + local(locale, next.href) + ')'
  ].filter(Boolean).join('\n\n')
}

export function articleMarkdown(article: Article, locale: string, lessonTitles: Map<string, string>) {
  const { observation, troubleshooting, extension, spec, urlSource } = describe(article, locale)
  const t = language(locale)
  const example = programs(article)
  const [first, ...more] = chaptersFor(article, locale)
  return [
    section('try', t.try), observation, code(article.before) + ' → ' + code(article.after),
    ...article.kind !== 'property' ? [] : [
      section('values', t.values), article.values.map(code).join(' · '),
      spec.initial !== undefined && t.initial + ' · ' + code(spec.initial),
      spec.inherits !== undefined && t.inherits + ' · ' + (spec.inherits ? t.yes : t.no),
      extension && t.special
    ],
    chapterMarkdown(first, locale),
    section('master-example', t.code), t.use, code(example.declaration) + ' → ' + code(article.classes),
    t.base, '**CSS**', fenced('html', example.native), '**Master CSS**', fenced('html', example.master),
    '**' + t.generated + '**', fenced('css', example.compiled),
    ...more.map(chapter => chapterMarkdown(chapter, locale)),
    section('check', t.check), troubleshooting, section('related', t.related),
    [
      ...article.related.map(id => seeAlso(id, locale)),
      ...referenceLinks(article.id, locale),
      { title: translateSite(locale, 'Learn CSS'), href: '/learn-css' },
      { title: t.install, href: '/guide/installation' }
    ].map(({ title, href }) => {
      const url = local(locale, href)
      return '- [' + (lessonTitles.get(url) ?? title) + '](' + url + ')'
    })
      .concat('- [' + t.source + '](' + urlSource + ')').join('\n')
  ].filter(Boolean).join('\n\n')
}
