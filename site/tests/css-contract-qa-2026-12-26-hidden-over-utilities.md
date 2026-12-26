# Hidden elements under display utilities: site CSS review

The reviewed build is `main` at `4bf3bd9c3` with the two rules below added to
the preset's `base.css`, built in its own worktree from the packages of the
same sources.

## Exact contract and change

The previous snapshot SHA256 is
`e421131ef625ae5b013277d8057dae92800fca745d0b50d3a27c4b6345bd93d5`
(approved by `css-contract-qa-2026-12-25-ui-2.5.4.md`): 466 routes, 58
contracts and 525 exact segments. The new snapshot records the same routes and
contracts with 527 segments. Every route changes in the same way and by 205
bytes; its hydration manifest, resource order and class names are equal, and so
are the project manifest and the semantic and public baselines.

```css
/* before */ @layer components,utilities;
/* after  */ @layer components;
@layer utilities{
[hidden]:where(:not([hidden=until-found i])):not(#_){display:revert-layer}
[hidden]:where(:not([hidden=until-found i])):where([class~=hidden],[class^=hidden],[class*=\ hidden]):not(#_){display:none}
}
```

The minifier drops `utilities` from the statement because its block now follows
directly. The order of the layers is the same.

A display utility used to show an element that has the `hidden` attribute,
since `utilities` comes after the `[hidden]` rule of `base`. The first rule
rolls the display of `utilities` back to the layers before it. The second keeps
the `hidden` utility working beside the attribute on a component that sets a
display of its own.

`display: none !important` in `base` was considered and not taken. An important
declaration of the first layers also outranks the `[hidden]` rules of
components, which this site and Master UI use to keep the place of a hidden
part and to print hidden panels.

## Rendering

The 81 English routes were opened in Chromium and WebKit, on screen and in
print, and the display of every `[hidden]` element was read with the two rules
and without them. None of the 36 readings per engine differs. The rules that
show a hidden element on purpose still do: the play button of the homepage's
delivery figure keeps its place, and 13 readings of code tabs and segments show
their panels in print.

`packages/preset/e2e/base.test.ts` holds the cascade itself: utilities with
conditions and selectors, components with and without a `[hidden]` rule, the
`hidden` utility, important utilities, inline styles and `until-found`.

## Delivery budget

`test:style-delivery` measures the 81 budgeted routes 45 gzip and 13 Brotli
bytes above their ceilings. Files, import depth and inline CSS are unchanged.
`tests/style-delivery.budget.json` records these exact values.
