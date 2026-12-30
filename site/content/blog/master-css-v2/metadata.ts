import define from '@master/internal-site/utils/metadata'

const title = 'Master CSS 2.0: Your design language, written in CSS'
const description = 'Build interfaces with expressive classes, CSS-defined tokens, and tools that understand your design system.'

export default define({
  title: { absolute: title },
  description,
  category: 'Release',
  authors: [{ name: 'Aron' }, { name: 'BenSeage' }, { name: 'Miles' }, { name: 'Lola' }, { name: 'Joy' }],
  date: '2026-11-09T08:00:00.000Z',
  cover: {
    src: '/images/blog/v2/cover-liquid-obsidian.webp',
    socialImage: '/images/blog/v2/cover-liquid-obsidian.png',
    alt: 'Glossy obsidian 2.0 lettering on a soft gold background',
    width: 1200,
    height: 630
  },
  openGraph: { title, description },
  twitter: { card: 'summary_large_image', title, description },
  fileURL: import.meta.url
})
