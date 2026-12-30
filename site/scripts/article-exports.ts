import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { languageOf } from '@master/internal-site/common/locales.js'
import { defaultStableUrl } from '../utils/public-env.js'
import type { Page } from './generate-llms-txt'
import { language } from '../learn/language'

/** Namespaces of generated article Markdown. */
const namespaces = ['guide', 'learn-css', 'blog']
/** The pages above and beside them that have Markdown of their own. */
const sectionFiles = ['guide.md', 'learn-css.md', 'benchmarks.md']

/** The interactive controls live on the HTML page. Use the complete URL
 * so a downloaded Markdown file can still open its own experiment. */
function publication({ url, post, section }: Page, locale: string, siteUrl: string) {
  if (section === 'learn-css' && url.includes('/learn-css/')) {
    return `[${language(locale).openExample}](${siteUrl}${url}#try)\n\n`
  }
  if (post) return `- Published: ${post.date.slice(0, 10)}\n- Authors: ${post.authors.join(', ')}\n- Canonical: ${siteUrl}${url}\n- Language: ${languageOf(locale)}\n\n`
  return ''
}

/** These namespaces contain generated article Markdown; assets remain untouched. */
export async function writeArticleMarkdownExports(publicDir: string, pages: Page[], locale: string, siteUrl = defaultStableUrl) {
  const root = path.resolve(publicDir, locale === 'en' ? '.' : locale)
  const expected = new Set<string>()
  for (const page of pages) {
    const filename = path.resolve(publicDir, `.${page.url}.md`)
    if (!sectionFiles.includes(path.relative(root, filename))
      && !namespaces.some(name => filename.startsWith(path.join(root, name) + path.sep))) {
      throw new Error(`Article export outside its owned locale namespace: ${page.url}`)
    }
    expected.add(filename)
    await mkdir(path.dirname(filename), { recursive: true })
    await writeFile(filename, `# ${page.title}\n\n${page.description ? page.description + '\n\n' : ''}${publication(page, locale, siteUrl)}${page.body}\n`, 'utf8')
  }
  async function removeStale(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return []
      throw error
    })) {
      const filename = path.join(directory, entry.name)
      if (entry.isDirectory()) await removeStale(filename)
      else if (entry.isFile() && entry.name.endsWith('.md') && !expected.has(filename)) await rm(filename)
    }
  }
  for (const name of namespaces) await removeStale(path.join(root, name))
  for (const name of sectionFiles) {
    const filename = path.join(root, name)
    if (!expected.has(filename)) await rm(filename, { force: true })
  }
}
