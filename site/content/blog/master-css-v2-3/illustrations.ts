import type { FigureCopy } from '../../../utils/figure-copy'

export const illustrations = {
  'class-names': {
    title: 'Which class names lint lists',
    alt: 'Three class names in the markup. flex@md generates CSS and story-card is defined in the project stylesheet, so neither is listed. md:flex has no source of CSS, so lint lists it with the suggestion flex@md.',
    caption: 'A name is listed only when Master CSS generates nothing for it and no stylesheet of the project defines it.',
    description: [
      { title: 'flex@md', text: 'Master CSS generates its rule. Lint has nothing to list.' },
      { title: 'story-card', text: 'Master CSS generates nothing, but the project’s stylesheet defines the class. Lint has nothing to list.' },
      { title: 'md:flex', text: 'Neither one supplies CSS. Lint lists the name and suggests flex@md.' }
    ],
    labels: {
      markup: 'In the markup', source: 'Where its CSS comes from', report: 'Lint',
      generated: 'flex@md', generatedBy: 'Master CSS', generatedReport: 'Not listed',
      defined: 'story-card', definedBy: 'Your stylesheet', definedReport: 'Not listed',
      unknown: 'md:flex', unknownBy: 'Nowhere', unknownReport: 'Use "flex@md"'
    }
  }
} satisfies Record<string, FigureCopy & { labels: Record<string, string> }>
