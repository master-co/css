# Homepage hero without its announcement badge: site CSS review

The reviewed build is the main checkout at `c7826c3c1` (Master UI 2.4.0 and
`@master/internal-site` 0.3.10) with the Master CSS 2.2.0 commits and the
homepage edit, built with `bun run --filter site build`. The native binding,
Wasm and package dist were built from the 2.2.0 compiler, engine and lexer
sources; the base's only crate change since then (`mastercss-source` template
expressions) leaves this site's output unchanged, as the equal segments below
show.

## Exact contract and change

The previous snapshot (approved by `css-contract-qa-2026-12-11-ui-2.4.0.md`)
records 466 routes, 58 contracts and 529 exact segments. The new snapshot
records the same routes and contracts and 530 segments. The project manifest,
semantic and public baselines are equal.

One segment was added and none changed or were removed:

```css
.mt\(0\){margin-top:calc(0 * 1px)}
```

The homepage hero no longer shows the "New: An MCP server for your AI agents"
badge, and the five localized dictionaries drop its copy. Its rules live in the
shared hero stylesheet of `@master/internal-site`, which the page still
imports, so removing the markup leaves every stylesheet unchanged. The title
used to sit below the badge with the shared hero's top margin, including the
short-viewport margin that 0.3.10 adds. It now opens the hero body, and `mt(0)`
drops that margin so the title and actions stay centered in the hero.

The segment is delivered only by `/`, `/tw`, `/ja`, `/ko`, `/cn` and `/th`,
which share one contract. Its delivered CSS grows from 302015 to 302049 bytes;
its hydration, resource order and class names are unchanged. No other route
changed, so the compiler changes in this release leave the site's CSS byte for
byte the same.

## Delivery budget

`test:style-delivery` measures the six homepage routes at 61437 gzip, 50924
Brotli and 11362 inline bytes, which is 7, 7 and 34 bytes over the previous
ceilings. `tests/style-delivery.budget.json` records these exact values.

## Rendering

Measured on the built site with no badge in the page and the title's top margin
at 0px:

- `/` at 1280×720: the hero body spans 220–540px within its 96–664px padding
  box.
- `/th` at 375×812: it spans 178–634px within 128–684px.

In both cases the content stays centered, with no horizontal overflow.
