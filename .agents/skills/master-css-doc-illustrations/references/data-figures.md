# Data figures

A data figure shows measured values. It is HTML and SVG in the page, never a bitmap: its numbers can be selected, translated, read by a screen reader and exported. A drawing explains a relationship that no measurement shows. An article often needs both, and one does not replace the other.

## Choose the figure

| The passage says | Use |
| --- | --- |
| How a mechanism works, or what belongs where | A [drawing in the page](page-drawings.md) |
| One number that matters | A stat: label, value, and what it is without the feature |
| Sizes or amounts of a few named cases | Bars from zero, one row a case, the value at the end of its row |
| What the reader sees over time | A filmstrip: the real page at real moments, the same moments in both rows |
| How many of many | A field of dots with its scale in the caption |
| How a value changes with a size or a date | A line chart with an axis whose steps are equal |
| Which option fits which case | A table in the article, not a figure |
| Motion or an interaction that a still cannot show | A video or a working demo |
| Which cases have a result, and which do not | A matrix of the real result in each cell |

The [Master CSS 2.4 article](../../../../site/content/blog/master-css-v2-4/content.mdx) uses each of the first six, and the [Vite article](../../../../site/content/blog/vite-css-generation/content.mdx) the matrix. Copy its method, not its set of figures: a figure stays only when removing it would lose a point the text depends on.

## Take the numbers from a recorded measurement

- A script under `benchmarks/` measures the published release and writes a `snapshot.json` with its environment. `figures.ts` beside the article reads that snapshot. No value of a figure is typed by hand, in the figure, its caption or its table.
- Numbers in the article's sentences must equal the snapshot after rounding. Check them again whenever it is recorded anew.
- Measure what the sentence claims. State the workload, the count, the statistic, the browser with its version, and the machine when time depends on it. Put them in the caption, not in a footnote at the end of the article.
- Compare like with like: one machine, one session, the same page. Say what a size excludes.
- Show the case where the gain is small or absent beside the claim, as the 2.4 article does for WebKit. Do not leave it out because it weakens the figure.
- Do not repeat a measurement until it looks better. When a run is noisy, remove the cause or measure something steadier, then record every value again.

## Draw it

- Use one axis, and start bars at zero. Never use two scales in one plot.
- The subject takes strong ink and what it is compared with takes a muted one. Add an accent only for a meaning the figure needs, and never let hue alone carry it. Text keeps text tokens.
- Label the marks directly. A legend is for marks that cannot hold a label. Remove grid lines, ticks and borders that no reader uses to read a value.
- Bars stay thin and keep the same height across a figure. Space, not a frame, parts the groups.
- Use the library first: Master UI `stat`, `chart` and `table`, and `BenchmarkBarRows`. The article's own geometry goes in `site/styles/blog-figures.css` with theme tokens.
- The figure works without a script. A script may add a readout to a chart that is already in the HTML.
- Check it at 390, 768 and 1440px in both themes, and in WebKit as well as Chromium. A label wraps; it is never cut off, and the page never scrolls sideways.
- Do not repeat marks with an SVG `<pattern>`: WebKit rounds its tile to whole pixels, so a scaled field drifts and loses its last column. Draw rows of dots as round-capped dashes.

## Say it in words

Every data figure has a title that names what is measured, a hidden `alt` that states what the figure shows, a caption with the conditions, and a **Data table** disclosure with the same numbers. Author all of its words in `words`, so that a translation supplies them in the frontmatter as `BlogData:<id>`. `drawnFigureCopy()` rejects a translation that lacks one.

`dataFigureMarkdown()` writes the same title, statement, table and caption to the article's Markdown and to `llms.txt`. A new component needs an adapter in `site/utils/blog-content.ts`; the export fails without one.

Keep figure code in `site/utils/data-figure.ts` or beside the article. `site/utils/figure-copy.ts` belongs to every guide illustration, so a change there makes the reviews of all their translations stale.
