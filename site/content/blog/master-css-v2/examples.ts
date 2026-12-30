import { leadStory, publication } from './stories'

/** Public, reproducible examples shared by the article, artwork and verification. */
export const releaseTheme = { light: '#665442', dark: '#d7c2a6', inset: '1.5rem' } as const

export const themeSource = `@theme {
  --color-brand: light-dark(${releaseTheme.light}, ${releaseTheme.dark});
  --spacing-story: ${releaseTheme.inset};
}
`

export const themeMarkup = `<article class="max-w-sm mx-auto overflow-hidden r-lg bg-surface-raised shadow-sm">
  <div class="grid gap-sm p-story">
    <p class="m(0) text-xs fg-brand">${publication.name} / Issue ${publication.issue}</p>
    <h2 class="m(0) text-2xl font-regular fg-text-strong">${leadStory.title}</h2>
    <p class="m(0) text-sm fg-text-muted">A field note on slowing down, looking closer, and finding a little more in the spaces we inhabit.</p>
    <details class="text-sm">
      <summary class="(cursor:pointer) fg-brand py-xs">Read the field note</summary>
      <p class="m(0) pt-sm fg-text-body">${leadStory.paragraphs[0]} ${leadStory.paragraphs[2]}</p>
    </details>
  </div>
</article>`

export const componentSource = `@layer components {
  .story-link {
    display: inline-flex;
    padding-inline: 1rem;
    padding-block: 0.5rem;
    border-radius: 0.375rem;
    background-color: var(--color-surface-raised);
    color: var(--color-text-body);
    text-decoration: none;
  }
}`

export const componentMarkup = `<a class="story-link" href="/journal">Read the journal</a>
<a class="story-link px-lg" href="/journal">Read the journal</a>`

export const anatomyClass = 'fg-blue-70:hover@sm'
export const lintBefore = '<article class="p-md p-lg">Field notes</article>'
export const lintFlaw = 'p-lg'
export const lintMessage = 'Remove class "p-lg"; it is overridden by class "p-md" in generated CSS.'
export const lintAfter = '<article class="p-md">Field notes</article>'

export const syntaxClasses = ['m(0)', 'p(16)', 'grow(1)', 'grid-cols(3)', '(aspect-ratio:4/3)', 'fg-blue-60/.5', '-mt-sm', 'p-md!', 'fg-blue-60:hover>a', 'fg-blue-60_a', 'grid@supports(display:grid)', '(opacity:0)@starting-style']

export const conditionsSource = `@custom-media --reading (width >= 60rem);
@custom-container --story-wide (width >= 28rem);`
export const conditionsMarkup = `<section class="container-inline (container-name:story)">
  <article class="grid gap-md p-md p-lg@reading grid-cols(2)@container(story_--story-wide)">
    <h2 class="m(0)">A layout that knows its space</h2>
    <p class="m(0)">Two columns when this container has room.</p>
  </article>
</section>`

export const reuseSource = `@mixin --action-row {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-xs);
}

@utility action-row {
  @apply --action-row;
}

@mixin --hocus {
  &:is(:hover, :focus-visible) { @contents; }
}

@layer components {
  .story-action { @apply --action-row; }
}`
export const reuseMarkup = `<a class="story-action underline@apply(--hocus)" href="/journal">Read a story</a>
<a class="action-row underline@apply(--hocus)" href="/archive">Browse the archive</a>`
