import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { locales } from '../i18n/config'
import { searchCopyByLocale } from '../i18n/search-copy'
import { currentPageDates } from './page-dates'
import { finalizeSeo } from './static-seo'
import { resultWidth, widthOf } from './result-width'
import { renderSitemap } from './sitemap'

const graphOf = (html: string) => JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1])['@graph'] as Record<string, any>[]

test('sitemap bytes do not depend on the order in which pages and locales were discovered', () => {
    const groups = new Map([
        ['/z', new Map([['ja', 'https://css.master.co/ja/z'], ['en', 'https://css.master.co/z']])],
        ['/a', new Map([['tw', 'https://css.master.co/tw/a?x=1&y=2']])]
    ])
    const reversed = new Map([...groups].reverse().map(([key, variants]) => [key, new Map([...variants].reverse())]))
    const xml = renderSitemap(groups)

    assert.equal(renderSitemap(reversed), xml)
    assert.deepEqual([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]), [
        'https://css.master.co/tw/a?x=1&amp;y=2', 'https://css.master.co/z', 'https://css.master.co/ja/z'
    ])
    assert.equal(xml.match(/hreflang="x-default" href="https:\/\/css\.master\.co\/z"/g)?.length, 2)
    assert.ok(!xml.includes('hreflang="zh-TW"'))
    assert.ok(!xml.includes('<lastmod>'))
    const dated = renderSitemap(groups, new Map([['https://css.master.co/z', '2026-12-01']]))
    assert.deepEqual([...dated.matchAll(/<loc>([^<]*)<\/loc>\s*<lastmod>([^<]*)<\/lastmod>/g)].map(match => match.slice(1)), [['https://css.master.co/z', '2026-12-01']])
})

test('static SEO only links published ancestors and keeps repeated finalization stable', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'master-sitemap-'))
    const origin = 'https://example.test'
    const files: string[] = []
    const write = async (name: string, body: string) => {
        const file = path.join(dir, name)
        await mkdir(path.dirname(file), { recursive: true })
        await writeFile(file, body)
        files.push(file)
        return file
    }
    const head = (links: string) => `<html><head>${links}</head><body></body></html>`
    const canonical = (route: string) => `<link href='${origin}${route}' rel='canonical'>`
    try {
        await write('tw.html', head(canonical('/tw')))
        await write('tw/llms.txt', '# Master CSS')
        await write('tw/reference.html', head(canonical('/tw/reference')))
        await write('tw/reference.md', '# 參考文件\n')
        const leaf = await write('tw/reference/tools/mcp.html', head(canonical('/tw/reference/tools/mcp')))
        await write('tw/reference/tools/mcp.md', '# MCP <tools>\n')
        await write('tw/404.html', head('<meta content="noindex" name="robots">'))
        await finalizeSeo(dir, origin, files)
        const built = await readFile(leaf, 'utf8')
        assert.ok(built.includes('type="text/markdown" href="https://example.test/tw/reference/tools/mcp.md"'))
        assert.ok(built.includes('rel="describedby" href="https://example.test/tw/llms.txt"'))
        const [page, breadcrumbs, ...others] = graphOf(built)
        assert.deepEqual([page['@type'], page.headline, page.inLanguage, others], ['TechArticle', 'MCP <tools>', 'zh-TW', []])
        assert.deepEqual(breadcrumbs.itemListElement.map((item: { item: string; name: string }) => [item.item, item.name]), [
            [origin + '/tw', 'Master CSS'], [origin + '/tw/reference', '參考文件'], [origin + '/tw/reference/tools/mcp', 'MCP <tools>']
        ])
        assert.ok(!built.includes('MCP <tools>'))
        await finalizeSeo(dir, origin, files)
        assert.equal(await readFile(leaf, 'utf8'), built)
        await writeFile(leaf, built.replace('<head>', '<head><meta name="robots" content="noindex">'))
        await finalizeSeo(dir, origin, files)
        assert.ok(!(await readFile(leaf, 'utf8')).includes('rel="describedby"'))
        assert.ok(!(await readFile(path.join(dir, 'sitemap.xml'), 'utf8')).includes('/tools/mcp'))
        assert.ok(!(await readFile(path.join(dir, 'tw.html'), 'utf8')).includes('text/markdown'))
        assert.ok(!(await readFile(path.join(dir, 'sitemap.xml'), 'utf8')).includes('404'))
        const duplicate = await write('tw/index.html', head(canonical('/tw')))
        await assert.rejects(finalizeSeo(dir, origin, files), /Duplicate canonical.*\/tw/)
        files.splice(files.indexOf(duplicate), 1)
        for (const invalid of ['', canonical('/tw') + canonical('/tw'), canonical('/en'), '<link rel="canonical" href="https://other.test/tw">']) {
            await writeFile(path.join(dir, 'tw.html'), head(invalid))
            await assert.rejects(finalizeSeo(dir, origin, files), /tw.html: expected one canonical/)
        }
    } finally {
        await rm(dir, { recursive: true, force: true })
    }
})

