import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseFragment } from 'parse5'
import { defaultLocale, locales } from '../i18n/config.ts'
import { localesOf } from '../i18n/sections.ts'
import type { SearchCopy } from '../i18n/search-copy.ts'
import { dateOf, type PageDates } from './page-dates'
import { renderSitemap } from './sitemap'
import { structuredData, type PageFacts } from './structured-data'

const graphLocales: Record<string, string> = { en: 'en_US', tw: 'zh_TW', ja: 'ja_JP', ko: 'ko_KR', cn: 'zh_CN', th: 'th_TH' }
const generatedTags = /<!--master-css-seo-->[\s\S]*?<!--\/master-css-seo-->(?=<\/head>)/i
const attribute = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')

interface PublishedPage {
    file: string
    href: string
    prefix: string
    identity: string
    title: string
    markdown: boolean
    graph: string
    facts: Omit<PageFacts, 'trail'>
}

export interface SeoOptions {
    /** Released version of the product, stated on the homepages. */
    version?: string
    dates?: PageDates
    /** Titles and descriptions for search results, where the page's own label needs its context. */
    copy?: SearchCopy
}

/** Published ancestors only. Reference has grouping directories without a landing page. */
function trailOf(page: PublishedPage, published: ReadonlyMap<string, PublishedPage>) {
    const segments = page.identity.split('/').filter(Boolean)
    const ancestors = [page.prefix || '/', ...segments.map((_, i) => page.prefix + '/' + segments.slice(0, i + 1).join('/'))]
    return ancestors.flatMap(route => {
        const ancestor = published.get(route)
        return ancestor ? [{ name: ancestor.title, item: ancestor.href }] : []
    })
}

const textOf = (html: string) => {
    const read = (node: any): string => node.value ?? (node.childNodes ?? []).map(read).join('')
    return read(parseFragment(html)).replace(/\s+/g, ' ').trim()
}

/** The day and the people a post's own header states. */
export function bylineOf(html: string) {
    const header = /<header class="blog-article-masthead\b[\s\S]*?<\/header>/.exec(html)?.[0]
    if (!header) return
    const authors = [...header.matchAll(/<(?:a|span)\b([^>]*class="blog-article-author"[^>]*)>[\s\S]*?<span>([^<]*)<\/span>/g)].map(([, attributes, name]) => {
        const url = /\bhref="([^"]+)"/.exec(attributes)?.[1]
        return { name: textOf(name), ...url && { url } }
    })
    return { authors, published: /<time datetime="(\d{4}-\d{2}-\d{2})/.exec(header)?.[1] }
}

