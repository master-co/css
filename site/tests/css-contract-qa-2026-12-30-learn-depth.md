# Learn CSS article and directory style review

## What changed

The baseline is `446300470` on main. Its snapshot SHA-256 is
`da3a46f6c99ad575fc2ee1291c08bfab43473082fefb550d6fe71e0e0c35be38`.
Both builds serve the same 2,907 HTML routes. There are now 80 CSS contracts
and 649 exact segments, up from 69 and 617. The project manifest, public and
semantic baselines match. The only changed contract fields are `cssBytes`,
`cssSha256` and `cssSegments`. Class lists, hydration metadata and the
resource order recorded in that metadata agree throughout.

I compared the concatenated segments per layer for all 76 changed pairs of
contracts, retaining duplicate rules and inspecting moves separately from
additions and removals. Four bare examples have byte-identical contracts.

- The five-section navigation gains 813 bytes of CSS in the site shell.
  A container query reduces spacing and compacts search when the desktop
  header runs out of room at large text settings. Below 41rem of content
  width the two community links remain available in the footer. A 1,024px
  desktop window at 200% text size used to lose the language control.
- The directory adds the search field, keyboard results, grouped links,
  table targets, sidebar and diagram controls. Browsers without scripting
  retain the complete directory and hide the inactive search field.
- The new lesson sections use option lists, code, disclosures and related
  links. The six dedicated labs change geometry and state styles, including
  the small-grid track minimum. The overflow lesson drops its old shadow
  utility and the associated token.
- Diagrams use the shared dialog material on exactly 246 pages. Separating
  34 illustrated experiments at route generation keeps the two stylesheets
  for illustrations and zoom off 2,160 pages. The 204 illustrated experiments,
  36 dedicated lessons and six directory pages retain both.
- Moving the sheet import from the text helper to ReferencePage removes
  45 Reference rules from all 2,364 experiment pages. The 192 Reference
  documents retain their tables, allow identifiers to wrap below 40rem and
  style lesson links. The named conditions page also gains two utilities.
  Moving the import changed only stylesheet links in those 2,556 HTML
  files. The other 351 HTML files and all 2,887 Markdown files match exactly.
- Chunk boundaries reorder the input and badge groups and their two
  distinct keyframes. Other moves include the select overlay relative to
  code, the document layout, directory, footer, example stage and Reference
  tables. The selectors retain their component scopes. The browser checks
  below cover the affected controls and the resulting reading layout.

## Delivery

The table compares the final production output to the previous reviewed
ceilings. One row covers a family of canonical routes. The number of pages
includes their translations. Sizes are the signed changes in bytes per page.
All routes retain their import depth.

| Route | Pages | Files | Gzip | Brotli | Inline |
| --- | ---: | ---: | ---: | ---: | ---: |
| Other site pages | 305 | +2 | +1,025 | +868 | 0 |
| Directory | 6 | +6 | +5,818 | +5,013 | +39 |
| Experiments without diagrams | 2,160 | +6 | +791 to +1,074 | +590 to +843 | 0 to +686 |
| Experiments with diagrams | 204 | +8 | +3,992 to +4,084 | +3,383 to +3,464 | +125 to +386 |
| Dedicated lessons | 36 | +5 | +3,886 to +4,141 | +3,375 to +3,597 | -589 to +410 |
| Reference except named conditions | 186 | +3 | +1,177 | +987 | 0 |
| Named conditions | 6 | +3 | +1,206 | +1,007 | +62 |
| Bare examples | 4 | 0 | 0 | 0 | 0 |

Compared with a production rehearsal that imported the full lesson style
set on every experiment, an ordinary experiment now needs one fewer
stylesheet and saves 4,193 gzip bytes per load. Illustrated experiments
save 1,046 gzip bytes each. In a second step, separating Reference styles
accounts for 1,407 of those bytes in each case. Reference gains one file
and 72 gzip bytes in that step. The rest of the shell has two more requests
than main. The navigation change contributes one request and 344 gzip
bytes. The input and badge chunk boundaries account for the rest.

The report checks all 2,907 routes. I compared each localized route with
its unprefixed counterpart for all five metrics and checked the presence of
the diagram, Reference table and navigation rules in the delivered CSS.
The budget uses measured totals for 485 changed keys and retains the four
unchanged ceilings.

## Browser evidence

- Playwright compared the 394 native and compiled experiments in Chromium
  and WebKit, with and without the preset base styles. Both engines now
  support all 394 examples. For example, the native box decoration sample
  uses the same prefix as the compiler in WebKit.
- At 320px, the 394 experiments exposed 1,149 states in each pass. I
  checked Chromium at 200% text and WebKit at 100%. The 100vw lesson
  deliberately extends its first example by 16px in the preview. The
  article itself stays within the viewport.
- At 200% text the shared item minimum used to grow to 96px, increasing
  the sticky offset and overlapping the fixed flex tracks. The item now
  reserves a line of type. The sticky example keeps its 48px lead item,
  the narrow grid keeps the 8px gap and the stacking labels stay in their
  exposed strips even at 9999. See `tests/learn-lab-zoom.mjs`.
- Both engines passed all 33 reading and interaction tests, including
  directory navigation, enlarged text and reduced motion. With scripting
  disabled at 320px and 200% text I opened all 246 illustrations by
  keyboard in each engine, verified the active theme and image dimensions,
  closed the dialog and compared focus and scroll position.
- The new desktop header test passed at 1024px, 1280px and 1440px. The
  existing documentation search suite still has four failures in Chromium
  and three in WebKit. I reproduced each on the initial 2.3.3 site. At
  320px with 200% text the field measures 123.94px with a fine pointer in
  English and Traditional Chinese (128px expected). The field measures
  204px on touch. Both versions fit the test query and allow selection
  and Escape. The opening test intercepts the former dialog selector.
  Intercepting the current `dialog.ui-search` confirms it stays hidden
  until `showModal()`. The Chromium forced-colors test finds selected-row
  detail text that differs from HighlightText. This shared command palette
  remains a follow-up. The tests and shared controls are unchanged for
  those cases.
