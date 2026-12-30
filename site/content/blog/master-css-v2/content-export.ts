import path from 'node:path'
import { extractReferenceMdx, portableMarkdown } from '@master/internal-site/css/markdown.ts'
import { configuredMarkupMarkdown } from '@master/internal-site/css/configured-example.ts'
import { readLocalizedDocument } from '@master/internal-site/build/localization.ts'
import { defaultLocale } from '../../../i18n/config.ts'
import { sectionLocales } from '../../../i18n/sections.ts'
import { releaseFigureMarkdown } from './illustrations'
import { releaseFilm } from './film'
import { componentMarkup, componentSource, themeMarkup, themeSource, conditionsSource, conditionsMarkup, reuseSource, reuseMarkup } from './examples'
import { benchmarkMarkdown } from './benchmarks'
import { paletteMarkdown } from './palette'
import { highlightingMarkdown } from './highlighting'
import { journalMarkup, journalSource } from './journal'
import { releaseCopy } from './copy'

/** The article's Markdown export and search copy, with each release component written as portable text. */
export async function articleContent(siteRoot: string, locale: string = defaultLocale) {
  if (!sectionLocales.blog.includes(locale)) throw new Error(`Unsupported release language: ${locale}`)
  const { file, frontmatter } = await readLocalizedDocument({ sourceFile: path.join(siteRoot, 'content/blog/master-css-v2/content.mdx'), locale })
  const copy = releaseCopy(frontmatter, locale)
  const { journal } = copy
  const result = await extractReferenceMdx(file, [], [], {
    locale,
    overview: 'include',
    component(name, attributes) {
      if (name === 'ArticleTOC') return ''
      if (name === 'ReleaseFilm') return `[${attributes.label}: ${releaseFilm.title}](${releaseFilm.watchUrl})`
      if (name === 'ReleaseJournal') return `**${journal.title}**\n\n${journal.description}\n\n${journal.note}\n\n${journal.summary} · ${journal.assets.map(asset => `[${asset.label}](${asset.href})`).join(' · ')}\n\n${configuredMarkupMarkdown(journalSource, journalMarkup)}\n\n${journal.caption}`
      if (name === 'ReleaseIllustration') return releaseFigureMarkdown(String(attributes.name), frontmatter, locale)
      if (name === 'ReleaseBenchmarks') return benchmarkMarkdown(copy.benchmark)
      if (name === 'ReleasePalette') return paletteMarkdown(copy.palette)
      if (name === 'ReleaseHighlight') return highlightingMarkdown(copy.highlight)
      if (name === 'ReleaseExample') {
        if (attributes.name === 'theme') return `**${copy.theme.title}**\n\n${configuredMarkupMarkdown(themeSource, themeMarkup)}\n\n${copy.theme.caption}`
        if (attributes.name === 'component') return configuredMarkupMarkdown(componentSource, componentMarkup)
        if (attributes.name === 'conditions') return configuredMarkupMarkdown(conditionsSource, conditionsMarkup)
        if (attributes.name === 'reuse') return configuredMarkupMarkdown(reuseSource, reuseMarkup)
        throw new Error(`Unknown release example: ${attributes.name}`)
      }
    }
  })
  if (result.notes.length) throw new Error(`Incomplete release export: ${result.notes.join('; ')}`)
  return { searchMarkdown: result.markdown, markdown: portableMarkdown(result.markdown) }
}
