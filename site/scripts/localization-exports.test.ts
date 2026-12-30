import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { languageOf, localesOfOrigin } from '@master/internal-site/common/locales.js'
import { locales } from '../i18n/config.ts'
import { localesOf } from '../i18n/sections.ts'
import { auditTranslations, emptyReviews, headingAnchors } from '@master/internal-site/build/localization.ts'
import { extractSearchNodesFromMarkdown } from '@master/internal-site/utils/search-pages'
import resources, { missingUIKeys } from '../i18n/resources'
import { buildReferenceCatalog, renderDocumentMarkdown, referencePath } from '../reference/build'
import { loadPages, localizedMarkdownLinks } from './generate-llms-txt'
import { byId, type Article } from '../learn/catalog.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file: string) => readFile(path.join(root, file), 'utf8')
const fenceBodies = (source: string) => [...source.matchAll(/^\s*```[^\n]*\n([\s\S]*?)^\s*```/gm)].map(match => match[1].replace(/\n {4}/g, '\n'))

test('all published editions have complete source anchors, metadata and local UI copy', async () => {
  const inventory = await resources()
  assert.deepEqual(auditTranslations(inventory, emptyReviews()).filter(issue => issue.reason !== 'unreviewed'), [])
  assert.deepEqual(await missingUIKeys(), Object.fromEntries(locales.filter(locale => locale !== 'en').map(locale => [locale, []])))
  for (const resource of inventory.filter(item => item.checkAnchors)) {
    for (const locale of (resource.locales ?? locales).filter(item => item !== 'en')) {
      const body = resource.translations[locale]!
      assert.deepEqual(headingAnchors(body), headingAnchors(resource.source), `${resource.id}:${locale}: stable destinations`)
      assert.deepEqual(fenceBodies(body), fenceBodies(resource.source), `${resource.id}:${locale}: sample code stays canonical`)
    }
  }
})

