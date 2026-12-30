# Learn CSS delivery review

The production rehearsal adds 2,406 static documents. The directory, six
dedicated lessons and 394 experiments share eight CSS contracts across six
locales. The inventory grows from 466 to 2,872 HTML routes, from 58 to 66
contracts and from 527 to 577 exact CSS segments. The project manifest,
semantic baseline and public baseline match.

## Existing documents

Of the original 466 pages, 112 have byte-identical CSS contracts and 120
reorder rules at the same byte count. The remaining 234 (39 route identities)
gain one stylesheet request, 25 uncompressed bytes, 325 gzip bytes and 217
Brotli bytes. Depth, inline bytes, class names, hydration data and resource
order are unchanged. The dedicated lessons use code tabs and copying without
an iframe. The bundler separates copy styles from browser window styles so
these pages can omit the unused browser frame.

Compared each of the 39 changed contracts as ordered PostCSS nodes by layer
and then as rule multisets including duplicates. The same rules remain in
each layer. In 20 contracts the components.site layer also changes order.
Colors moves comparison rules relative to copy and catalog controls. Reference
moves its table rules relative to demo stage rules. The selector groups retain
their internal order. Chromium and WebKit passed the release checks including
material and example composition. Each of the 482 route budgets uses measured
totals. All unchanged routes keep their existing ceilings.

## New documents

| Route | Files | Depth | Inline bytes | Gzip | Brotli |
| --- | ---: | ---: | ---: | ---: | ---: |
| /learn-css | 20 | 1 | 1883 | 38973 | 33528 |
| 394 experiments | 26 | 1 | 1802 | 46777 | 40171 |
| /learn-css/auto-fit | 25 | 1 | 2483 | 43296 | 37128 |
| /learn-css/gap | 25 | 1 | 2449 | 43312 | 37146 |
| /learn-css/overflow | 25 | 1 | 2945 | 43425 | 37237 |
| /learn-css/position | 25 | 1 | 2565 | 43356 | 37185 |
| /learn-css/sticky | 25 | 1 | 2381 | 43283 | 37121 |
| /learn-css/z-index | 25 | 1 | 2592 | 43358 | 37186 |

Chromium and WebKit each passed ten checks in `learn-css.e2e.mjs`. The
dedicated lessons compare native and preset geometry, operate both states
by keyboard at 1280px and 390px, and retain both programs and the generated
stylesheet with scripts disabled. At 304px the grid changes from three 96px
tracks to two 148px tracks and a collapsed track. The wrapping flex example
exchanges B and C while retaining its 24px and 8px gaps. The sticky panel is
keyboard focusable.

For each experiment, the article's CSS, sample HTML, selector and values in
`learn/collections.ts` and its imported fixtures define the reference and
intended change. `learn-experiments.e2e.mjs` compares computed values and
subject rectangles in the native and compiled programs. All 394 passed in
Chromium. WebKit supported 393 and matched all 393. Its unsupported
`box-decoration-break` value triggers the capability message. Firefox
startup failed locally before navigation with a missing profile folder.

Review corrected the two swapped margin labels, the vertical padding
direction, font-dependent specimens and fragment navigation inside srcdoc.
The anchor regression test measures 0px then 32px of clearance after keyboard
activation. Both engines retain the article URL. Font feature differences
remain dependent on the installed typeface.
