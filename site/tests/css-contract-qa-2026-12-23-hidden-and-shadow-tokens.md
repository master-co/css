# Hidden-until-found base rule and shadow-root tokens: site CSS review

The reviewed build is branch `fix/deep-audit` on top of `62a7408ae`, built in
its worktree from the native binding, Wasm and package `dist` of the same
sources. No build of `main` was made for this review; instead, every route of
the new snapshot was compared with the approved one, and each difference below
is attributed.

## Exact contract and change

The previous snapshot SHA256 is
`399793f47405ae0bcba20f8ca4a22f812895153b5cb1298946fcb5da5a7510f9`
(approved by `css-contract-qa-2026-12-19-theme-tokens.md`): 466 routes, 58
contracts and 519 exact segments. The new snapshot records the same routes,
contracts and number of segments; two segments are replaced. Every route keeps
its hydration manifest, resource order and class names, and the project
manifest, semantic and public baselines are equal.

All 466 routes deliver one changed base rule, 36 bytes longer:

```css
/* before */ [hidden]{display:none}
/* after  */ [hidden]:where(:not([hidden=until-found i])){display:none}
```

The browser hides `hidden="until-found"` content with `content-visibility` so
that find-in-page and fragment links can reveal it. `display: none` from the
preset's base layer took that away. `:where()` keeps the specificity of the
rule. For 460 routes this is the only difference.

The six homepage editions share one contract that also delivers `--shadow-sm`
in its generated `theme.tokens` block, 321 bytes longer. The page's `shadow-sm`
utility uses the token, and until now the only definition was the one inside
the `<template shadowrootmode>` of the delivery preview. The renderer used to
read such styles as if they applied to the document and left the token out;
styles of a shadow root, a template or `<noscript>` do not reach the document.

## Rendering

No site source uses `hidden="until-found"`, so the base rule changes no page.
`packages/preset/e2e/base.test.ts` covers both forms of `hidden` in Chromium,
Firefox and WebKit. On the homepage the only element with `shadow-sm` is inside
that shadow root, which defines the token itself, so it renders as before.

## Delivery budget

`test:style-delivery` measures 80 budget routes 25 gzip and 22 to 27 Brotli
bytes above their ceilings, and `/` 107 gzip, 104 Brotli and 321 inline bytes.
Files and import depth are unchanged. `tests/style-delivery.budget.json`
records these exact values.
