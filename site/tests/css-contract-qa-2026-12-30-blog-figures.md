# Data figures of the 2.4 article: site CSS review

The reviewed build is the branch `docs/blog-visuals` on `868802224`. It gives
`/blog/master-css-v2-4` five figures drawn from recorded measurements, marks the
newest post on the blog index, and lists the blog in the navigation data that
the header reads for its New dot.

## Exact contract and change

The previous snapshot SHA256 is
`8fa6c8d96e96c2ab6902846e8e90e4a2e87d47d760e47043602da5314e12d572`: 2,907
routes, 80 contracts and 649 exact segments. The new snapshot has the same
routes, 81 contracts and 653 segments. The project manifest and both baselines
are equal, and no route changes its classes, resource order or hydration
metadata. Every pair of contracts was compared rule by rule.

- 2,886 routes change by one custom property. The library's chart reads
  `--color-sheen`, so the shared theme now declares it: 72 bytes.
- `/benchmarks` and the 2.0 article, in all their languages (11 routes), add the
  same property and 25 bytes of layer statements. The benchmark rows move
  to a file of their own because the 2.4 article now shares them.
- The blog index (5 routes) also adds one rule of 67 bytes, which centers the
  New badge beside the date and leaves out the point before it.
- The 2.4 article (5 routes) adds 66,316 bytes: the library's `chart` and
  `stat`, the site's chart frame and benchmark rows, and `blog-figures.css`.
  No rule is removed from it.

## Delivery budget

| Route | Files | Gzip | Brotli | Inline |
| --- | ---: | ---: | ---: | ---: |
| `/blog/master-css-v2-4` | +3 | +12,457 | +10,912 | +81 |
| `/benchmarks`, `/blog/master-css-v2` | +1 | +159 | +108 | 0 |
| `/blog` | 0 | +38 | +52 | 0 |
| Every other budgeted route | 0 | +14 | +27 | 0 |

The article's total of 50,583 gzip bytes stays below the 52,693 of the 2.0
article, which has charts as well. Most of the increase is the library's chart
stylesheet, which serves all chart forms. Import depth is unchanged.

## Rendering

The production output was opened in Chromium: the English article at 390px,
768px and 1440px, and Taiwan Chinese, Japanese and Korean at 390px and at 1280px
or 1440px, in light, dark or both. The index was opened at 390px and 1440px in
both themes. No page overflows horizontally or reports an error. The dot on Blog
shows on other pages and leaves once the index has been read.

The English article was also opened in WebKit at 390px and 1440px. The dot field
was a repeating pattern there, and WebKit's rounding of its tile cut the last
column at 390px. The field is now drawn as dashes, and both browsers show all of it.
