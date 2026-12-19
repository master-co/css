# Theme token sublayer site CSS review

The reviewed build is branch `fix/ui-upstream` at `fbeb4240b`, built in its
worktree after `bun install --frozen-lockfile`. No build of `main` was made for
this review; instead, every contract of the new snapshot was compared with the
approved one, and each difference below is attributed.

## Exact contract and change

The previous snapshot SHA256 is
`75241730597ec4c8a159a292ca3ecbc412f44377ce2ef1fef5eb3c1ca187a7e5`
(approved by `css-contract-qa-2026-12-15-hero-badge.md`): 466 routes, 58
contracts and 530 exact segments. The new snapshot records the same routes and
contracts and 519 segments. Every route keeps its contract's hydration
manifest, resource order and class names, and the project manifest, semantic
and public baselines are equal.

The cause is `da97da4e9` Fix(CSS): generated tokens are emitted as
`@layer theme.tokens{:root,:host{…}}` instead of `@layer theme{:root,:host{…}}`.
For each of the 58 contracts, splitting the delivered CSS into its theme
declarations and all other rules shows:

- the custom properties declared in `theme` and `theme.tokens` together are
  the same declarations, with the same counts, as those of `theme` before;
- every other rule is byte for byte the same, in the same order.

The minifier still merges the token blocks of each delivered stylesheet into
one `theme.tokens` block, so segments are cut at different places: 37 are gone
and 26 are new. Delivered CSS grows by 1,638 bytes across the 58 contracts
(13,132 bytes summed over routes). The below-width ordering (`1ffc47bfd`) and
the package export resolution (`e82d7b6d8`) on the same branch change nothing in
the site's CSS.

## Rendering

Seven variables are declared both as tokens and natively in the `theme` layer
of the same route: Master UI's `theme.css` overrides `--color-line-hair`,
`--color-line-contour`, `--color-line-divider`, `--color-line-strong`,
`--color-line-mark`, `--color-text-muted` and `--color-text-disabled` inside
`@media (prefers-contrast: more)`. The token rule used to follow that override
in the same layer and replaced it, so these high-contrast values never applied.
They now do.

Measured on the built site in Chromium, on `/`, `/guide/installation`,
`/reference` and `/th/guide/theme`: without a contrast preference the root
keeps the token values (for example `--color-text-muted` light
`oklch(48.6% .003 265)`, `--color-line-divider` light
`oklch(22% .002 265/.12)`); with `prefers-contrast: more` it takes the overrides
(`oklch(38% .003 265)` and `oklch(22% .002 265/.28)`). No other variable is
declared both ways, so nothing else renders differently.

## Delivery budget

`test:style-delivery` measures all 81 budget routes above their ceilings: by 18
to 28 gzip, up to 37 Brotli and 7 to 14 inline bytes, the extra `.tokens` of
each token block. Files and import depth are unchanged.
`tests/style-delivery.budget.json` records these exact values.
