import { readFileSync } from 'node:fs'

const packageJSON = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version?: string }
export const MASTER_CSS_VERSION = packageJSON.version || 'rc'

export const MASTER_CSS_PACKAGES = {
  css: '@master/css',
  runtime: '@master/css-runtime',
  preset: '@master/css-preset',
  cli: '@master/css-cli',
  vite: '@master/css-vite',
  next: '@master/css-next',
  nuxt: '@master/css-nuxt',
  astro: '@master/css-astro',
  svelte: '@master/css-svelte',
  svelteAddon: '@master/css-svelte-addon',
  webpack: '@master/css-webpack',
  eslintConfig: '@master/eslint-config-css',
  mcp: '@master/css-mcp'
} as const

export const CANONICAL_ESLINT_CONFIG = `import masterCSS from '@master/eslint-config-css'

export default masterCSS
`

export const AGENT_RULES_BLOCK = `## Master CSS

Master CSS class names are not Tailwind's. A wrong name generates no CSS and no build reports it.

- Write the name, then :state, then @condition: bg-blue-60:hover, grid-cols(3)@md. Not hover:bg-blue-500 or md:flex.
- Use named utilities such as flex, items-center and w-full, project tokens such as p-md, r-lg and fg-gray-50, pixels without a unit such as p(16), and any other declaration in parentheses such as (gap:1rem) or (border:1px_solid_red). Not p-4, rounded-lg, w(50%) or w-[50%].
- Text color is fg-*, text size is text-*. Colors run from 0 (lightest) to 100. Breakpoints and tokens belong to this project: query the active manifest rather than guessing values.
- After editing, lint the changed files with mastercss_lint_content, or with master-css lint from @master/css-cli. Fix the diagnostics and every entry of unrecognizedClasses that has suggestions.
- Use the official master-css skill for UI work. Install it for your chosen agent with: npx skills add master-co/css --skill master-css.
- Use the Master CSS MCP server with project context when available. A manifest load failure is an error, never permission to switch to the preset.
- Match documentation to the installed Master CSS version; the current documentation is https://css.master.co. Do not invent APIs, directives or package names.
- Prefer existing @theme tokens, and native CSS in @layer defaults or @layer components for shared styles. Use @utility for on-demand classes and @mixin for CSS reuse; classes use @apply(--name(...)).
- mastercss_suggest_classes proposes classes for isolated CSS declarations. Preserve its remainingCss and review cascade changes.
- Write complete class names in source, and set CSS variables for dynamic values. Enable native pruning only when intended.
- Distinguish matching, CSS value validity and browser support; preserve unknown native CSS and report known invalid values.
- Preserve semantic HTML, accessibility attributes and behavior.
`