test('search copy, dates and structured data reach the page without changing its own words', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'master-seo-'))
    const origin = 'https://example.test'
    const page = (route: string) => `<html><head><title>Tracking - Master CSS</title><meta name="description" content="Short."><meta property="og:title" content="Tracking"><meta property="og:image" content="${origin}/card.png"><link rel="canonical" href="${origin}${route}"></head><body><h1>Tracking</h1></body></html>`
    const png = Buffer.alloc(32)
    png.write('\x89PNG', 0, 'latin1')
    png.writeUInt32BE(1200, 16)
    png.writeUInt32BE(630, 20)
    const contents: Record<string, string | Buffer> = {
        'index.html': page('/'), 'tw.html': page('/tw'), 'reference/tracking.html': page('/reference/tracking'),
        'reference/tracking.md': '# Tracking\n', 'llms.txt': '# Master CSS', 'tw/llms.txt': '# Master CSS', 'card.png': png
    }
    const files = Object.keys(contents).map(name => path.join(dir, name))
    const read = (name: string) => readFile(path.join(dir, name), 'utf8')
    try {
        for (const file of files) {
            await mkdir(path.dirname(file), { recursive: true })
            await writeFile(file, contents[path.relative(dir, file)])
        }
        const options = {
            version: '9.9.9',
            dates: { '/reference/tracking': { en: '2026-12-01 abc' } },
            copy: { '/reference/tracking': { en: { title: 'CSS "tracking" scale', description: 'Every letter-spacing value.' } } }
        }
        await finalizeSeo(dir, origin, files, options)
        const built = await read('reference/tracking.html')
        assert.ok(built.includes('<title>CSS &quot;tracking&quot; scale - Master CSS</title><meta name="description" content="Every letter-spacing value.">'))
        assert.ok(built.includes('<meta property="og:title" content="Tracking">') && built.includes('<h1>Tracking</h1>'))
        assert.ok(built.includes('<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'))
        assert.ok(built.includes('<meta name="robots" content="max-image-preview:large">'))
        const [article] = graphOf(built)
        assert.deepEqual([article.headline, article.description, article.dateModified, article.about['@id']],
            ['Tracking', 'Every letter-spacing value.', '2026-12-01', origin + '/#software'])
        assert.match(await read('sitemap.xml'), /\/reference\/tracking<\/loc>\s*<lastmod>2026-12-01<\/lastmod>/)
        const types = async (name: string) => graphOf(await read(name)).map(node => node['@type'])
        assert.deepEqual(await types('index.html'), ['WebPage', 'WebSite', 'SoftwareSourceCode', 'Organization'])
        assert.deepEqual(await types('tw.html'), ['WebPage', 'SoftwareSourceCode', 'Organization'])
        assert.equal(graphOf(await read('index.html'))[2].version, '9.9.9')
        await finalizeSeo(dir, origin, files, options)
        assert.equal(await read('reference/tracking.html'), built)
    } finally {
        await rm(dir, { recursive: true, force: true })
    }
})