/** The document title and description only: the heading, navigation and social card keep the page's own words. */
function withSearchCopy(html: string, file: string, { title, description }: { title?: string, description?: string }) {
    const replace = (pattern: RegExp, replacement: string) => {
        if (!pattern.test(html)) throw new Error(`${file}: cannot find ${pattern}`)
        html = html.replace(pattern, () => replacement)
    }
    if (title) replace(/<title>[^<]*<\/title>/, `<title>${attribute(title.includes('Master CSS') ? title : title + ' - Master CSS')}</title>`)
    if (description) replace(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${attribute(description)}"`)
    return html
}

/** The pixel size in a PNG's header. */
const pngSize = (bytes: Buffer) => bytes.length > 24 && bytes.toString('latin1', 1, 4) === 'PNG'
    ? { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
    : undefined

export async function finalizeSeo(outDir: string, origin: string, files: string[], { version, dates = {}, copy = {} }: SeoOptions = {}) {
    const inventory = new Set(files)
    const published = new Map<string, PublishedPage>()
    const groups = new Map<string, Map<string, string>>()
    const modified = new Map<string, string>()
    const imageSizes = new Map<string, ReturnType<typeof pngSize>>()
    const sizeOf = async (image: URL) => {
        const file = path.join(outDir, image.pathname)
        if (image.origin !== origin || !inventory.has(file)) return
        if (!imageSizes.has(file)) imageSizes.set(file, pngSize(await readFile(file)))
        return imageSizes.get(file)
    }
    for (const file of files.filter(file => file.endsWith('.html')).sort()) {
        const original = await readFile(file, 'utf8')
        let html = original.replace(generatedTags, '')
        const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html)
        if (!head) throw new Error(`Missing document head: ${file}`)
        const tags: Record<string, string>[] = parseFragment(head[1]).childNodes.flatMap(node =>
            'tagName' in node && (node.tagName === 'link' || node.tagName === 'meta')
                ? [{ tag: node.tagName, ...Object.fromEntries(node.attrs.map(({ name, value }) => [name, value])) }]
                : [])
        if (tags.some(tag => tag.name?.toLowerCase() === 'robots' && /\bnoindex\b/i.test(tag.content))) {
            if (html !== original) await writeFile(file, html, 'utf8')
            continue
        }
        const pathname = '/' + path.relative(outDir, file).split(path.sep).join('/').replace(/(?:^|\/)index\.html$|\.html$/g, '')
        const href = new URL(pathname, origin).href
        const canonicals = tags.filter(tag => tag.tag === 'link' && tag.rel === 'canonical')
        if (canonicals.length !== 1 || canonicals[0].href !== href) {
            throw new Error(`${file}: expected one canonical ${href}, found ${JSON.stringify(canonicals.map(tag => tag.href))}`)
        }
        if (published.has(pathname)) throw new Error(`Duplicate canonical ${href}: ${published.get(pathname)!.file} and ${file}`)
        const segment = pathname.split('/')[1]
        const locale = locales.find(locale => locale === segment) ?? defaultLocale
        const prefix = locale === defaultLocale ? '' : '/' + locale
        const identity = pathname.slice(prefix.length) || '/'
        if (!groups.has(identity)) groups.set(identity, new Map())
        groups.get(identity)!.set(locale, href)
        if (!inventory.has(path.join(outDir, prefix, 'llms.txt'))) throw new Error(`${file}: missing ${prefix}/llms.txt`)

        const post = /^\/blog\/./.test(identity)
        const markdown = post || /^\/(?:guide|learn-css|reference)(?:\/|$)|^\/benchmarks$/.test(identity)
        let title = 'Master CSS'
        if (markdown) {
            const filename = path.join(outDir, pathname + '.md')
            if (!inventory.has(filename)) throw new Error(`${file}: missing Markdown export ${filename}`)
            const firstHeading = /^# ([^\r\n]+)/.exec(await readFile(filename, 'utf8'))?.[1].trim()
            if (!firstHeading) throw new Error(`${filename}: missing Markdown title`)
            title = firstHeading
        } else if (identity === '/blog') {
            title = textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? '')
            if (!title) throw new Error(`${file}: missing blog heading`)
        }
        const byline = post ? bylineOf(html) : undefined
        if (post && !(byline?.published && byline.authors.length)) throw new Error(`${file}: a post states its date and authors`)
        const content = (name: string) => tags.find(tag => tag.name === name || tag.property === name)?.content
        const source = content('og:image')
        const image = source ? new URL(source, origin) : undefined
        const size = image && await sizeOf(image)
        const graph = Object.entries({
            'og:url': href,
            'og:type': /^\/(?:guide|learn-css)\//.test(identity) || post ? 'article' : 'website',
            'og:locale': graphLocales[locale],
            ...byline?.published && { 'article:published_time': byline.published },
            ...size && { 'og:image:width': String(size.width), 'og:image:height': String(size.height) }
        }).filter(([key]) => !tags.some(tag => tag.property === key))
            .map(([key, value]) => `<meta property="${key}" content="${attribute(value)}">`).join('')
        const search = copy[identity]?.[locale]
        if (search) html = withSearchCopy(html, file, search)
        if (html !== original) await writeFile(file, html, 'utf8')
        const date = dateOf(dates, identity, locale)
        if (date) modified.set(href, date)
        published.set(pathname, { file, href, prefix, identity, title, markdown, graph, facts: {
            origin, url: href, title, locale, version, modified: date, image: image?.href, ...byline,
            description: search?.description ?? content('description') ?? '',
            kind: identity === '/' ? 'home' : post ? 'post' : identity === '/blog' ? 'blog' : /^\/(?:guide|learn-css|reference)$/.test(identity) ? 'overview' : 'article'
        } })
    }

    for (const page of published.values()) {
        const posts = page.facts.kind === 'blog' ? [...published.values()].filter(({ prefix, facts }) => prefix === page.prefix && facts.kind === 'post')
            .map(({ facts }) => ({ headline: facts.title, url: facts.url, datePublished: facts.published }))
            .sort((a, b) => b.datePublished!.localeCompare(a.datePublished!)) : undefined
        const data = JSON.stringify(structuredData({ ...page.facts, posts, trail: trailOf(page, published) })).replaceAll('<', '\\u003c')
        const links = [
            // Lets a result show the page's image at full size.
            '<meta name="robots" content="max-image-preview:large">',
            `<link rel="describedby" href="${attribute(origin + page.prefix)}/llms.txt">`,
            page.markdown ? `<link rel="alternate" type="text/markdown" href="${attribute(page.href)}.md">` : '',
            `<script type="application/ld+json">${data}</script>`
        ].join('')
        const extra = `<!--master-css-seo-->${page.graph}${links}<!--/master-css-seo-->`
        const html = await readFile(page.file, 'utf8')
        const updated = html.replace(generatedTags, '').replace(/<\/head>/i, () => extra + '</head>')
        if (updated !== html) await writeFile(page.file, updated, 'utf8')
    }
    await writeFile(path.join(outDir, 'sitemap.xml'), renderSitemap(groups, modified), 'utf8')
    await writeFile(path.join(outDir, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`, 'utf8')
}

/** Pages expands one splat per rule, including nested Guide and Reference paths. */
export function markdownCanonicalHeaders(origin: string) {
    return locales.flatMap(locale => {
        const prefix = locale === defaultLocale ? '' : '/' + locale
        return ['/guide', '/guide/*', '/learn-css', '/learn-css/*', '/reference', '/reference/*', '/benchmarks', ...localesOf('/blog').includes(locale) ? ['/blog/*'] : []].flatMap(route => [
            `${prefix}${route}.md`,
            `  Link: <${origin}${prefix}${route.replace('*', ':splat')}>; rel="canonical"`
        ])
    })
}
