# css.master.co (v1)

The Master CSS v1 documentation site, frozen as a static export and hosted on Cloudflare Pages.

It is a Next.js 12 app whose pages are all statically generated. `next export` does not support i18n, so `export.mjs` assembles `out/` from the prerendered `next build` output, including `_redirects` and `_headers` for Pages. Nothing runs on a server.

## Build

Requires Node.js 18 and pnpm 8.

```bash
pnpm install
pnpm build
```

## Preview and deploy

```bash
pnpm preview
pnpm deploy
```

`wrangler.jsonc` targets the `master-css-v1` Pages project.

## Search engines

Only the archived language topics without a current equivalent are indexable. See `/docs/<slug>` for each slug in `archivedDocs` of `data/v2-docs.ts`, which tracks the language topics in `site/scripts/legacy-docs-redirects.ts` on the main branch. The retired setup guides stay accessible but are omitted from search. Current property links point to individual Learn CSS articles. Their `/tw` copies share the English body and point their canonical at the English page; every other page is `noindex`. `export.mjs` fails if a page has neither a canonical nor `noindex`, and writes `sitemap.xml` from the self-canonical pages.

Each docs page opens with a notice linking to its closest v2 page, also taken from `data/v2-docs.ts`.
