import type { FigureCopy } from '../../../utils/figure-copy'

export const illustrations = {
  'backfill': {
    title: 'Only the missing class loads the engine',
    alt: 'A shipping notice has four classes. The delivered stylesheet already styles flex, gap-sm and p-md, so they need nothing. No rule exists for bg-yellow/.1, so the page loads the engine, which adds its rule to a second stylesheet and gives the notice its yellow background.',
    caption: 'The added stylesheet holds only what the delivered one lacks. A page that never meets a missing class never loads the engine.',
    description: [
      { title: 'flex, gap-sm, p-md', text: 'The stylesheet of the build has their rules. Nothing loads.' },
      { title: 'bg-yellow/.1', text: 'No stylesheet has its rule. The page loads the engine, and the rule goes into a stylesheet of its own.' }
    ],
    labels: {
      noticeTitle: 'Shipping', notice: 'Orders placed today ship on Monday.',
      known: 'flex gap-sm p-md', missing: 'bg-yellow/.1', engine: 'Engine',
      delivered: 'Your stylesheet', deliveredNote: 'Built', added: 'Added stylesheet', addedNote: 'In the browser'
    }
  }
} satisfies Record<string, FigureCopy & { labels: Record<string, string> }>