test('a post states its own date and authors, and the blog lists its posts newest first', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'master-seo-'))
    const origin = 'https://example.test'
    const page = (route: string, title: string, body: string) => `<html><head><title>${title} - Master CSS</title><meta name="description" content="Short."><meta property="og:title" content="${title}"><meta property="og:image" content="${origin}/card.png"><link rel="canonical" href="${origin}${route}"></head><body>${body}</body></html>`
    const post = (route: string, title: string, date: string) => page(route, title, `<header class="blog-article-masthead"><time datetime="${date}">Day</time><h1>${title}</h1><a class="blog-article-author" href="https://github.com/ada"><span>Ada</span></a><span class="blog-article-author"><span>Lin</span></span></header>`)
    const png = Buffer.alloc(32)
    png.write('\x89PNG', 0, 'latin1')
    png.writeUInt32BE(1200, 16)
    png.writeUInt32BE(630, 20)
    const contents: Record<string, string | Buffer> = {
        'index.html': page('/', 'Home', '<h1>Home</h1>'), 'blog.html': page('/blog', 'Blog: notes', '<h1>Blog</h1>'),
        'blog/first.html': post('/blog/first', 'First', '2026-01-02'), 'blog/second.html': post('/blog/second', 'Second', '2026-03-04T08:00:00.000Z'),
        'blog/first.md': '# First\n', 'blog/second.md': '# Second\n', 'llms.txt': '# Master CSS', 'card.png': png
    }
    const read = (name: string) => readFile(path.join(dir, name), 'utf8')
    try {
        const files = Object.keys(contents).map(name => path.join(dir, name))
        for (const file of files) {
            await mkdir(path.dirname(file), { recursive: true })
            await writeFile(file, contents[path.relative(dir, file)])
        }
        await finalizeSeo(dir, origin, files, { dates: { '/blog/second': { en: '2026-02-01 abc' } } })
        const second = await read('blog/second.html')
        const [posting] = graphOf(second)
        assert.deepEqual([posting['@type'], posting.datePublished, posting.dateModified], ['BlogPosting', '2026-03-04', '2026-03-04'])
        assert.deepEqual(posting.author, [{ '@type': 'Person', name: 'Ada', url: 'https://github.com/ada' }, { '@type': 'Person', name: 'Lin' }])
        assert.ok(second.includes('<meta property="og:type" content="article">') && second.includes('<meta property="article:published_time" content="2026-03-04">'))
        assert.match(second, /<link rel="alternate" type="text\/markdown"[^>]*href="[^"]*\/blog\/second\.md"/)
        const [blog] = graphOf(await read('blog.html'))
        assert.equal(blog['@type'], 'Blog')
        assert.deepEqual(blog.blogPost.map((item: { headline: string }) => item.headline), ['Second', 'First'])
        await writeFile(path.join(dir, 'blog/first.html'), page('/blog/first', 'First', '<h1>First</h1>'))
        await assert.rejects(finalizeSeo(dir, origin, files), /a post states its date and authors/)
    } finally {
        await rm(dir, { recursive: true, force: true })
    }
})

test('search copy covers the same pages in every language, distinctly and within a result line', () => {
    const shape = (locale: string) => Object.entries(searchCopyByLocale[locale]).map(([identity, entry]) => [identity, Object.keys(entry)])
    for (const locale of locales) {
        assert.deepEqual(shape(locale), shape('en'), locale)
        const entries = Object.entries(searchCopyByLocale[locale])
        for (const field of ['title', 'description'] as const) {
            const values = entries.flatMap(([, entry]) => entry[field] ?? [])
            assert.equal(new Set(values).size, values.length, `${locale}: every ${field} is distinct`)
        }
        for (const [identity, { title = '', description = '' }] of entries) {
            assert.ok(widthOf(title) <= resultWidth.title, `${locale} ${identity}: title is ${widthOf(title)} wide`)
            assert.ok(widthOf(description) <= resultWidth.description, `${locale} ${identity}: description is ${widthOf(description)} wide`)
        }
    }
})

test('page dates follow the text of each page and language', () => {
    const { dates } = currentPageDates('2026-01-01', {})
    assert.deepEqual(currentPageDates('2026-02-02', dates), { dates, stale: [] })
    const edited = { ...dates, '/reference/tokens/color': { ...dates['/reference/tokens/color'], ja: '2026-01-01 000000000000' }, '/gone': {} }
    const { dates: moved, stale } = currentPageDates('2026-02-02', edited)
    assert.deepEqual(stale, ['/reference/tokens/color [ja]', '/gone [removed]'])
    assert.deepEqual([moved['/reference/tokens/color'].ja.split(' ')[0], moved['/reference/tokens/color'].en.split(' ')[0], '/gone' in moved], ['2026-02-02', '2026-01-01', false])
})
