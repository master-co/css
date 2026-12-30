# Local translations

English is the source language. Articles and contracts keep complete sibling
MDX files for `tw`, `ja`, `ko`, `cn` and `th`; their localized title and description
belong in frontmatter. Do not send source to an external translation API or
replace local documents with translated string segments. Blog articles have no Thai
edition: `sectionLocales` in `sections.ts` lists the languages of a section that does
not cover them all.

Use `@master/internal-site/common/terminology.json` as the single shared
vocabulary for both sites. Translate complete
ideas and preserve prerequisites, defaults, restrictions and certainty. Japanese
uses consistent polite technical prose; Korean uses consistent formal technical
prose. Traditional Chinese uses Taiwan vocabulary. Simplified Chinese is edited
independently, not produced by converting Traditional Chinese characters. Thai
uses formal written technical prose with the shared terminology's Thai forms:
no politeness particles, a space between Thai and Latin text or code, sentences
separated by a space instead of a full stop, and `ๆ` spaced on both sides.

Preserve code fences, comments, identifiers, commands, classes, technical sample
content, URLs and stable anchor IDs. Translate article prose, reader-facing
component titles and captions, alternative text and operational controls. Existing
English diagram images remain shared by all languages; do not generate locale images.
Blog figures are drawn in the page: their words come from `figures.<id>.words` in the
translation's frontmatter, and a missing one fails the build.
`english-samples.json` identifies sample output, shop content and the mock agent
conversation that remain English under this policy. It is not a prose fallback.

Reviews are explicit. Compare the complete translation with its source and check
the rendered reading flow before recording source and translation hashes in
`reviews.json`. A different agent must independently review the translation.
Preparation, builds and audits must never acknowledge new hashes automatically.
Missing or stale reviews block production builds. Published dates, authors and
slugs stay with the canonical English metadata; drafts stay private.

`search/<locale>.json` localizes document titles and descriptions for search
results; `ui/search` is its review record. Write what readers search for in that
language instead of translating the English title word for word, and keep every
language to the same pages. After changing an article, run
`bun run --filter site update:dates` so its date in `page-dates.json` follows.
