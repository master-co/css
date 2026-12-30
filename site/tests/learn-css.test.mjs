// Run after building the site with node --import tsx --test tests/learn-css.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'parse5'
import { createDocumentationSearch } from '@master/internal-site/utils/documentation-search'
import { generatePresetCSS } from '@master/internal-site/css/generate-preset-css.ts'
import { compileManifestSync } from '@master/css-compiler/node'
import { createRenderSessionSync } from '@master/css/node'
import preset from '@master/internal-site/css/preset-manifest.ts'
import { locales } from '../i18n/config.ts'
import { articles, describe } from '../learn/catalog.ts'
import { chaptersFor } from '../learn/chapters.ts'
import { language } from '../learn/language.ts'
import { queries as intents } from '../learn/queries.ts'
import { programs } from '../learn/experiment.ts'
import { examples, classesOf } from '../content/learn-css/examples.ts'
import { fixedUtilityRows } from '../reference/fixed-utilities.ts'
import { learnLinks } from '../reference/learn-links.ts'
import { lessons, referenceLinks } from '../reference/lesson-map.ts'
import { propertyTerm } from '../learn/terms.ts'
import { propertyGroups } from '../utils/learn-properties.ts'
import worker, { destination } from '../legacy/rc/worker.mjs'
import routes from '../legacy/rc/routes.json' with { type: 'json' }
import study from '../reference/evaluation.json' with { type: 'json' }

const read = path => readFileSync(new URL('../out' + path, import.meta.url), 'utf8')
const queries = {
  en: 'why is my sticky header not sticking?', tw: '為什麼 sticky 沒有貼在頂端？',
  ja: 'sticky が効かない', ko: 'sticky 안됨', cn: 'sticky 为什么不生效？', th: 'ทำไม sticky ไม่ทำงาน'
}
// Keep the helpers shared by both sections free of stylesheet side effects.
// Compare the selectors that ship, independently of chunk names and hashes.
const styles = new Map()
function checkPageStyles(document, path) {
  let table = false
  let diagram = false
  let illustrated = false
  function inspect(node) {
    const attr = name => node.attrs?.find(attribute => attribute.name === name)?.value
    if (node.tagName === 'link' && attr('rel') === 'stylesheet') {
      const href = attr('href')
      if (href?.startsWith('/')) {
        if (!styles.has(href)) {
          const css = read(href)
          styles.set(href, { table: css.includes('.ref-table'), diagram: css.includes('[data-diagram]') })
        }
        table ||= styles.get(href).table
        diagram ||= styles.get(href).diagram
      }
    }
    if (node.tagName === 'div' && attr('data-diagram')) illustrated = true
    for (const child of node.childNodes ?? []) inspect(child)
  }
  inspect(document)
  assert.equal(table, path.includes('/reference/'), path + ' Reference table styling')
  assert.equal(diagram, illustrated, path + ' diagram controls')
}
function checkLessonHeading(html, md, locale, path, href) {
  const target = 'https://css.master.co' + path + '#try'
  assert.ok(md.includes('[' + language(locale).openExample + '](' + target + ')'), path + ' opens the exercise from a downloaded copy')
  assert.equal(md.split('](' + target + ')').length, 2, path + ' has a single exercise link')
  // The table of contents also carries data-page-content-nav-id="try".
  // Check real fragment targets, excluding attributes and embedded examples.
  const targets = new Map()
  const sections = new Map()
  let section
  function visit(node) {
    const attr = name => node.attrs?.find(attribute => attribute.name === name)?.value
    const id = attr('id')
    if (id) {
      assert.ok(!targets.has(id), path + ' repeats #' + id)
      targets.set(id, node.tagName)
    }
    if (node.tagName === 'h2') {
      section = new Set()
      if (id) sections.set(id, section)
    }
    if (node.tagName === 'a') section?.add(attr('href'))
    for (const child of node.childNodes ?? []) visit(child)
  }
  const document = parse(html)
  checkPageStyles(document, path)
  visit(document)
  assert.equal(targets.get('try'), 'h2', path + ' exercise heading')
  assert.equal(targets.get('master-example'), 'h2', path + ' Master CSS heading')
  const header = html.split('class="ui-pagehead"')[1]?.split('</h1>')[0]
  assert.ok(header?.includes('href="' + href + '"'), path + ' link to ' + href)
  if (locale !== 'en') {
    assert.doesNotMatch(header, /\slang="en"/, path + ' header language')
    assert.doesNotMatch(html.slice(html.indexOf('</h1>')).match(/<p\b[^>]*>/)?.[0] ?? '', /\slang="en"/, path + ' summary language')
  }
  return sections
}

