# Search and AI discovery

`scripts/static-seo.ts` completes every indexable page after the build: structured data, robots and Open Graph tags, `sitemap.xml` and `robots.txt`. Do not add JSON-LD or robots tags to pages. `scripts/structured-data.ts` ties the name "Master CSS" to its package, repository and publisher through the same `@id`s on every page and on the Master site; keep those identifiers stable.

`i18n/search/<locale>.json` holds document titles and descriptions for pages whose own label needs context in a list of results, such as "Tracking". It changes only `<title>`, the meta description, structured data and `llms.txt` notes; headings, navigation and social cards keep the page's words. Name the CSS subject first, keep titles distinct, describe only what the page contains, and do not add pages or text written only for search engines. Every language covers the same pages, and each translation needs an independent review.

`page-dates.json` records the day each page's text last changed; `lastmod` and `dateModified` read it. After editing an article or its translation, run `bun run --filter site update:dates` and commit the result. `audit:i18n`, and so the build, fails on a stale date. Pages rebuilds must match CI byte for byte, so never derive a date from the build time or Git history.

`utils/product-description.ts` is the one definition of the product for the homepage description, `llms.txt` and structured data. Keep it a plain statement of what Master CSS is, in line with the README.
