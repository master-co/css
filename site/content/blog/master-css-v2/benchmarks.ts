import snapshot from './benchmark-snapshot.json'
import type { BenchmarkBarItem } from '@master/internal-site/benchmarks/types.ts'
import type { ReleaseCopy } from './copy'

export { snapshot as benchmarkSnapshot }
const identities: Record<string, { fill: string, src: string, class?: string }> = {
  // Master gold 400 and 300.
  'Master CSS': { fill: 'light-dark(#ECBB40, #FCD880)', src: '/brand/v2/logo/mark/master-mark-small-on-dark.svg' },
  'Tailwind CSS': { fill: '#38BDF8', src: '/images/tailwindcss.svg' },
  'Vue.js': { fill: '#42B883', src: '/images/frameworks/vuejs.svg' },
  'Next.js': { fill: 'light-dark(#000, #fff)', src: '/images/frameworks/nextjs.svg', class: 'release-next-logo' },
  Bootstrap: { fill: '#7952B3', src: '/images/bootstrap.svg' },
  'Material UI': { fill: '#007FFF', src: '/images/mui.svg' },
  Angular: { fill: '#DD0031', src: '/images/frameworks/angular.svg' }
}
export function benchmarkItems(key: 'brotliBytes' | 'rawBytes'): BenchmarkBarItem[] {
  return [...snapshot.pages].sort((a, b) => a[key] - b[key]).map(page => ({
    id: page.name, label: page.name, value: page[key] / 1000,
    valueLabel: `${(page[key] / 1000).toFixed(1)} kB`,
    fill: identities[page.name].fill,
    icon: { src: identities[page.name].src, width: 20, height: 20, class: identities[page.name].class }
  }))
}

export function benchmarkMarkdown(copy: ReleaseCopy['benchmark']) {
  const rows = [...snapshot.pages].sort((a, b) => a.rawBytes - b.rawBytes)
  const sources = copy.sources.map(({ label, href }) => `[${label}](${href})`).join(' · ')
  return `**${copy.title}**\n\n${copy.caption}\n\n| ${copy.page.label} | ${copy.raw.label} | Brotli |\n| --- | ---: | ---: |\n${rows.map(page => `| [${page.name}](${page.url}) | ${(page.rawBytes / 1000).toFixed(1)} kB | ${(page.brotliBytes / 1000).toFixed(1)} kB |`).join('\n')}\n\n${sources}`
}