const rows = propertyGroups.flatMap(group => group.rows)
const sitemap = read('/sitemap.xml')
test('the directory contains 400 distinct tasks and 260 independent properties', () => {
  const counts = { property: 4, principle: 1, diagnostic: 1, recipe: 0 }
  const ids = new Set([...Object.keys(examples), ...articles.map(a => a.id)])
  assert.equal(ids.size, 400)
  const properties = new Set(['position', 'gap', 'overflow', 'z-index'])
  for (const article of articles) {
    counts[article.kind]++
    if (article.kind === 'property') properties.add(article.id)
    assert.ok(article.before !== article.after)
    assert.ok(article.values.includes(article.before) && article.values.includes(article.after), article.id)
    assert.match(describe(article, 'en').urlSource, /^https:\/\//)
    for (const id of article.related) assert.ok(ids.has(id) && id !== article.id, article.id + ' → ' + id)
    for (const locale of locales) {
      assert.equal(article[locale].length, 3)
      assert.ok(article[locale].every(text => text.trim().length > 0))
      if (locale !== 'en') assert.notEqual(article[locale][0], article.en[0], article.id)
    }
  }
  assert.deepEqual(counts, { property: 260, principle: 40, diagnostic: 60, recipe: 40 })
  assert.deepEqual(new Set(rows.map(row => row.property)), properties)
})

for (const locale of locales) {
  const prefix = locale === 'en' ? '' : '/' + locale
  const base = prefix + '/learn-css'
  test(locale + ' Reference and Learn CSS link to the same sections in HTML and Markdown', () => {
    checkPageStyles(parse(read(base + '.html')), base)
    const check = (pathname, links) => {
      const source = prefix + pathname
      const html = read(source + '.html')
      const md = read(source + '.md')
      const destinations = new Set()
      for (const { title, href } of links) {
        const [path, hash] = (prefix + href).split('#')
        const where = source + ' → ' + href
        assert.ok(!destinations.has(path), where)
        destinations.add(path)
        assert.ok(html.includes('href="' + prefix + href + '"'), where)
        assert.ok(md.includes('[' + title + '](' + prefix + href + ')'), where)
        const target = read(path + '.html')
        assert.ok(target.includes('<main'), where)
        if (hash) {
          assert.ok(target.includes('id="' + hash + '"'), where)
          assert.ok(read(path + '.md').includes('<a id="' + hash + '"></a>'), where)
        }
      }
    }
    for (const { id } of JSON.parse(read(prefix + '/reference/index.json')).documents) {
      const path = '/reference/' + id
      const html = read(prefix + path + '.html')
      checkPageStyles(parse(html), prefix + path)
      if (locale !== 'en') {
        const header = html.split('class="ui-pagehead"')[1].split('</div><details')[0]
        assert.doesNotMatch(header.split('</h1>')[0], /<h1[^>]*lang="en"/, path)
        assert.doesNotMatch(header.match(/<p\b[^>]*>/)?.[0] ?? '', /\slang="en"/, path)
      }
    }
    for (const id of Object.keys(lessons)) check('/reference/' + id, learnLinks(id, locale))
    for (const { id } of articles) {
      const links = referenceLinks(id, locale)
      if (links.length) check('/learn-css/' + id, links)
    }
  })
  test(locale + ' property, class, intent and Reference searches resolve to real targets', () => {
    const pages = JSON.parse(read('/search/' + locale + '.json'))
    const search = createDocumentationSearch(pages)
    const lookup = key => search(key).map(result => result.href)
    for (const word of ['position', 'sticky', 'z-index']) assert.equal(lookup(word)[0], base + '/' + word)
    assert.ok(lookup(queries[locale]).slice(0, 3).includes(base + '/sticky'))
    for (const [slug, copy] of Object.entries(intents)) {
      const expected = base + '/' + slug
      for (const query of [copy[locale], copy[locale] + '？', copy.en]) {
        assert.equal(lookup(query)[0], expected, locale + ' ' + query)
      }
    }
    for (const [query, property] of [
      ['font-medium', 'font-weight'], ['truncate', 'text-overflow'], ['text-xl', 'font-size'],
      ['grid-cols(2)@container(--md)', 'container-queries'], ['@media', 'media-queries'],
      ['@supports', 'feature-queries'], ['@keyframes', 'animation-name'], ['-webkit-user-drag: none', 'user-drag'],
      ['clamp-lines(2)', 'multiline-cutoff'], ['line-clamp', 'multiline-cutoff'], ['-webkit-line-clamp: 2;', 'multiline-cutoff'],
      ['gap(8)', 'gap'], ['gap(16)', 'gap'], ['px(16)', 'padding-inline'],
      ['min-width: 0', 'min-width'], ['display: grid;', 'display'], ['white-space: nowrap', 'white-space'],
      ['grid-template-columns: repeat(3, minmax(0, 1fr));', 'grid-template-columns']
    ]) {
      assert.ok(lookup(query).includes(base + '/' + property), locale + ' ' + query)
    }
    for (const { className, property } of fixedUtilityRows) {
      const destination = ['flex', 'grid', 'sticky'].includes(className) ? className : property
      const first = lookup(className).find(href => href.startsWith(base + '/'))
      assert.equal(first, base + '/' + destination, locale + ' ' + className)
    }
    assert.equal(lookup('gap')[0], prefix + '/reference/tokens/families#family-gap')
    assert.ok(lookup('gap').includes(base + '/gap'))
    assert.ok(lookup('padding')[0].endsWith('#family-p'))
    assert.ok(lookup('px')[0].endsWith('#family-px'))
    const html = read(base + '.html')
    const md = read(base + '.md')
    assert.equal(new Set(rows.map(row => row.property)).size, rows.length)
    const terms = rows.map(row => propertyTerm(row.property, locale))
    assert.ok(terms.every(term => term?.trim()))
    assert.equal(new Set(terms).size, rows.length)
    for (const { property, declaration, className } of rows) {
      const term = propertyTerm(property, locale)
      assert.ok(lookup(term).includes(base + '/' + property), locale + ' ' + term)
      const id = 'css-' + property
      assert.ok(html.includes('id="' + id + '"'), property)
      assert.ok(md.includes('[`' + declaration + '`](' + base + '/' + property + ') | `' + className + '`'), property)
      assert.ok(lookup(property).includes(base + '/' + property), property)
      assert.ok(lookup(property).includes(base + '#' + id), property)
      assert.ok(lookup(className).includes(base + '#' + id), className)
    }
  })
  test(locale + ' has a crawlable article and a matching portable copy for each task', () => {
    const pages = JSON.parse(read('/search/' + locale + '.json'))
    const catalog = pages.filter(p => p.url.startsWith(base + '/'))
    assert.equal(catalog.length, 400)
    const directory = read(base + '.html')
    const index = read(prefix + '/llms.txt')
    const full = read(prefix + '/llms-full.txt')
    const titles = new Set()
    for (const article of articles) {
      const { title, description, observation, troubleshooting, urlSource } = describe(article, locale)
      const { native, master, compiled } = programs(article)
      const path = base + '/' + article.id
      const html = read(path + '.html')
      const md = read(path + '.md')
      assert.ok(directory.includes('href="' + path + '"'), path)
      assert.ok(sitemap.includes('https://css.master.co' + path + '</loc>'), path)
      const sections = checkLessonHeading(html, md, locale, path, base + '#' + (article.kind === 'property' ? 'css-' + article.id : article.kind))
      assert.ok(html.includes('data-experiment="' + article.id + '"'), path)
      assert.ok(!titles.has(title), title)
      titles.add(title)
      const page = catalog.find(entry => entry.url === path)
      assert.equal(page?.title, title)
      assert.equal(page.description, description)
      for (const { id, title, body, next } of chaptersFor(article, locale)) {
        const heading = page.nodes.find(node => node.id === id && node.tag === 'h2')
        assert.equal(heading?.text, title, path + '#' + id)
        if (next) {
          const href = prefix + next.href
          assert.ok(sections.get(id)?.has(href), path + '#' + id + ' → ' + href)
          assert.ok(md.includes('[' + next.title + '](' + href + ')'), path + '.md#' + id)
        }
        for (const line of body) assert.ok(md.includes(line), path + '.md#' + id)
      }
      for (const node of page.nodes.filter(node => node.id)) {
        assert.ok(sections.has(node.id), path + '#' + node.id)
        assert.ok(md.includes('<a id="' + node.id + '"></a>'), path + '.md#' + node.id)
      }
      assert.ok(index.includes(path + '.md'), path)
      assert.ok(full.includes(md.trim()), path)
      for (const text of [title, description, observation, troubleshooting, native, master, compiled, urlSource]) {
        assert.ok(md.includes(text), path + ' → ' + text.slice(0, 64))
      }
    }
  })
  test(locale + ' published lessons and portable copies retain the same example', () => {
    const index = read(prefix + '/llms.txt')
    const full = read(prefix + '/llms-full.txt')
    for (const [slug, example] of Object.entries(examples)) {
      const path = base + '/' + slug
      const html = read(path + '.html')
      const md = read(path + '.md')
      checkLessonHeading(html, md, locale, path, base + '#' +
        (slug === 'sticky' ? 'diagnostic' : slug === 'auto-fit' ? 'principle' : 'css-' + slug))
      assert.ok(html.includes('data-lab="' + slug + '"'))
      assert.ok(sitemap.includes('https://css.master.co' + path + '</loc>'))
      assert.ok(index.includes(path + '.md'))
      assert.ok(full.includes(md.trim()))
      assert.ok(md.includes(example.native))
      assert.ok(md.includes(example.markup))
      assert.ok(md.includes(generatePresetCSS(classesOf(slug))))
      assert.ok(md.includes('](' + prefix + '/guide/installation)'))
      assert.doesNotMatch(md, /<(Example|Lab|Diagram)\b/)
    }
  })
}

test('RC routes lead to current documents and sections without redirect chains', () => {
  const cache = new Map()
  for (const [source, target] of Object.entries(routes)) {
    for (const locale of ['', 'tw', 'en']) {
      const prefix = locale ? '/' + locale : ''
      for (const suffix of source === '/' ? [''] : ['', '/', '.html']) {
        const url = new URL('https://rc.css.master.co' + prefix + source + suffix + '?ref=docs')
        const final = new URL(destination(url))
        assert.equal(final.origin, 'https://css.master.co')
        assert.equal(final.search, '?ref=docs')
        assert.equal(final.pathname + final.hash, locale === 'tw' ? '/tw' + (target === '/' ? '' : target) : target)
        const path = final.pathname === '/' ? '/index' : final.pathname
        if (!cache.has(path)) cache.set(path, read(path + '.html'))
        const html = cache.get(path)
        if (final.hash) assert.ok(html.includes('id="' + final.hash.slice(1) + '"'), url + ' → ' + final)
      }
    }
  }
  for (const path of ['/unknown', '/reference/no-such-property', '/__proto__', '//other.test', '/play']) {
    assert.equal(worker.fetch(new Request('https://rc.css.master.co' + path)).status, 404)
  }
  const head = new Request('https://rc.css.master.co/tw/reference/box-shadow', { method: 'HEAD' })
  assert.equal(worker.fetch(head).status, 301)
  assert.equal(worker.fetch(head).headers.get('location'), 'https://css.master.co/tw/learn-css/box-shadow')
  assert.equal(worker.fetch(new Request(head, { method: 'POST' })).status, 405)
})

test('the twelve study tasks have reachable HTML and Markdown evidence and valid classes', () => {
  const ids = new Set(JSON.parse(read('/reference/index.json')).documents.map(document => document.id))
  assert.equal(study.tasks.length, 12)
  for (const task of study.tasks) {
    for (const id of task.documents) {
      assert.ok(ids.has(id), task.id + ' → ' + id)
      assert.ok(read('/reference/' + id + '.html').includes('<main'))
      assert.ok(read('/reference/' + id + '.md').includes('ID: ' + id))
    }
    if (!task.expectedClasses) continue
    const manifest = task.configuration ? compileManifestSync(task.configuration, { baseManifest: preset }).manifest : preset
    const engine = createRenderSessionSync({ manifest })
    try {
      const result = engine.ensureClassRules(task.expectedClasses)
      assert.deepEqual(result.invalidClassNames, [], task.id)
      assert.ok(result.cssText.includes('@layer utilities'), task.id)
      if (task.id === 'shorthand') assert.match(result.cssText, /padding:var\(--spacing-md\) var\(--spacing-lg\)/)
      if (task.id === 'logical-start') assert.match(result.cssText, /padding-inline-start:/)
      if (task.id === 'configured-token') assert.match(result.cssText, /padding:var\(--spacing-card\)/)
    } finally {
      engine.dispose()
    }
  }
})
