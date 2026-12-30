import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { extractReferenceMdx, portableMarkdown } from '../reference/markdown'
import { readLocalizedDocument } from '@master/internal-site/build/localization.ts'
import { dataFigureCopy, dataFigureMarkdown, type DataFigureCopy, type DataTable } from './data-figure'
import { figureMarkdown, type FigureCopy } from './figure-copy'
import { localizedContentFile } from './localized-content'

export interface BlogContent { markdown: string, searchMarkdown: string }

const load = async (file: string) => existsSync(file) ? await import(pathToFileURL(file).href) : {}

/**
 * One post as Markdown and as search copy. A post with components of its own writes them as text in
 * `content-export.ts` beside its source; the others hold prose, code, the drawings of `illustrations.ts` and the measurements of `figures.ts`.
 */
export async function blogContent(siteRoot: string, slug: string, locale = 'en'): Promise<BlogContent> {
  const directory = path.join(siteRoot, 'content/blog', slug)
  const { articleContent } = await load(path.join(directory, 'content-export.ts'))
  if (articleContent) return articleContent(siteRoot, locale)
  const { illustrations = {} } = await load(path.join(directory, 'illustrations.ts')) as { illustrations?: Record<string, FigureCopy> }
  const { dataFigures = {}, fill = (words: string) => words } = await load(path.join(directory, 'figures.ts')) as {
    dataFigures?: Record<string, DataFigureCopy & { table(words: Readonly<Record<string, string>>): DataTable }>, fill?(words: string): string
  }
  const { frontmatter } = locale === 'en' ? { frontmatter: {} } : await readLocalizedDocument({ sourceFile: path.join(directory, 'content.mdx'), locale })
  const file = await localizedContentFile(siteRoot, `content/blog/${slug}/content.mdx`, locale)
  const result = await extractReferenceMdx(file, [], [], {
    locale,
    component(name, attributes) {
      if (name === 'ArticleTOC') return ''
      // Translated copy of a figure comes from the article's frontmatter, which the shared extractor reads.
      if (name === 'BlogIllustration' && illustrations[String(attributes.id)]) return figureMarkdown(illustrations[String(attributes.id)])
      const data = name === 'ReleaseData' && dataFigures[String(attributes.id)]
      if (data) {
        const figure = dataFigureCopy(frontmatter, locale, `ReleaseData:${attributes.id}`, data)
        return dataFigureMarkdown({ ...figure, caption: fill(figure.caption) }, data.table(figure.words))
      }
    }
  })
  if (result.notes.length) throw new Error(`Incomplete ${slug} export (${locale}): ${result.notes.join('; ')}`)
  return { searchMarkdown: result.markdown, markdown: portableMarkdown(result.markdown) }
}
