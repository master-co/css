import { releaseTheme } from './examples'

/** One text source for the article's figures and its portable/search equivalents. */
export const releaseFigures = {
  anatomy: {
    title: 'One class, one precise condition',
    alt: 'The class fg-blue-70:hover@sm has three parts. Three nested frames show what each one becomes: @sm is the outer media condition (width >= 52.125rem), :hover the selector inside it, and fg-blue-70 the declaration color: var(--color-blue-70) inside both.',
    caption: 'The class keeps the value, selector and condition together. The browser applies the innermost line when both frames around it match.',
    words: { condition: 'Condition', state: 'State', value: 'Value' },
    description: ['fg-blue-70 selects color: var(--color-blue-70). :hover attaches the hover state to the element carrying the class.', '@sm uses the preset media condition (width >= 52.125rem). Both the query and hover state must match.']
  },
  tokens: {
    title: 'Shared tokens, two color schemes',
    alt: 'One definition, light-dark(#665442, #d7c2a6), leads to a light and a dark card. The accent text is brown on the light card and sand on the dark one. Hatching marks the same 1.5rem inset around the text of both.',
    caption: 'Both cards use the same markup. Native light-dark() selects the accent, and the hatching is the 1.5rem inset of p-story.',
    description: [`The stylesheet defines --color-brand as light-dark(${releaseTheme.light}, ${releaseTheme.dark}) and --spacing-story as ${releaseTheme.inset}.`, 'The two text-only panels use fg-brand and p-story. The light panel uses the first accent; the dark panel uses the second. Both keep identical text, layout and 1.5rem padding.']
  },
  layers: {
    title: 'A shared component, a local choice',
    alt: 'Two story links share the components rule padding-inline: 1rem. The second also has px-lg from the utilities layer, whose padding-inline: 1.5rem wins, so the hatched padding on its sides is wider.',
    caption: 'For normal declarations, the utilities layer takes precedence over components. The hatching marks the padding and is not part of the link.',
    description: ['The .story-link component defines 1rem horizontal padding in the components layer. Both links inherit its shape and typography.', 'The second link adds px-lg from the utilities layer. Its padding becomes 1.5rem on each side; the link text is unchanged.']
  },
  delivery: {
    title: 'The same authoring model, four delivery paths',
    alt: 'Four modes cross the build, the page and the browser. Static generates CSS from the source during the build and delivers a stylesheet. Prerender generates it from the HTML and delivers it in the page. Progressive does the same, and generates more in the browser when a new class appears. Runtime generates everything in the browser.',
    caption: 'A filled dot marks where Master CSS generates the rules, and a dashed one where it does so only when needed.',
    words: { build: 'Build', page: 'Page', browser: 'Browser', source: 'From the source', html: 'From the HTML', stylesheet: 'A stylesheet', inline: 'CSS in the HTML', dom: 'From the DOM', later: 'For new classes' },
    description: [
      'Static scans complete source classes at build time. The browser receives a CSS stylesheet without a Master CSS runtime.',
      'Prerender generates CSS from the rendered HTML and ships it with that HTML. The browser needs no Master CSS runtime.',
      'Runtime uses classes on connected DOM elements to generate CSS in the browser, including classes introduced later.',
      'Progressive delivers initial CSS from rendered HTML. With a valid stylesheet and page manifest, the default runtime loads its engine when an uncovered class appears.'
    ]
  },
  tools: {
    title: 'From conflict to safe fix',
    alt: 'In journal.html, lint underlines p-lg in the class list p-md p-lg and reports that p-md overrides it in the generated CSS. The fix preview shows the same line with only p-md.',
    words: { problem: '1 warning', fix: 'Fix preview' },
    caption: 'Generated CSS makes p-md the winner. The safe fix removes p-lg and preserves the result.',
    description: ['For <article class="p-md p-lg">Field notes</article>, the conflict diagnostic reports: Remove class "p-lg"; it is overridden by class "p-md" in generated CSS.', 'The safe fix produces <article class="p-md">Field notes</article>. The editor, lint tools and MCP consult the project’s resolved definitions; applying a preview also checks the source file hashes.']
  },
  mcp: {
    title: 'An agent asks, your project answers',
    alt: 'Three questions from an agent and the answers of the project. A manifest query for brand returns the token --color-brand with its two values. Inspecting p-story returns padding: var(--spacing-story). A fix preview of journal.html replaces p-md p-lg with p-md.',
    caption: 'The answers come from the project root you configure, over local stdio. These are the server’s own replies for the theme above, shortened to one line.',
    words: { asks: 'The agent asks', answers: 'Your project answers' },
    description: ['Codex, Claude Code, Cursor and Gemini CLI are alternative MCP clients. Configure the Master CSS server with the root of the project each client should inspect.', 'Master CSS MCP exposes manifest queries, generated CSS inspection, lint diagnostics and fix previews from the loaded project context.', 'Theme tokens, utilities and native CSS remain in the project. Applying a fix preview checks source hashes; the client controls tool permissions.']
  }
} as const

export type ReleaseFigureName = keyof typeof releaseFigures

export function releaseFigure(name: string, frontmatter: Record<string, any> = {}, locale = 'en') {
  if (!(name in releaseFigures)) throw new Error(`Unknown release figure: ${name}`)
  const source = releaseFigures[name as ReleaseFigureName]
  const words: Readonly<Record<string, string>> = 'words' in source ? source.words : {}
  if (locale === 'en') return { ...source, words }
  const figure: { title: string; alt: string; caption: string; description: string[]; words?: Record<string, string> } | undefined = frontmatter.figures?.[name]
  if (!figure || [figure.title, figure.alt, figure.caption].some(text => typeof text !== 'string' || !text.trim()) ||
    !Array.isArray(figure.description) || figure.description.length !== source.description.length ||
    figure.description.some(text => typeof text !== 'string' || !text.trim()) ||
    Object.keys(words).some(word => typeof figure.words?.[word] !== 'string' || !figure.words[word].trim())) {
    throw new Error(`Incomplete release figure: ${name} (${locale})`)
  }
  return { ...figure, words: figure.words ?? {} }
}

export function releaseFigureMarkdown(name: string, frontmatter: Record<string, unknown>, locale: string) {
  const figure = releaseFigure(name, frontmatter, locale)
  return `**${figure.title}**\n\n${figure.description.join('\n\n')}\n\n${figure.caption}`
}
