import define from '@master/internal-site/utils/metadata'

const metadata = define({
  title: 'Security',
  description: 'Run Master CSS under a strict Content Security Policy, keep untrusted class names out of your pages, and verify the packages you install.',
  category: 'Build and delivery',
  fileURL: import.meta.url
})

export default metadata
