# Drawings in the page

A Blog drawing is part of the article's HTML. Words, class names and code are text; lines, marks and shapes are SVG. Nothing is exported as a bitmap. A reader can select the code, a translation covers every word, search engines and assistants read the same content, the theme changes it without a second file, and it stays sharp at any size.

Guide and Reference figures still use the scene renderer in [production and validation](production-and-validation.md). Redraw one here only as a change of its own, with its translations.

## Decide what to draw

- Draw the real object of the article: its class string, its rule, its component, a reply its tool gave. Take it from the article's own `examples` or `illustrations.ts`, never from a second copy. A box with a label is the last choice.
- One drawing makes one point. If two sentences are needed to say what it shows, it is two drawings or a paragraph.
- Let the geometry carry the point. The 2.0 article nests a declaration inside its state and its condition because both must match. The 2.2 article draws containers to scale against the width they are tested for. The 2.3 article stops each name's line where its CSS is found.
- Give one relationship one ink. Everything else stays in text and line roles. A second ink needs a second relationship. Labels, position or line style say the same thing without color.
- Leave out decoration: no gradient, glow, icon or shadow that the interface around it would not have. Space parts groups before a line does, and a line before a box.

## Draw sizes as a blueprint

When the point is a size, an inset, a threshold or an alignment, draw it the way a technical drawing does. `<Drawing blueprint>` sets the scene on a fine grid that fades toward the edges, and gives the measuring marks one blue.

- `Dimension` is a line with a tick at each end and its value. Give it the measured width in CSS, from the same value the object uses, so that the line cannot disagree with it.
- `drawn-hatch` marks space that is padding. A dashed line in the measuring blue is a threshold or a guide: a box one pixel wide with `background: var(--drawn-guide)`, because WebKit loses the dashes of a tall dashed border. A dashed outline is something absent.
- What is measured keeps its own colors and stays the strongest thing in the scene. Measure only what the text discusses: one dimension for each value, none for decoration.
- A drawing of a sequence, a lookup or a reply is not a blueprint. A grid behind it would promise a scale it does not have.

## Build it

| Part | Where |
| --- | --- |
| Frame, `alt`, caption and text description | `site/content/blog/components/drawing/Drawing.astro` |
| Code in the article's own syntax colors, with an optional underlined problem | `Code.astro` |
| A file with a name and a note | `Artifact.astro` |
| A line from one part to another that turns once | `Lead.astro` |
| A track across the cells of a row, with a stop in each | `Stop.astro` |
| A measured length with its value | `Dimension.astro` |
| Shared type, inks, strings with bracketed parts | `site/styles/blog-drawings.css` |

- The article's `components/BlogIllustration.astro` holds its scenes and their own layout, in a `<style>` whose rules are in `@layer components.site`. A scene used once needs no shared component.
- Lay out with grid and flex. The scene is a size container: use `@container`, never `@media`, to rearrange it. On a phone the scene changes its arrangement; it never shrinks as a picture.
- Text in a scene is at least 0.75rem, and code that must stay on one line may go down to 0.6rem on a phone. Size a long string with `min(1rem, 100cqi / n)`, where `n` is its length times 0.6.
- Attach a line to a character of a monospaced string by counting: one character is 0.6 of its font size. Never measure in a script.
- Draw a line in percent and its corners in pixels, as `Lead` does, so that corners keep their radius at every width.
- Use `--ui-*` roles, which follow the theme. A `--color-*` token that no other page reads joins the theme every page downloads, so write that color as a value and test it against the compiler. A specimen that must show a scheme sets `color-scheme` on itself and uses `light-dark()`.
- A drawing needs no script.

## Say it in words

`illustrations.ts` owns the title, `alt`, caption, description and `words`: every word inside the scene that is not code. A translation supplies all of them in its frontmatter as `BlogIllustration:<id>`, and `drawnFigureCopy()` rejects one that lacks a word. Leave room for a longer language: labels wrap, and no label has a fixed width.

The scene is one image to assistive technology, with the `alt` as its name, so the `alt` states what the scene shows in full sentences. The description under it carries conditions. `blogContent()` writes the same title, description and caption to Markdown and `llms.txt`.

## Check it

- Compile or run what the scene shows, and assert it in `site/scripts/blog-examples.test.ts` or the article's own test: the rules, the class lists, the lint message, the reply.
- Look at it at 320, 390, 768 and 1440px, in both themes, in the longest translation, and in WebKit as well as Chromium. Nothing is cut off, no line ends beside its target, and the page never scrolls sideways.
- Read it once without color and once without labels. The point should survive the first, and the shape of it the second.
