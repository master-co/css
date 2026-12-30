import { generatePresetClasses } from '@master/internal-site/css/preset-css.ts'
import preset from '@master/internal-site/css/preset-manifest.ts'
import { fixedUtilityRows } from '../reference/fixed-utilities.ts'
import type { Article } from '../learn/catalog.ts'
import { chaptersFor } from '../learn/chapters.ts'
import { propertyGroups } from './learn-properties.ts'
import { translateSite } from './translations.ts'

const rows = new Map(propertyGroups.flatMap(group => group.rows.map(row => [row.property, row] as const)))
const classes = new Map<string, string[]>()
for (const row of fixedUtilityRows) {
  const names = classes.get(row.property) ?? []
  names.push(row.className)
  classes.set(row.property, names)
}

// Search can point a longhand at its family's guide. This map never
// supplies a declaration or an example to the compiler.
function guide(property: string) {
  if (rows.has(property)) return property
  if (property.startsWith('scroll-margin-')) return 'scroll-margin'
  if (property.startsWith('scroll-padding-')) return 'scroll-padding'
  if (property.startsWith('border-') && property.endsWith('-radius')) return 'border-radius'
  if (property.startsWith('border-') && property.endsWith('-width')) return 'border-width'
}

const functions = new Map<string, string[]>()
const destinations = new Map<string, string>()
const names = preset.utilities!.filter(rule => rule.kind === 'function' && rule.parameters?.length === 1
  && ['number', 'integer'].includes(rule.parameters[0].syntax ?? '')).map(rule => rule.name + '(2)')
for (const result of generatePresetClasses(names).classes) {
  if (result.matchStatus !== 'matched') throw new Error('Invalid utility example ' + result.className)
  const declarations = result.declarations ?? []
  // For composite grid recipes the track list is the subject of the lesson.
  const property = declarations.length === 1 ? declarations[0].property
    : declarations.find(d => d.property.startsWith('grid-template-'))?.property
  const id = property ? guide(property)
    : declarations.some(d => d.property === '-webkit-line-clamp') ? 'multiline-cutoff' : undefined
  if (!id) continue
  const heads = functions.get(id) ?? []
  const name = result.className.split('(')[0]
  heads.push(name + '()')
  destinations.set(name, id)
  functions.set(id, heads)
}

export function utilityNames(id: string) {
  return [...classes.get(id) ?? [], ...functions.get(id) ?? []]
}

// Code is shared by all editions. Use the exact spellings, including
// selectors and conditions, so readers can paste a class from a sample.
export function chapterClasses(article: Article) {
  return [...new Set(chaptersFor(article, 'en').flatMap(chapter => chapter.classes?.split(/\s+/) ?? []))]
}

export function propertyAliases(id: string, locale: string) {
  const previous = translateSite(locale, id)
  const [name, declaration] = rows.get(id)?.alternate ?? []
  const prefixed = name && declaration ? [name, declaration, declaration + ';'] : []
  return previous !== id ? [previous, ...prefixed] : prefixed
}

/** Only index numeric spellings actually used in the guides. Without an
 * exact entry, a substring in col-gap(8) can outrank the gap lesson. */
export function documentedCalls(excerpts: Iterable<string>) {
  const seen = new Set<string>()
  for (const text of excerpts) {
    for (const [, head, value] of text.matchAll(/(?:^|[^\w-])([a-z][\w-]*)\(([+-]?\d*\.?\d+)\)/g)) {
      if (destinations.has(head)) seen.add(head + '(' + value + ')')
    }
  }
  const byProperty = new Map<string, string[]>()
  if (!seen.size) return byProperty
  for (const { className, matchStatus } of generatePresetClasses([...seen]).classes) {
    if (matchStatus !== 'matched') continue
    const id = destinations.get(className.split('(')[0])!
    const calls = byProperty.get(id) ?? []
    calls.push(className)
    byProperty.set(id, calls)
  }
  return byProperty
}

export function declarationAliases(id: string, values: string[]) {
  const declarations = new Set(values.map(value => id + ': ' + value))
  const row = rows.get(id)
  if (row) {
    declarations.add(row.declaration)
    declarations.add(row.declaration.replace(/,(?=\S)/g, ', '))
  }
  if (declarations.has(id + ': 0px')) declarations.add(id + ': 0')
  return [...declarations].flatMap(text => [text, text + ';'])
}
