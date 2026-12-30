import type { DrawnFigureCopy } from '../../../utils/data-figure'

export const illustrations = {
  'container-lists': {
    title: 'One matching query is enough',
    alt: 'Three cards share the rule @container card (width >= 40rem), style(--layout: wide). The first is 42rem wide and matches the width query, so its body has two columns. The second is 28rem wide and sets --layout to wide, so the style query matches and its body has two columns as well. The third is 28rem wide without the property. No query matches, and its body keeps one column.',
    caption: 'The containers are drawn to scale against the 40rem line. The second one is too narrow for the first query and matches the other.',
    description: [
      { title: '42rem', text: '(width >= 40rem) matches. The body has two columns.' },
      { title: '28rem with --layout: wide', text: 'style(--layout: wide) matches. The body has two columns.' },
      { title: '28rem', text: 'Neither query matches. The body keeps one column.' }
    ],
    words: { none: 'No match' }
  },
  'computed-names': {
    title: 'The build delivers every candidate, and the browser picks one',
    alt: 'The color of a card is var(ident("--color-" var(--mode))). With --mode set to dark the browser computes the name --color-dark and reads that token. The build delivered both candidates, --color-dark and --color-light, and left out --color-unused because nothing reads it.',
    caption: 'The build cannot know the name, so it cannot choose between the candidates. Declare each one in @theme static.',
    description: [
      { title: 'Build', text: '@theme static delivers --color-dark and --color-light. --color-unused in @theme is pruned because nothing reads it.' },
      { title: 'Browser', text: '--mode is dark, so ident("--color-" var(--mode)) becomes --color-dark and the card’s text is black. With --mode: light the same rule reads --color-light.' }
    ],
    words: { delivered: 'Delivered tokens', deliveredNote: 'Built', reads: 'This card', pruned: 'Pruned: nothing reads it' }
  }
} satisfies Record<string, DrawnFigureCopy>
