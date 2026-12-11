# Master UI 2.4.0 and shared site 0.3.10 site CSS review

The reviewed build is `main` at `1b38848c4` with `@master/ui` raised from 2.3.0
to 2.4.0 and `@master/internal-site` from 0.3.9 to 0.3.10. Nothing else in the
checkout changed, so every change below comes from the two releases.

## Exact contract and changes

The previous snapshot SHA256 is
`0956ce11236fad2162cc615b242684f0eaf8f573d4b8bfe85d4b5043c4ec425f`
(approved by `css-contract-qa-2026-12-10-thai-edition.md`): 466 routes, 58
contracts and 520 exact segments. The new snapshot records the same 466 routes
in the same 58 groups with 529 segments. No route was added or removed, and the
semantic and public baselines are equal. Seventeen segments were replaced by a
new version of the same stylesheet, nine at-rules were added, and no segment
was dropped.

The project manifest grows from 570525 to 591661 bytes. Master UI 2.4.0's
theme adds `--contour-width` (.5px), the width every half-pixel contour and
shadow token now reads, and a `--scope` mixin that re-declares the derived
tokens where a scope changes a base one; the existing mixins read the contour
width, `--on-ink` sets the quiet-button ink, and `--anchored` gains the
`--anchored-room` fallback. Nothing was removed, and no utility changed.

Every role a stylesheet now reads instead of a length has the length it
replaces (`--font-size-micro` .6875rem, caption .75rem, meta .78125rem,
secondary .8125rem, body .875rem), and `--font-family-title` and
`--font-weight-title` fall back to the previous family and weight, so type
sizes, faces and weights are unchanged on this site.

Master UI 2.4.0 stylesheets:

| Previous | New | Bytes | Routes | Change |
| --- | --- | --- | --- | --- |
| `d0f1a568b1da1916` | `444f76fdf61c11a0` | 9981 → 10189 | 466 | theme: `--contour-width` and `--font-size-micro`; the shadow tokens read the contour width |
| `07089776ee70e496` | `99e82b5333f573a7` | 11554 → 12676 | 463 | `.btn` takes its radius from `--btn-radius` at each size; a quiet button reads `--btn-quiet-*`, so on ink or a tone it tints with its own ink instead of raising a light face; toned buttons read `--shadow-tone` and the contour width |
| `81e296f0c545c41a` | `64e6b7e83d34692e` | 3882 → 4265 | 462 | `kbd` and the tooltip read the micro and caption roles; a tooltip sets the quiet-button ink of its ink face and may fall back to `--anchored-room`; its entrance settles at `scale: none` |
| `f2ba2598e3ce251b` | `cc6ce90701006858` | 6636 → 7240 | 462 | badge contours read the contour width; an ink addon and the addon of an ink badge are added |
| `ece8817e99ddc926` | `f196aece3ff29bd6` | 26330 → 27616 | 462 | a read-only input draws no well and hides its picker indicator and spin buttons; `input-group-host` holds a control inside a group; a clear button hides while the field is empty; a group's ends skip a `copy-status`; contours read the contour width |
| `abe65291830281d9` | `8cc6ac9032e79948` | 2186 → 2256 | 450 | the pager title reads the title face |
| `9b510b9d4bd0f943` | `e9cc1e25dc0181e9` | 2651 → 2814 | 450 | the accordion's padding moves onto its trigger with the same value and reads `--accordion-padding-y`, `--accordion-font-size` and `--accordion-content-padding-y`; the trigger reads the title face |
| `608b6f0477ecca10` | `658b25a355983f2a` | 4115 → 4167 | 444 | code reads the secondary and caption roles and the contour width |
| `b27cfc0ae4d07b3c` | `8a7d7005abbe7fe0` | 3168 → 3511 | 441 | an ink sheet sets the quiet-button ink and a focus ring in its inverse text; contours read the contour width |
| `3ada6a183a180797` | `92aea6f0f7a7391b` | 2140 → 2269 | 384 | alert contours read the contour width and its title the title face; the end margin of a trailing button no longer reaches a button inside `.alert-body` |
| `0d72f2c4ca266dc7` | `0843ad9142c22193` | 2141 → 2270 | 66 | the same alert change in its second import order |
| `cdb59550195e0bfb` | `0176d6418d2d72ac` | 4395 → 5183 | 253 | a segmented control scrolls along one row instead of wrapping, fades at an edge that has more where scroll timelines are supported, and scrolls its current item into view |
| `0872d1add4a3e3d8` | `8a5395f70a2ee276` | 6970 → 8963 | 246 | tables add current rows, `table-link`, `table-select`, `table-truncate`, `table-baseline` and `--table-sticky-top`; the title reads the title face; contours read the contour width |
| `b20380f21a1ccb2d` | `551edb2ec09abe9e` | 6971 → 8964 | 108 | the same table change in its second import order |
| `e63022697e368dbb` | `f9e2cd5c1dfa5538` | 7822 → 8260 | 234 | the window title reads the title face and the secondary role; a button at the end of `window-end` keeps an even inset to the bar; slider thumbs read the contour width |
| `e528feedd05c1881` | `fc5fba43ab6e8b4c` | 3821 → 4339 | 90 | a tab list fades at an edge that has more where scroll timelines are supported |

The nine added at-rules are `@position-try --anchored-room` (466 routes), the
segmented fade's two `@property` and two `@keyframes` rules (253) and the tab
fade's two and two (90).

Shared site 0.3.10 stylesheet:

| Previous | New | Bytes | Routes | Change |
| --- | --- | --- | --- | --- |
| `bc28d916a180bb83` | `8ac1a083aa1d264f` | 1710 → 1722 | 432 | a tray head's controls may narrow (`min-width: 0`) |

## Verification

The production build, the translation audit (0 problems), the 466-route style
delivery audit with the raised budgets, the CSS contract, lint, type-check and
the site's unit suites pass.

The local build and https://css.master.co, still on Master UI 2.3.0, were
compared in Chromium at 1280 and 390px on `/`, `/guide`, `/reference`,
`/benchmarks`, `/guide/installation`, `/guide/reusing-styles`,
`/guide/responsive-design`, `/guide/syntax-tutorial`, `/guide/theme` and
`/reference/tokens/color`. Every segmented control, tab list and accordion
trigger has the same size, none scrolls, and no page overflows sideways. Page
heights are equal except `/guide/installation` at 390px, where the local
build's `http://localhost:3000` links in the setup prompt wrap onto one more
line. Screenshots of each segmented control differ by at most 6 of 255 in a
channel, with no visible change.

Current and linked table rows, `table-truncate`, `table-baseline`,
`input-group-host`, the clear button, badge addons and `window-end` buttons are
not used in this site's markup. WebKit, Firefox, dark mode and a screen reader
were not checked.

## Delivery

All 81 budgeted routes rise, by 74 to 1699 gzip and 70 to 1543 Brotli bytes
over the previous build; the shared site's narrowing tray heads account for at
most 4 gzip and 6 Brotli bytes of a route. The budgeted total rises from
2985294 to 3077209 gzip bytes and from 2550240 to 2633843 Brotli bytes. File
counts, import depth and inline CSS are unchanged.
