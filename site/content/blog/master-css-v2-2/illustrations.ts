import type { FigureCopy } from '../../../utils/figure-copy'

export const illustrations = {
  'computed-names': {
    title: 'The build delivers every candidate; the browser picks one',
    alt: 'During the build, --color-light and --color-dark from @theme static are both delivered, while --color-unused from @theme is pruned. In the browser, a card with --mode set to dark computes the name --color-dark and reads that token.',
    caption: 'The name is unknown until the browser computes it, so the build cannot choose between candidates. Declare each one in @theme static.',
    description: [
      { title: 'Build', text: '@theme static delivers --color-light and --color-dark. --color-unused in @theme is pruned because nothing reads it.' },
      { title: 'Browser', text: 'The card sets --mode to dark, so ident("--color-" var(--mode)) becomes --color-dark and the card uses black.' }
    ],
    labels: {
      build: 'Build', browser: 'Browser',
      static: '@theme static {', light: '--color-light: white;', dark: '--color-dark: black;',
      theme: '@theme {', unused: '--color-unused: orange;', pruned: 'Nothing reads it: pruned',
      root: 'Delivered tokens', deliveredLight: '--color-light', deliveredDark: '--color-dark',
      card: '.card', mode: '--mode: dark', picks: 'computes --color-dark'
    }
  }
} satisfies Record<string, FigureCopy & { labels: Record<string, string> }>
