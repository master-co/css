# Security guide style review

The guide adds `/guide/security` in six languages. The previous snapshot has
SHA-256 `23ca2f06a6a170f542bbe5d2a134fae4bfd42baa8f8d33583181e267cee949b5`.

- The site goes from 2,907 to 2,913 HTML routes and from 84 to 85 CSS
  contracts. The six new routes share the one new contract.
- The 666 exact CSS segments are the same before and after, and no contract
  of the other 2,907 routes changes. The page combines existing segments: the
  guide layout, tables, code blocks and the figure frame.
- The new ceiling in `style-delivery.budget.json` is the measured size of the
  page: 26 files, 42,035 bytes gzip, 36,033 bytes Brotli and 1,883 bytes
  inline. That is 990 bytes gzip less than `/guide/rendering-modes`, which
  has two more files.
- `docs-quality.e2e.mjs` passed for the new page and the two edited guides,
  `/guide/installation` and `/guide/rendering-modes`, at 390, 768 and 1280px
  in light and dark, in Chromium. The Traditional Chinese security and
  installation pages passed the same six profiles.
- I also read the Traditional Chinese, Japanese and Thai pages in the
  browser, each at one width and color scheme.
