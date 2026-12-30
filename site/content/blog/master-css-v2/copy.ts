import { languageOf } from '@master/internal-site/common/locales.js'
import { demoCopy } from '@master/internal-site/utils/document-copy.js'
import snapshot from './benchmark-snapshot.json'
import { highlightingTitle, highlightingCaption, highlightingDescription } from './highlighting'
import { journalAssets, journalCaption, journalDescription, journalSetup, journalTitle } from './journal'
import { paletteTitle, paletteDescription } from './palette'

const source = {
  journal: {
    title: journalTitle, description: journalDescription, caption: journalCaption, note: journalSetup,
    sourceLabel: 'View the HTML and CSS', label: 'Fieldwork — a working journal', summary: 'Download', assets: journalAssets
  },
  highlight: {
    title: highlightingTitle, caption: highlightingCaption, description: highlightingDescription,
    label: 'Class value: focus to reveal syntax colors', summary: 'What the colors describe'
  },
  palette: { title: paletteTitle, description: paletteDescription, label: 'Token', note: 'OKLCH value' },
  benchmark: {
    title: 'CSS delivered by documentation pages',
    caption: 'Published pages recorded {date} (UTC). The Master CSS measurement comes from its v2.0.0 production build. Totals include inline styles and linked stylesheets. Brotli compresses each body separately. Each view uses its own scale. 1 kB = 1,000 bytes.',
    description: '{count} documentation pages · CSS in kB', label: 'Documentation CSS size',
    raw: { label: 'Raw' }, page: { label: 'Documentation page' },
    sources: [
      { label: 'Page snapshot', href: snapshot.source },
      { label: 'Master CSS v2.0.0 build manifest', href: snapshot.releaseBuildSource },
      { label: 'Method and page breakdown', href: '/benchmarks#page-css-size' }
    ]
  },
  theme: {
    title: 'A field note, in your colors',
    caption: 'Switch the color scheme: the accent and surface respond together, while the story’s spacing stays the same. Open the field note to read on.'
  }
}

export type ReleaseCopy = typeof source

export function releaseCopy(frontmatter: Record<string, unknown>, locale: string): ReleaseCopy {
  const copy = demoCopy(frontmatter, locale, 'release', source)
  const date = new Intl.DateTimeFormat(languageOf(locale), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(snapshot.generatedAt))
  if (!copy.benchmark.caption.includes('{date}') || !copy.benchmark.description.includes('{count}')) {
    throw new Error(`Missing release benchmark date or count placeholder (${locale})`)
  }
  return {
    ...copy,
    benchmark: {
      ...copy.benchmark,
      caption: copy.benchmark.caption.replace('{date}', date),
      description: copy.benchmark.description.replace('{count}', String(snapshot.pages.length))
    }
  }
}
