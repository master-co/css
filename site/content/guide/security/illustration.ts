/** The policy of the figure, split where one directive or source ends. */
export const policyParts = [
  { id: 'script', value: 'script-src \'self\'', tone: 'amber' },
  { value: '; ' },
  { id: 'file', value: 'style-src \'self\'', tone: 'blue' },
  { value: ' ' },
  { id: 'element', value: '\'nonce-R4nd0m\'', tone: 'violet' },
  { value: '; ' },
  { id: 'program', value: 'connect-src \'self\'', tone: 'amber' }
] as const

/** What each mode puts in a page, by the part of the policy that admits it. */
export const policyModes = [
  { name: 'static', needs: ['file'] },
  { name: 'prerender', needs: ['file', 'element'] },
  { name: 'backfill', needs: ['script', 'file', 'program'] },
  { name: 'progressive', needs: ['script', 'file', 'element', 'program'] },
  { name: 'runtime', needs: ['script', 'file', 'element', 'program'] }
] as const

export const securityIllustration = {
  title: 'The part of the policy each mode needs',
  alt: 'A Content Security Policy with four parts. Below it, static mode needs only style-src \'self\' for its stylesheet file; prerender also needs the nonce; backfill also needs script-src and connect-src; progressive and runtime need all four.',
  caption: 'Every mode loads stylesheet files. A nonce is for the style element, and a script and a connection are for the engine in the browser.',
  labels: { policy: 'Content-Security-Policy', script: 'Engine script', file: 'Stylesheet file', element: 'Style element', program: 'Engine data' },
  description: [
    { title: 'Stylesheet file, style-src \'self\'', text: 'Every mode loads the CSS of your build from a file. Static mode needs nothing else.' },
    { title: 'Style element, the nonce', text: 'Prerender and progressive mode put the CSS of a page in style#master-css. Runtime mode creates that element in the browser.' },
    { title: 'Engine script, script-src \'self\'', text: 'Backfill, progressive and runtime mode load a script from your own origin.' },
    { title: 'Engine data, connect-src \'self\'', text: 'The same three fetch the runtime program. Progressive mode also loads the hydration manifest of the page.' }
  ]
} as const
