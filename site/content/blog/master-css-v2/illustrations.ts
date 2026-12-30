import { releaseTheme } from './examples'

/** One text source for the article's figures and its portable/search equivalents. */
export const releaseFigures = {
  fieldwork: {
    title: 'An idea, given a place on the web',
    alt: 'Fieldwork, an illustrative editorial interface with a main photographic story, two sidebar stories and issue metadata, rendered with Master CSS.',
    caption: 'Fieldwork is an illustrative interface built for this article. It combines Master CSS utilities with native component styles; its accent and story spacing are project tokens. The interior photography was generated for this example.',
    description: ['A journal header and white-oak interior photograph introduce the lead story, “The everyday, considered.” The sidebar includes “Room to make something.”', 'The lead story and sidebar use p-story. Their labels use fg-brand. The same markup and shared definitions produce both theme variants.']
  },
  anatomy: {
    title: 'One class, one precise condition',
    alt: 'The intact class fg-blue-70:hover@sm is divided into its color token, hover selector and media condition, followed by its generated CSS.',
    caption: 'The class keeps the value, selector and condition together. The browser evaluates the generated selector and media query.',
    description: ['fg-blue-70 selects color: var(--color-blue-70). :hover attaches the hover state to the element carrying the class.', '@sm uses the preset media condition (width >= 52.125rem). Both the query and hover state must match.']
  },
  tokens: {
    title: 'Shared tokens, two color schemes',
    alt: 'One theme definition feeds matching light and dark text-only panels. Their accent text changes color while both retain the same measured content inset.',
    caption: 'Both cards use the same markup. Native light-dark() selects the accent value; the inspection rulers show the same 1.5rem content inset from p-story.',
    description: [`The stylesheet defines --color-brand as light-dark(${releaseTheme.light}, ${releaseTheme.dark}) and --spacing-story as ${releaseTheme.inset}.`, 'The two text-only panels use fg-brand and p-story. The light panel uses the first accent; the dark panel uses the second. Both keep identical text, layout and 1.5rem padding.']
  },
  layers: {
    title: 'A shared component, a local choice',
    alt: 'Two matching story links share a component rule. The second adds px-lg and visibly grows from 1rem to 1.5rem of padding on each side.',
    caption: 'For normal declarations in these layers, utilities take precedence over components. Blue bands are padding inspection guides, not the component’s background.',
    description: ['The .story-link component defines 1rem horizontal padding in the components layer. Both links inherit its shape and typography.', 'The second link adds px-lg from the utilities layer. Its padding becomes 1.5rem on each side; the link text is unchanged.']
  },
  delivery: {
    title: 'The same authoring model, four delivery paths',
    alt: 'Four independent paths compare source scanning, CSS delivered in HTML, browser generation, and initial CSS with a conditional runtime handoff.',
    caption: 'Each path is a separate choice. Progressive delivery can defer the engine when hydration data is valid.',
    description: [
      'Static scans complete source classes at build time. The browser receives a CSS stylesheet without a Master CSS runtime.',
      'Prerender generates CSS from the rendered HTML and ships it with that HTML. The browser needs no Master CSS runtime.',
      'Runtime uses classes on connected DOM elements to generate CSS in the browser, including classes introduced later.',
      'Progressive delivers initial CSS from rendered HTML. With a valid stylesheet and page manifest, the default runtime loads its engine when an uncovered class appears.'
    ]
  },
  tools: {
    title: 'From conflict to safe fix',
    alt: 'An editor view marks p-lg as overridden in a class list containing p-md p-lg. A fix preview removes p-lg and leaves p-md. Editor, lint and MCP labels share the same project context.',
    caption: 'Generated CSS makes p-md the winner. The safe fix removes p-lg and preserves the result.',
    description: ['For <article class="p-md p-lg">Field notes</article>, the conflict diagnostic reports: Remove class "p-lg"; it is overridden by class "p-md" in generated CSS.', 'The safe fix produces <article class="p-md">Field notes</article>. The editor, lint tools and MCP consult the project’s resolved definitions; applying a preview also checks the source file hashes.']
  },
  mcp: {
    title: 'Your project vocabulary, across AI tools',
    alt: 'Codex, Claude Code, Cursor and Gemini CLI connect through local MCP to Master CSS project inspection, linting and fix previews.',
    caption: 'Connect your AI client over local stdio. The server reads the project root you configure.',
    description: ['Codex, Claude Code, Cursor and Gemini CLI are alternative MCP clients. Configure the Master CSS server with the root of the project each client should inspect.', 'Master CSS MCP exposes manifest queries, generated CSS inspection, lint diagnostics and fix previews from the loaded project context.', 'Theme tokens, utilities and native CSS remain in the project. Applying a fix preview checks source hashes; the client controls tool permissions.']
  }
} as const

export type ReleaseFigureName = keyof typeof releaseFigures

export function releaseFigure(name: string, frontmatter: Record<string, any> = {}, locale = 'en') {
  if (!(name in releaseFigures)) throw new Error(`Unknown release figure: ${name}`)
  const source = releaseFigures[name as ReleaseFigureName]
  if (locale === 'en') return source
  const figure: { title: string; alt: string; caption: string; description: string[] } | undefined = frontmatter.figures?.[name]
  if (!figure || [figure.title, figure.alt, figure.caption].some(text => typeof text !== 'string' || !text.trim()) ||
    !Array.isArray(figure.description) || figure.description.length !== source.description.length ||
    figure.description.some(text => typeof text !== 'string' || !text.trim())) {
    throw new Error(`Incomplete release figure: ${name} (${locale})`)
  }
  return figure
}

export function releaseFigureMarkdown(name: string, frontmatter: Record<string, unknown>, locale: string) {
  const figure = releaseFigure(name, frontmatter, locale)
  return `**${figure.title}**\n\n${figure.description.join('\n\n')}\n\n${figure.caption}`
}
