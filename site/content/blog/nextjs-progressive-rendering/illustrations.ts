import type { DrawnFigureCopy } from '../../../utils/data-figure'

export const illustrations = {
  nextjs: {
    title: 'Where each page gets its CSS',
    alt: 'Two pages pass from next build to the response and the browser. For a pre-rendered page, the adapter generates the CSS from the HTML during next build, the response carries it, and the browser can use it before the runtime starts. A page rendered per request has no HTML during the build. Its response carries no generated CSS, and the runtime generates it in the browser.',
    caption: 'A filled dot marks where Master CSS generates the rules. Verify a pre-rendered page and a dynamic route separately, because the first says nothing about the second.',
    description: [
      { title: 'Pre-rendered page', text: 'Next.js emits the HTML during next build. The Master CSS adapter inserts the generated CSS and supplies the page hydration manifest.' },
      { title: 'Page rendered per request', text: 'The HTML is produced after the adapter has finished. Progressive mode relies on the browser runtime for its generated rules.' }
    ],
    words: { build: 'next build', response: 'Response', browser: 'Browser', prerendered: 'Pre-rendered page', prerenderedBuild: 'HTML, and its CSS', prerenderedResponse: 'Carries both', prerenderedBrowser: 'Styled before the runtime starts', dynamic: 'Page rendered per request', dynamicBuild: 'No HTML yet', dynamicResponse: 'HTML without generated CSS', dynamicBrowser: 'The runtime generates the CSS' }
  },
  badges: {
    title: 'A second badge needs two more rules',
    alt: 'The page’s HTML contains the blue badge, so the build generates the rules of its five classes. When the neutral badge appears later, px-xs, py-3xs and r-sm already have rules. The runtime generates the other two, bg-neutral/.1 and fg-text-neutral.',
    caption: 'Both badges come from the same component. The page starts with the rules of the badge its HTML contains.',
    description: [
      { title: 'In the HTML', text: 'px-xs, py-3xs, r-sm, bg-blue/.1 and fg-text-blue have their rules in style#master-css.' },
      { title: 'After an interaction', text: 'px-xs, py-3xs and r-sm are covered. The runtime adds bg-neutral/.1 and fg-text-neutral.' }
    ],
    words: { first: 'In the HTML', later: 'After an interaction', covered: 'Has a rule', built: 'Built', added: 'Added' }
  }
} satisfies Record<string, DrawnFigureCopy>

/** The classes of the article's own Badge for each tone. */
export const badgeClasses = (tone: 'blue' | 'neutral') => ['px-xs', 'py-3xs', 'r-sm', `bg-${tone}/.1`, `fg-text-${tone}`]
