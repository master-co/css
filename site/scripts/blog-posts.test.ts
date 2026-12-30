import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { sectionLocales } from '../i18n/sections'
import { blogContent } from '../utils/blog-content'
import { movedPosts } from '../utils/moved-posts'
import { specimens } from '../content/blog/specimens'
import { blogFeed } from './blog-feed'
import { loadPages } from './generate-llms-txt'
import { resultWidth, widthOf } from './result-width'

const root = fileURLToPath(new URL('../', import.meta.url))
const posts = async (locale: string) => (await loadPages(path.join(root, 'content'), locale)).filter(page => page.post)

test('every post has each blog language, its code and its figures as text', async () => {
  const english = (await posts('en')).map(post => post.url).sort()
  assert.ok(english.length > 0)
  for (const locale of sectionLocales.blog) {
    const prefix = locale === 'en' ? '' : `/${locale}`
    assert.deepEqual((await posts(locale)).map(post => post.url).sort(), english.map(url => prefix + url), locale)
  }
  for (const url of english) {
    const slug = path.posix.basename(url)
    const source = await readFile(path.join(root, 'content/blog', slug, 'content.mdx'), 'utf8')
    for (const locale of sectionLocales.blog) {
      const { markdown } = await blogContent(root, slug, locale)
      for (const [, code] of source.matchAll(/^```[^\n]*\n([\s\S]*?)^```$/gm)) assert.ok(markdown.includes(code.trim()), `${locale} ${slug}: ${code.slice(0, 60)}`)
      assert.doesNotMatch(markdown, /<(?:ArticleTOC|BlogIllustration|Release[A-Z]\w+)\b/)
    }
  }
})

test('titles and descriptions fit a search result in every language', async () => {
  for (const locale of sectionLocales.blog) for (const { url, title, description = '' } of await posts(locale)) {
    assert.ok(widthOf(title) <= resultWidth.title, `${url}: title is ${widthOf(title)} wide`)
    assert.ok(description && widthOf(description) <= resultWidth.description, `${url}: description is ${widthOf(description)} wide`)
  }
})

test('a title that names Master CSS is absolute, so that the document title does not name it twice', async () => {
  for (const { url, title } of await posts('en')) {
    const metadata = (await import(`../content/blog/${path.posix.basename(url)}/metadata.ts`)).default
    assert.equal(typeof metadata.title === 'object' && 'absolute' in metadata.title, title.includes('Master CSS'), url)
  }
})

test('the index draws something for every post', async () => {
  for (const { url } of await posts('en')) {
    const slug = path.posix.basename(url)
    const metadata = (await import(`../content/blog/${slug}/metadata.ts`)).default
    assert.ok(metadata.cover || specimens[slug], `${slug} has neither a cover nor a specimen`)
  }
})

test('the feed escapes its text and keeps the identity of posts that moved', () => {
  const post = { date: '2026-12-15', category: 'Release', authors: ['Aron'] }
  const feed = blogFeed([
    { url: '/tw/blog/nextjs-progressive-rendering', title: 'A < B & C', description: 'Text', post },
    { url: '/tw/blog/master-css-v2-3', title: 'New', description: undefined, post }
  ], { siteUrl: 'https://css.master.co', locale: 'tw', t: text => text })
  assert.match(feed, /<title>A &lt; B &amp; C<\/title><link>https:\/\/css\.master\.co\/tw\/blog\/nextjs-progressive-rendering<\/link>/)
  assert.match(feed, /<guid isPermaLink="false">https:\/\/master\.co\/tw\/blog\/master-css-next<\/guid>/)
  assert.match(feed, /<guid isPermaLink="true">https:\/\/css\.master\.co\/tw\/blog\/master-css-v2-3<\/guid>/)
  assert.match(feed, /<language>zh-TW<\/language>/)
  assert.match(feed, /<pubDate>Tue, 15 Dec 2026 00:00:00 GMT<\/pubDate>/)
  for (const slug of Object.values(movedPosts)) assert.match(slug, /^[a-z0-9-]+$/)
})
