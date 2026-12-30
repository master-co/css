// Run with node --import tsx --test tests/learn-chapters.test.mjs. No site build required.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { generatePresetCSS } from '@master/internal-site/css/generate-preset-css.ts'
import { locales } from '../i18n/config.ts'
import { articles, byId, local } from '../learn/catalog.ts'
import { examples } from '../content/learn-css/examples.ts'
import { supplement } from '../learn/directory.ts'
import { reading } from '../learn/reading.ts'
import { articleSource, chapterFile, chaptersFor } from '../learn/chapters.ts'
import { figures } from '../learn/figures.ts'
import { articleMarkdown } from '../learn/markdown.ts'

test('the directory owns every chapter file exactly once', () => {
  const root = new URL('../learn/chapters/', import.meta.url)
  const expected = articles.map(chapterFile).sort()
  const actual = readdirSync(root, { recursive: true })
    .filter(path => path.endsWith('.json')).map(path => 'chapters/' + path).sort()
  assert.deepEqual(actual, expected)
})

test('readers can reach every topic via editorial links alone', () => {
  const graph = new Map(articles.map(article => [article.id, [...article.related]]))
  for (const id of Object.keys(examples)) {
    const path = new URL('../content/learn-css/' + id + '/content.mdx', import.meta.url)
    const links = readFileSync(path, 'utf8').matchAll(/\]\(\/learn-css\/([a-z0-9-]+)(?:#[-\w]+)?\)/g)
    graph.set(id, Array.from(links, match => match[1]))
  }
  for (const [id, chapters] of Object.entries(reading)) {
    const rendered = chaptersFor(byId.get(id), 'en')
    for (const [anchor, target] of Object.entries(chapters)) {
      assert.ok(byId.has(target), target)
      assert.equal(rendered.find(section => section.id === anchor)?.next?.href, '/learn-css/' + target, id + '#' + anchor)
      assert.ok(!graph.get(id).includes(target), id + ' already links to ' + target)
      graph.get(id).push(target)
    }
  }
  // At least one property connects a reader to each principle, diagnosis
  // or recipe directly or through a single intermediate article.
  const properties = new Set([...supplement('property'), ...articles.filter(item => item.kind === 'property').map(item => item.id)])
  const neighbors = ids => new Set([...ids].flatMap(id => graph.get(id)))
  const direct = neighbors(properties)
  const via = neighbors(direct)
  assert.deepEqual([...graph.keys()].filter(id => !properties.has(id) && !direct.has(id) && !via.has(id)), [])
  const incoming = new Map(Array.from(graph.keys(), id => [id, []]))
  for (const [id, links] of graph) {
    for (const target of links) {
      assert.ok(target !== id && graph.has(target), id + ' → ' + target)
      incoming.get(target).push(id)
    }
  }
  // Every article can reach position and position can reach every article.
  for (const direction of [incoming, graph]) {
    const seen = new Set(['position'])
    for (const id of seen) for (const link of direction.get(id)) seen.add(link)
    assert.deepEqual([...graph.keys()].filter(id => !seen.has(id)), [])
  }
})

test('each choice has an explanation and every supplemental class emits CSS on its own', () => {
  const checked = new Set()
  for (const article of articles) {
    for (const { id, classes, keys, source } of chaptersFor(article, 'en')) {
      const where = article.id + '#' + id
      assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, where)
      if (source) assert.equal(new URL(source).protocol, 'https:', where)
      if (keys) {
        assert.equal(new Set(keys).size, keys.length, where)
        assert.ok(keys.every(key => key.trim() && !key.includes('`')), where)
      }
      if (classes) {
        for (const name of classes.split(/\s+/)) {
          if (checked.has(name)) continue
          assert.ok(generatePresetCSS([name]).trim(), where + ' ' + name)
          checked.add(name)
        }
      }
    }
  }
})

test('each diagram is placed in a real chapter and has both color schemes', () => {
  for (const [slug, { after }] of Object.entries(figures)) {
    const chapters = chaptersFor(byId.get(slug), 'en')
    assert.equal(chapters.find(section => section.id === after)?.figure?.lesson, slug, slug)
    for (const scheme of ['light', 'dark']) {
      const image = readFileSync(new URL('../assets/images/learn-css/' + slug + '-' + scheme + '.png', import.meta.url))
      const width = image.readUInt32BE(16), height = image.readUInt32BE(20)
      assert.equal(width * 2, height * 3, slug + ' ' + scheme)
    }
  }
})

for (const locale of locales) {
  test(locale + ' has local chapter copy, stable links, and a complete portable edition', () => {
    for (const article of articles) {
      const source = chaptersFor(article, 'en')
      const chapters = chaptersFor(article, locale)
      const revision = articleSource(article, locale)
      const md = articleMarkdown(article, locale, new Map())
      assert.deepEqual(chapters.map(c => c.id), source.map(c => c.id), article.id)
      assert.deepEqual(JSON.parse(revision).at(-1), JSON.parse(JSON.stringify(chapters)), article.id)
      const headings = new Set()
      for (const [i, chapter] of chapters.entries()) {
        const { id, title, body, html, css, classes, source: url, figure, next } = chapter
        const where = article.id + '#' + id
        assert.ok(!headings.has(title), where + ' ' + title)
        headings.add(title)
        assert.ok(md.includes('<a id="' + id + '"></a>\n\n## ' + title + '\n'), where)
        if (locale !== 'en') assert.notDeepEqual(body, source[i].body, where)
        for (const text of body) {
          assert.equal(text.split('`').length % 2, 1, where + ' ' + text)
          assert.ok(md.includes(text), where + ' ' + text)
        }
        for (const text of [html, css, url, classes && generatePresetCSS(classes.split(/\s+/))]) {
          if (text !== undefined) assert.ok(text && md.includes(text), where)
        }
        if (classes) {
          const names = classes.split(/\s+/).map(name => '`' + name + '`').join(' · ')
          assert.ok(md.includes('**Master CSS** · ' + names + '\n'), where)
          if (classes.includes(' ')) assert.ok(!md.includes('\n`class="' + classes + '"`\n'), where)
        }
        if (next) {
          const link = '[' + next.title + '](' + local(locale, next.href) + ')'
          assert.ok(md.includes(link), where + ' ' + link)
        }
        if (figure) {
          for (const key of ['title', 'alt', 'caption']) {
            assert.ok(figure[key].trim() && md.includes(figure[key]), where + ' ' + key)
            if (locale !== 'en') assert.notEqual(figure[key], source[i].figure[key], where + ' ' + key)
          }
        }
      }
    }
  })
}
