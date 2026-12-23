import { readFileSync } from 'node:fs'
import { locales } from './config.ts'

/**
 * Titles and descriptions for search results, by pathname without a language, then by language.
 *
 * A heading such as "Tracking" is clear under Reference / Tokens and says nothing in a list of results. These entries
 * name the CSS subject there; the page's heading, navigation, links and social card keep its short name. Give a page
 * an entry when its own title or description needs that context, and describe only what the page contains.
 */
export type SearchCopy = Record<string, Record<string, { title?: string, description?: string }>>

/** `search/<locale>.json`, keyed by pathname. */
export const searchCopyByLocale = Object.fromEntries(locales.map(locale =>
  [locale, JSON.parse(readFileSync(new URL(`./search/${locale}.json`, import.meta.url), 'utf8'))])) as SearchCopy

export const searchCopy: SearchCopy = Object.fromEntries(Object.keys(searchCopyByLocale.en).map(identity =>
  [identity, Object.fromEntries(locales.map(locale => [locale, searchCopyByLocale[locale][identity]]))]))
