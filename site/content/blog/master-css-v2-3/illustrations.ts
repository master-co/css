import type { DrawnFigureCopy } from '../../../utils/data-figure'

export const illustrations = {
  'class-names': {
    title: 'Which class names lint lists',
    alt: 'Three class names look for their CSS. Master CSS generates a rule for flex@md, so the search ends there. It generates none for story-card, but the project’s stylesheet defines that class. md:flex finds nothing in either place, so lint lists it and suggests flex@md.',
    caption: 'A name is listed only when Master CSS generates nothing for it and no stylesheet of the project defines it.',
    description: [
      { title: 'flex@md', text: 'Master CSS generates its rule. Lint has nothing to list.' },
      { title: 'story-card', text: 'Master CSS generates nothing, but the project’s stylesheet defines the class. Lint has nothing to list.' },
      { title: 'md:flex', text: 'Neither one supplies CSS. Lint lists the name and suggests flex@md.' }
    ],
    words: { name: 'Class name', generated: 'Master CSS', defined: 'Your stylesheet', listed: 'Lint' }
  }
} satisfies Record<string, DrawnFigureCopy>
