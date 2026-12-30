import { articles, describe } from '../learn/catalog'
import { generatePresetCSS } from '@master/internal-site/css/generate-preset-css.ts'
import { classesOf, examples, type Lesson } from '../content/learn-css/examples'
import { propertyGroups } from './learn-properties'

function fenced(language: string, source: string) {
  return ['```' + language, source, '```'].join('\n')
}

/** Materialize the components before stripping MDX. No client code is needed
 * to recover an example, the generated stylesheet or a comparison. */
export function expandLesson(source: string, locale: string) {
  return source.replace(/<Example lesson="([\w-]+)"( native)? \/>/g, (_, id: Lesson, native) =>
    native ? fenced('html', examples[id].native) + '\n\nMaster CSS\n\n' + fenced('html', examples[id].markup)
      : fenced('css', generatePresetCSS(classesOf(id))))
    .replace(/<Directory kind="(\w+)" \/>/g, (_, kind: string) => articles
      .filter(article => article.kind === kind).map(article => {
        const { title, url } = describe(article, locale)
        return '- [' + title + '](' + url + ')'
      }).join('\n'))
    .replace(/<PropertyTable group="([\w-]+)" \/>/g, (_, group: string) => {
      const data = propertyGroups.find(item => item.group === group)
      if (!data) throw new Error('Unknown property group ' + group)
      return ['| CSS | Master CSS |', '| --- | --- |', ...data.rows.map(row =>
        '| [`' + row.declaration + '`](/learn-css/' + row.property + ') | `' + row.className + '` |')].join('\n')
    })
    .replace(/<(?:Diagram|Lab) [^>]+\/>/g, tag =>
      [...tag.matchAll(/(?:title|alt|caption)="([^"]+)"/g)].map(match => match[1]).join('\n\n'))
}