// Chapter lessons ship a compact search index. Reconstruct its expected
// vocabulary from the exported Markdown independently of the indexer.
// This checks every entry, including its localized text and destination.
function portableLessonNodes(body: string, article: Article) {
  const sections = [...body.matchAll(/^<a id="([^"]+)"><\/a>\n\n## ([^\n]+)\n+([\s\S]*?)(?=^<a id="|(?![\s\S]))/gm)]
  const content = (id: string) => {
    const section = sections.find(match => match[1] === id)
    assert.ok(section, article.id + '#' + id)
    return section[3].trim()
  }
  const property = article.property ?? article.id
  const declaration = property + ': ' + article.after
  const example = content('master-example')
  assert.ok(example.includes(declaration) && example.includes('`' + article.classes + '`'), article.id)
  const result = [{ id: 'master-example', tag: 'code', text: declaration + ' → ' + article.classes }]
  if (article.kind === 'property') {
    result.push({ id: 'values', tag: 'code', text: content('values').split('\n')[0].replaceAll('`', '') })
  }
  const seen = new Set([property, article.classes, declaration, ...article.values])
  for (const [, id, title, markdown] of sections) {
    if (['try', 'values', 'master-example', 'check', 'related'].includes(id)) continue
    result.push({ id, tag: 'h2', text: title })
    const prose = markdown.split(/^(?:```|\*\*)/m)[0]
    const choices = Array.from(prose.matchAll(/^- `([^`]+)` — /gm), match => match[1])
    const examples = markdown.match(/^\*\*Master CSS\*\* · (.+)$/m)?.[1] ?? ''
    const sample = Array.from(examples.matchAll(/`([^`]+)`/g), match => match[1])
    const inline = Array.from(prose.matchAll(/`([^`]+)`/g), match => match[1])
    const words = [...new Set([...choices, ...sample, ...inline])].filter(word => !seen.has(word))
    if (words.length) result.push({ id, tag: 'code', text: words.join(' · ') })
    for (const word of words) seen.add(word)
  }
  result.push({ id: 'check', tag: 'p', text: content('check').replaceAll('`', '') })
  return result
}

test('all editions agree across Markdown, llms, search and structured Reference payloads', async () => {
  const published = new Set<string>(JSON.parse(await read('.pages.json')).map((page: { pathname: string }) => page.pathname))
  let sourceURLs: string[] | undefined
  let sourceReferenceIDs: string[] | undefined
  for (const locale of locales) {
    const prefix = locale === 'en' ? '' : `/${locale}`
    const pages = (await loadPages(path.join(root, 'content'), locale)).filter(page => published.has(page.url.slice(prefix.length)))
    const full = await read(`public${prefix}/llms-full.txt`)
    const index = await read(`public${prefix}/llms.txt`)
    const search = JSON.parse(await read(`public/search/${locale}.json`))
    const exported = JSON.parse(await read(`public${prefix}/reference/index.json`))
    const urls = pages.map(page => page.url.slice(prefix.length)).sort()
    if (locale === 'en') sourceURLs = urls
    else assert.deepEqual(urls, sourceURLs!.filter(url => localesOf(url).includes(locale)), `${locale}: same published article identities`)
    for (const page of pages) {
      const markdown = await read(`public${page.url}.md`)
      assert.ok(markdown.includes(page.body.trim()), `${page.url}: exact article body in Markdown`)
      assert.ok(full.includes(markdown.trimEnd()), `${page.url}: complete Markdown in llms-full`)
      assert.ok(index.includes(page.title), `${page.url}: translated discovery title`)
      const entry = search.find((item: { url: string }) => item.url === page.url)
      assert.ok(entry, `${page.url}: searchable`)
      assert.equal(entry.title, page.title)
      const lesson = page.section === 'learn-css' && byId.get(page.url.split('/').at(-1)!)
      const expected = lesson ? portableLessonNodes(page.body, lesson) : extractSearchNodesFromMarkdown(page.body)
      if (lesson) assert.equal(entry.description, page.description, page.url)
      assert.deepEqual(entry.nodes, expected, `${page.url}: same language and explanation in search`)
    }
    const catalog = await buildReferenceCatalog(root, locale)
    assert.equal(catalog.locale, locale)
    const ids = catalog.documents.map(doc => doc.id).sort()
    if (locale === 'en') sourceReferenceIDs = ids
    else assert.deepEqual(ids, sourceReferenceIDs, `${locale}: same Reference identities`)
    const markdownURLs = [...pages.map(page => page.url + '.md'), prefix + '/reference.md',
      ...catalog.documents.map(doc => referencePath(doc.url, locale) + '.md')]
    assert.deepEqual([...index.matchAll(/^- .*?\]\((https?:\/\/[^)]+)\)/gm)].map(match => new URL(match[1]).pathname).sort(), markdownURLs.sort())
    assert.ok(full.includes((await read(`public${prefix}/reference.md`)).trimEnd()))
    for (const doc of catalog.documents) {
      const entryJSON = exported.documents.find((entry: { id: string }) => entry.id === doc.id)
      assert.equal(entryJSON.url, referencePath(doc.url, locale))
      assert.equal(entryJSON.markdownUrl, entryJSON.url + '.md')
      assert.equal(entryJSON.guide, doc.guide && referencePath(doc.guide, locale))
      const markdown = await read(`public${prefix}/reference/${doc.id}.md`)
      const body = renderDocumentMarkdown(doc, catalog, locale)
      assert.equal(markdown, body, `${locale}/${doc.id}: localized Reference payload`)
      assert.ok(full.includes(body.trim()), `${locale}/${doc.id}: exact Reference in llms-full`)
      const entry = search.find((item: { url: string }) => item.url === referencePath(doc.url, locale))
      assert.ok(entry, `${locale}/${doc.id}: searchable Reference`)
      assert.deepEqual(entry.nodes, [...doc.rows.map(row => ({ id: row.id, tag: 'code', text: `${row.syntax} → ${row.declarations}` })), ...extractSearchNodesFromMarkdown(doc.markdown)])
      assert.equal(doc.language, languageOf(locale))
    }
    for (const entry of search) assert.ok(!/\/drafts?\//.test(entry.url), `${locale}: drafts stay private`)
  }
})

test('reader links preserve locale across sites while inline and fenced sample code remains English', () => {
  const sample = '[Brand](https://master.co/brand/master-css#part) [Guide](/guide/theme)\n\n`[Code](/guide/theme)`\n\n```html\n<a href="/guide/theme">Example</a>\n```'
  for (const locale of locales.filter(item => item !== 'en')) {
    const result = localizedMarkdownLinks(sample, locale)
    // master.co keeps an unlocalized link for a locale it does not publish, such as Thai.
    const brand = localesOfOrigin['https://master.co'].includes(locale) ? `https://master.co/${locale}/brand/master-css#part` : 'https://master.co/brand/master-css#part'
    assert.ok(result.includes(`](${brand})`), locale)
    assert.ok(result.includes(`](/${locale}/guide/theme)`))
    assert.ok(result.includes('`[Code](/guide/theme)`'))
    assert.ok(result.includes('<a href="/guide/theme">Example</a>'))
  }
})
