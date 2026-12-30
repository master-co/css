# Master CSS 2.0

Published on 2026-11-09, first at master.co and now at `/blog/master-css-v2`, with
translations at `/tw`, `/cn`, `/ja` and `/ko`. Technical claims were checked against Master CSS
2.1.0, whose `_` value and query spaces the article explains; the page-size
comparison remains a v2.0.0 measurement and says so.

The `cover` metadata renders the gold 2.0 artwork below the byline and uses its
PNG version for Open Graph and Twitter. The covers and the article photographs
are served from `site/public/images/blog/v2`; the figures and their
sources stay in `site/assets/images/release-v2`.

`content-export.ts` (`articleContent(siteRoot, locale)`) writes each release
component as portable text for the Markdown export and search; `blogContent`
uses it for this article. Localized frontmatter owns captions, accessible
descriptions and demo instructions. The illustrations and executable examples
share the English source assets, including the sample journal content.
`examples.test.ts` compiles every displayed example with the workspace toolchain.

## Evidence

- Keep the palette's original unlabeled color grid. The rendering-mode section
  uses short paragraphs and its illustration; reserve tables for syntax,
  directives, reuse choices and lint rules.
- Authored disclosures use the shared prose rhythm: space after the summary,
  between tables and paragraphs, and before the closing rule. Component
  disclosures retain their own layout.

- `examples.ts` and `examples.test.ts` compile the displayed numeric functions,
  named media/container queries and mixin wrappers with the workspace toolchain.
- `benchmark-snapshot.json` records six published pages from the November 4
  `docs-page-css-size` snapshot, with its immutable source URL, timestamp and
  SHA-256. The Master CSS row uses the v2.0.0 site build from
  [CI run 42084051803](https://github.com/master-co/css/actions/runs/42084051803).
  The release manifest verifies `site/out/guide.html` and its 17 linked stylesheets.
  The collector sums their raw bytes and the bodies of the three inline `style`
  tags, and uses Node's default Brotli settings on each body separately. The
  release guide totals 110,404 raw bytes and 24,506 Brotli bytes; `style#master-css`
  accounts for 833 raw bytes. `benchmarks.ts` supplies both the chart and portable
  table. The sample compares recorded pages; it does not measure framework size or speed.
- The product repository owns the semantics: `site/content/guide/directives/contract.mdx`,
  `packages/compiler/tests/css-first-authoring.test.ts`,
  `packages/vscode/src/extension.min.ts` (active semantic tokens), and
  `packages/mcp/src/server.ts` (local stdio and workspace tools).
- MCP client support is linked to each client's official documentation in the
  article. These links establish transport compatibility, not an end-to-end
  certification of every client. The illustration and caption preserve that scope.
- `ReleaseHighlight.astro` uses the real project highlighter's semantic spans.
  Pointer and keyboard focus reveal colors in the web specimen; touch keeps them
  visible. It explicitly distinguishes this interaction from VS Code's cursor.
- `ReleasePalette.astro` shows seventeen preset hue families in columns, with
  eleven shades descending from light to dark. `palette.ts`
  reads the preset manifest and supplies the same values to the portable export;
  the browser paints OKLCH directly rather than flattening the swatches to sRGB PNGs.
- The page-size comparison uses each brand's color and logo, with Master gold
  400 and 300 from the Master brand palette. The standard tray owns the heading and
  caption; its inset stage contains the view selector and aligned chart rows.
- MCP marks and their provenance live in the illustration source's `brands/`
  folder. Both image themes retain the same client and project relationships.
