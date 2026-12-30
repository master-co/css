import path from 'node:path'
import type { DefinedMetadata } from '@master/internal-site/types/Metadata'
import { sectionLocales } from '../i18n/sections.ts'
import { publishedLocalizedDocument } from '../utils/localized-content'

/** What a list of posts reads: the index, the next post under an article, and the feeds. */
export type BlogPost = Pick<DefinedMetadata, 'title' | 'description' | 'category' | 'authors' | 'cover' | 'sourcePath'> & { title: string, description: string, date: string, pathname: string }

/** The published posts of each blog language, newest first. A post without that edition is left out of its list. */
export async function localizedBlogPosts(siteRoot: string, pages: DefinedMetadata[]): Promise<Record<string, BlogPost[]>> {
  const posts = pages.filter(page => page.pathname.startsWith('/blog/'))
  for (const post of posts) if (!Number.isFinite(Date.parse(post.date!))) throw new Error(`A published post requires a date: ${post.pathname}`)
  posts.sort((a, b) => Date.parse(b.date!) - Date.parse(a.date!))
  return Object.fromEntries(await Promise.all(sectionLocales.blog.map(async locale => [locale, (await Promise.all(posts.map(async post => {
    const document = await publishedLocalizedDocument(path.join(siteRoot, 'content', post.pathname, 'content.mdx'), locale, post).catch(error => {
      if ((error as Error & { cause?: NodeJS.ErrnoException }).cause?.code === 'ENOENT') return undefined
      throw error
    })
    if (!document) return []
    const { description, date, category, authors, cover, pathname, sourcePath } = document.metadata as BlogPost
    const title = typeof document.metadata.title === 'string' ? document.metadata.title : document.metadata.title.absolute
    return [{ title, description, date, category, authors, cover, pathname, sourcePath }]
  }))).flat()])))
}
