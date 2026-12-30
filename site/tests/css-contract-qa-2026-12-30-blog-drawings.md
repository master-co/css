# Blog figures drawn in the page, and the home hero's badge: site CSS review

The reviewed build is the branch `docs/blog-visuals` on `85a33051d` with this
change. The six articles draw their figures as HTML and SVG in place of
images, two of them add a data figure, and the home hero names the newest post
above its title.

## Exact contract and change

The previous snapshot SHA256 is
`1b5948289dd4386da25760b1dd66563073cde4dbd89fef64c1a389f4a596b329`: 2,907
routes, 81 contracts and 653 exact segments. The new snapshot has the same
routes, 84 contracts and 666 segments. The project manifest and both baselines
are equal, and no route changes its class names outside the pages below. Every
pair of contracts was compared rule by rule.

- 2,866 routes do not change by a byte.
- The home page in its six languages gains `-ml-xs` and `pl-sm`, the insets of
  the badge, and loses `mt(0)`, which had stood in for the badge: 53 bytes.
- The blog index in five languages gains one byte where chunks were regrouped.
- The six articles in five languages gain rules and lose none: 7,072 to 31,515
  bytes. They are `blog-drawings.css`, the rules of each figure, the syntax
  colors of code in a figure and, in the 2.3, Vite and Next.js articles, the
  library's table and the data figure that the other articles already load.

A first build added 426 bytes to every route: three figures read `--color-blue`,
`--color-neutral`, `--color-amber` and two text roles, and the theme of the site
declares each token some stylesheet reads. The figures now write those colors
as values, and `scripts/blog-examples.test.ts` holds them to the compiler.

## Delivery budget

| Route | Files | Gzip | Brotli | Inline |
| --- | ---: | ---: | ---: | ---: |
| `/` | 0 | +16 | +13 | +53 |
| `/blog` | +1 | +52 | +9 | 0 |
| `/blog/master-css-v2` | +3 | +3,345 | +2,892 | 0 |
| `/blog/master-css-v2-2` | +2 | +2,390 | +1,999 | 0 |
| `/blog/master-css-v2-3` | +4 | +7,177 | +6,174 | +81 |
| `/blog/master-css-v2-4` | +4 | +2,535 | +2,059 | +170 |
| `/blog/nextjs-progressive-rendering` | +3 | +6,212 | +5,350 | +81 |
| `/blog/vite-css-generation` | +3 | +5,741 | +4,952 | +81 |

Import depth is unchanged, and only exceeded ceilings moved. The articles no
longer request the images these figures replace.

## Rendering

All six articles were captured in Chromium at 1440 and 390 pixels in both
themes, the 2.0 article also at 320, and in WebKit at 1440 and 390, without
horizontal overflow or console errors. The translated figures were captured at
390 pixels. WebKit drew only the first dash of a tall dashed border, so the
threshold in the 2.2 figure is a repeating gradient. The hero test passes in
Chromium, and its content and small-screen cases in WebKit. Firefox does not
start on this machine and is left to CI.
