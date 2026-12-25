# Master UI 2.5.4 and shared site 0.3.14 site CSS review

The reviewed build is `main` at `ffe539002` with `@master/ui` raised from 2.4.0
to 2.5.4 and `@master/internal-site` from 0.3.13 to 0.3.14. That revision itself
still matched the approved contract, so every change below comes from the two
releases.

## Exact contract and changes

The previous snapshot SHA256 is
`383a28a80b4a9066396ca336f90542040b88d68d708bd93c957772de1560ff64`
(approved by `css-contract-qa-2026-12-23-hidden-and-shadow-tokens.md`): 466
routes, 58 contracts and 519 exact segments. The new snapshot records the same
466 routes in 58 groups with 525 segments. No route was added or removed, and
the semantic and public baselines are equal. Twenty segments are gone and 26 are
new.

The project manifest grows from 591661 to 613232 bytes. Its variables are the
same names; four mixins are added (`--anchored-beside`, `--control-face`,
`--well-face`, `--well-face-hover`) and none is removed.

Tokens, delivered on every route: 22 are added, none is removed.

| Tokens | Change |
| --- | --- |
| `--color-surface-tray`, `-raised-low`, `-inset`, `-inset-hover` | at most .1% lightness in light and 1.8% in dark |
| `--color-surface-chip` | in light a 4% tint of ink instead of a fixed gray, so it is a step on any surface |
| `--color-line-*`, `--color-text-muted`, `--color-text-disabled` | the same values behind a `-more-contrast` fallback, which `prefers-contrast: more` sets |
| `--shadow-raised`, `-raised-hover`, `-lifted`, `-floating`, `--color-highlight` | the light on a raised face is half a pixel tall and its ring reads the new line tokens |
| `--color-focus-halo` | 6% instead of 11% in dark |

Master UI 2.5.4 stylesheets:

| Previous | New | Bytes | Routes | Component |
| --- | --- | --- | --- | --- |
| `5b274cb3f74de9fe` | `f647f9bca3122f82` | 10210 → 12511 | 466 | theme tokens |
| `99e82b5333f573a7` | `7142bf014047482f` | 12676 → 16260 | 463 | button |
| `64e6b7e83d34692e` | `68cae9299ca1387e` | 4265 → 5768 | 462 | keycap and tooltip |
| `f196aece3ff29bd6` | `d1b28abab73d7883` | 27616 → 39792 | 462 | field |
| `cc6ce90701006858` | `d599eeed4f80a6fd` | 7240 → 7437 | 462 | badge |
| `e9cc1e25dc0181e9` | `d698d4d614ba1f92` | 2814 → 4438 | 450 | accordion |
| `8cc6ac9032e79948` | `dbc67c4a58197f75` | 2256 → 2463 | 450 | pager |
| `658b25a355983f2a` | `7827b251de7fe0e7` | 4167 → 4705 | 444 | code |
| `8a7d7005abbe7fe0` | `833f70cb15e0b7d9` | 3511 → 4151 | 441 | sheet |
| `0843ad9142c22193` | `b6ea2f808bfa236e` | 2270 → 3335 | 66 | alert; its other import order is `c1965b0baba5437a`, 3334 bytes on 384 routes |
| `39f99b4de61eeaea` | `38fa308a138672d4` | 1566 → 1662 | 354 | texture |
| `551edb2ec09abe9e` | `c3c47571e76dbaed` | 8964 → 21253 | 108 → 354 | table, which now carries the table grid; both import orders deliver one version |
| `0176d6418d2d72ac` | `07aa2109f0d4e34f` | 5183 → 5824 | 253 | segmented control |
| `f9e2cd5c1dfa5538` | `abc70705901d4d50` | 8260 → 10054 | 234 | window |
| `fc5fba43ab6e8b4c` | `23c1137cbae2565f` | 4339 → 6330 | 90 | tabs |

The rest are at-rules and one small token block (1116 → 1153 bytes, 6 routes): three `@position-try` rules of anchored
panels and `prefers-contrast: more` (466 routes), the field's scroll
`@keyframes` (462) and the table grid's `@property` rules (354, 246 and 108).

Shared site 0.3.14 adds one segment, `b14ac0954c7c640d` (398 bytes, 466 routes):
highlighted, added and removed code lines step the light inks 8% darker. Master
UI 2.5 sets code in a deeper well on a tray, where the tint of such a line took
the function ink to 4.38:1 and the string ink to 4.43:1. Every ink is now at
least 4.58:1 on each of the three tints.

## Verification

The production build, the translation audit (0 problems), the 466-route style
delivery audit with the raised budgets, the CSS contract, lint and type-check
pass. The release site checks, with their accessibility audits, pass in Chromium,
Firefox and WebKit. Without the shared site's darker inks they fail on the
installation guide in all three.

The build before the upgrade and this one were compared in Chromium at 1280 and
390px, light and dark, on `/`, `/guide`, `/reference`, `/benchmarks`,
`/guide/installation`, `/guide/reusing-styles`, `/guide/responsive-design`,
`/guide/syntax-tutorial`, `/guide/theme`, `/guide/code-linting`,
`/reference/tokens/color` and `/tw/guide/theme`: 48 pairs. Page heights,
sideways overflow and the size of every button, field, badge, table, segmented
control, alert, accordion trigger, tab list, window and sheet are equal, except
the header's small search button, 4px wider at 1280px. In the first screen no
pixel outside that button differs by more than 28 of 255. A highlighted code block and a table
were also compared by eye in both schemes: the code's well is slightly deeper and
its gray more neutral, and the table looks the same.

The table grid, tab closing, alert dismissal, back-to-top, transfer, cascader and
the failed step are not used in this site's markup. A screen reader and
`prefers-contrast: more` were not checked.

## Delivery

All 81 budgeted routes rise, by 508 to 5876 gzip and 433 to 5212 Brotli bytes.
The budgeted total rises from 3080916 to 3460160 gzip bytes and from 2637173 to
2973130 Brotli bytes, most of it the field and table stylesheets. File counts,
import depth and inline CSS are unchanged, and the ceilings record the measured
sizes.
