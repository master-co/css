/**
 * The day each page's own text last changed, per language:
 *
 *   node --import tsx scripts/page-dates.ts    move the date of every page whose text changed since its recorded one
 *
 * The sitemap's `lastmod` and an article's `dateModified` read `page-dates.json`. Search engines use such a date only
 * while it is true, so it follows the authored text, never the build. The dates are committed because Pages rebuilds
 * the exact bytes that CI verified, from a clone that may have no history. `audit-i18n.ts` reports a stale date.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defaultLocale } from '../i18n/config.ts'
import { localesOf } from '../i18n/sections.ts'
import { byId } from '../learn/catalog.ts'
import { articleSource, chapterFile } from '../learn/chapters.ts'
import { directivePages, ruleSources } from '../reference/editorial.ts'

/** `<date> <hash>` by language, by pathname without a language. */
export type PageDates = Record<string, Record<string, string>>

const siteDir = fileURLToPath(new URL('../', import.meta.url))
const ledger = new URL('../page-dates.json', import.meta.url)

export const readPageDates = (): PageDates => existsSync(ledger) ? JSON.parse(readFileSync(ledger, 'utf8')) : {}
export const dateOf = (dates: PageDates, identity: string, locale: string) => dates[identity]?.[locale]?.split(' ')[0]

const directiveContract = 'content/guide/directives/contract.mdx'

/** The files that hold one page's text in one language; only the source language owns `metadata.ts`. */
export function pageSources(identity: string, locale: string) {
    const localized = (file: string) => locale === defaultLocale ? file : file.replace(/\.mdx$/, `.${locale}.mdx`)
    const [, section, ...rest] = identity.split('/')
    if (section === 'learn-css' && rest.length === 1) {
        const topic = byId.get(rest[0])
        if (topic) return ['learn/' + topic.file, 'learn/' + chapterFile(topic)]
    }
    if (section === 'reference') {
        const id = rest.join('/') || 'overview'
        const rule = ruleSources.find(rule => rule.id === id)
        const directive = directivePages.some(page => 'directives/' + page.id === id)
        return [`reference/content/${id}/content.mdx`, ...rule ? ['content/' + rule.source] : [], ...directive ? [directiveContract] : []].map(localized)
    }
    const directory = 'content' + identity
    const document = [`${directory}/content.mdx`, `${directory}/(main)/content.mdx`].find(file => existsSync(path.join(siteDir, file)))
    return document ? [localized(document), ...locale === defaultLocale ? [path.dirname(document) + '/metadata.ts'] : []] : []
}

/** Directive pages share one contract; each owns only the sections it publishes. */
function ownText(identity: string, file: string, text: string) {
    const page = path.basename(path.dirname(file)) === 'directives' && directivePages.find(page => identity.endsWith('/' + page.id))
    return page
        ? text.split(/(?=^## )/m).filter(section => page.sections.includes(/^## .+\{#([\w-]+)\\?\}/.exec(section)?.[1] ?? '')).join('')
        : text
}

function hashOf(identity: string, locale: string) {
    const article = identity.startsWith('/learn-css/') && byId.get(identity.slice('/learn-css/'.length))
    const sources = article ? [articleSource(article, locale)] : pageSources(identity, locale).map(file => ownText(identity, file, readFileSync(path.join(siteDir, file), 'utf8')))
    if (sources.some(source => !source.trim())) throw new Error(`No text for ${identity} (${locale})`)
    return createHash('sha256').update(JSON.stringify(sources)).digest('hex').slice(0, 12)
}

/** Every page with authored text. The homepage is composed from interface copy and has no date. */
function identities(): string[] {
    const pages: { pathname: string }[] = JSON.parse(readFileSync(path.join(siteDir, '.pages.json'), 'utf8'))
    return [...new Set(pages.map(page => page.pathname))].filter(identity => identity !== '/' && pageSources(identity, defaultLocale).length).sort()
}

/** The recorded dates, with `today` for every page whose text is not the recorded one, and which those are. */
export function currentPageDates(today: string, recorded = readPageDates()) {
    const stale: string[] = []
    const dates = Object.fromEntries(identities().map(identity => [identity, Object.fromEntries(localesOf(identity).map(locale => {
        const hash = hashOf(identity, locale)
        const entry = recorded[identity]?.[locale]
        if (entry?.split(' ')[1] === hash) return [locale, entry]
        stale.push(`${identity} [${locale}]`)
        return [locale, `${today} ${hash}`]
    }))]))
    for (const identity of Object.keys(recorded)) if (!(identity in dates)) stale.push(identity + ' [removed]')
    return { dates, stale }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const { dates, stale } = currentPageDates(new Date().toISOString().slice(0, 10))
    writeFileSync(ledger, JSON.stringify(dates, null, 2) + '\n')
    console.log(stale.length ? `Dated ${stale.length} changed pages:\n${stale.map(page => '  ' + page).join('\n')}` : 'Every page date is current.')
}
