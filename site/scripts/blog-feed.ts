import { languageOf } from '@master/internal-site/common/locales.js'
import { movedPosts } from '../utils/moved-posts'
import type { Page } from './generate-llms-txt'

const xml = (value: string) => value.replace(/[<>&"']/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[character]!)

/** The blog of one language as RSS, in the given order. */
export function blogFeed(posts: Pick<Page, 'url' | 'title' | 'description' | 'post'>[], { siteUrl, locale, t }: { siteUrl: string, locale: string, t: (text: string) => string }) {
  const prefix = locale === 'en' ? '' : `/${locale}`
  const items = posts.map(({ url, title, description, post }) => {
    const slug = url.split('/').at(-1)!
    // A reader knows an item by its guid: a post that moved here keeps the one it was first published with.
    const moved = movedPosts[slug]
    const guid = moved ? `<guid isPermaLink="false">https://master.co${prefix}/blog/${moved}</guid>` : `<guid isPermaLink="true">${xml(siteUrl + url)}</guid>`
    return `<item><title>${xml(title)}</title><link>${xml(siteUrl + url)}</link>${guid}<description>${xml(description ?? '')}</description>`
      + `<pubDate>${new Date(post!.date).toUTCString()}</pubDate><category>${xml(t(post!.category))}</category>${post!.authors.map(name => `<dc:creator>${xml(name)}</dc:creator>`).join('')}</item>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${xml(`Master CSS ${t('Blog')}`)}</title><link>${siteUrl}${prefix}/blog</link><description>${xml(t('What each release adds, and how Master CSS works.'))}</description><language>${languageOf(locale)}</language><atom:link href="${siteUrl}${prefix}/blog/rss.xml" rel="self" type="application/rss+xml"/>
${items.join('\n')}
</channel></rss>
`
}
