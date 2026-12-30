import effects from './terms/effects.json' with { type: 'json' }
import layout from './terms/layout.json' with { type: 'json' }
import type from './terms/type.json' with { type: 'json' }
import type { Language } from './language.ts'

type Edition = Exclude<Language, 'en'>
const terms: Record<string, Record<Edition, string>> = { ...effects, ...layout, ...type }

export function propertyTerm(id: string, locale: string) {
  return locale === 'en' ? id : terms[id]?.[locale as Edition]
}

export function terminologySource(locale: string) {
  return JSON.stringify(Object.entries(terms).map(([id]) => [id, propertyTerm(id, locale)]))
}
