# Learn CSS publishing checks

## Editing a topic

Use one intent per slug under `/learn-css`. Keep the English URL unprefixed
and use the same slug under `/tw`, `/cn`, `/ja`, `/ko` and `/th`. The
directory, translations and query aliases do not count as separate topics.
Search the existing titles, troubleshooting cases and Reference owners before
adding another page. Expand an existing answer if the experiment is the same.

- The six multi-step lessons live in `content/learn-css`. Keep the examples
  and the two states of their labs in sync.
- The other experiments live in `learn/{layout,type,effects,practice}`.
  Register new collections in `learn/collections.ts`. Each locale supplies
  the definition or symptom, a prediction readers can test and a concrete
  correction. Use a localized title for questions and recipes. Check both
  narrow and wide previews and keep the essential explanation outside the
  frame. Prefer a dedicated lab for comparisons that need more controls.
- Add the explanation in `learn/chapters/<group>/<slug>.json`,
  where the group is `layout`, `type`, `effects` or `practice`. Each chapter
  has a stable fragment ID and six arrays, each starting with the heading.
  The first chapter follows the experiment. Subsequent chapters
  follow the code comparison. For a list of choices, supply one paragraph
  per key in the same order in every edition. Use the shared fields for
  HTML, CSS, preset classes and the supporting specification.
- Give readers a result they can check. For a layout threshold, show how
  the inputs add up and what changes one pixel earlier. Measure the example
  both with and without the base stylesheet. If the reset affects the
  result, explain the difference next to the measurement. Keep rulers and
  other preview aids in `learn/stage.ts` or its modules. Check that the
  example still works when copied without those aids.
- When a diagram helps, register its chapter, heading, alternative text
  and caption in `learn/figures/`. Keep the source and both rendered themes
  in `assets/images/learn-css/`. Check the label positions in both themes,
  including at phone width and in the enlarged view.
- Check the linked specification, initial value and inheritance in
  `learn/specifications.json`. The launch inventory used the W3C property
  index and the CC0 records from mdn-data 2.37.2. Check the individual
  module when a shorthand has multiple initial values. Label extensions.
- Keep property rows in `utils/learn-properties.ts` aligned with the article
  inventory. Supply real preset classes or full native declarations. Compare
  the generated rule, the affected element and the geometry in both states.
  Keep the example's HTML, CSS and values identical across translations.
- Give each property a short local name in `learn/terms/`. Test that the
  directory and site search find the intended page by name, declaration
  and example class. Use `learn/queries/` for distinct ways of asking the
  same question. Check a nearby but different question as a negative case.
- Choose a follow-up exercise in `learn/reading.ts` when a particular chapter
  explains why the next experiment is useful. Avoid repeating a destination
  already included at the end of the lesson. Check the relevant links in
  `reference/lesson-map.ts` in both directions and keep each visit in the
  reader's language.
- Check related destinations and reproducibility in the portable article.
  Have a second reviewer read all six editions alongside the experiment.
  Imports reached from `i18n/resources.ts` must resolve under Node without
  a bundler. Include file extensions and check the production build after
  changing a shared dependency. Record the reviewed translations, run
  `bun run update:dates` and then `bun run audit:i18n` from `site`.
  A changed fixture needs renewed review.

## Before publishing

Run the site build and standard release checks, including Reference search,
LLM exports, style budgets and the release browser proof. Review any change
to the expected topic counts and CSS snapshots. From `site`, run these
additional checks against the completed output and a local static server
that resolves extensionless paths to their HTML files.

```sh
node --import tsx --test scripts/legacy-docs-redirects.test.ts tests/learn-chapters.test.mjs tests/learn-css.test.mjs
export MASTER_SITE_URL=http://127.0.0.1:3218
for engine in chromium firefox webkit; do
  MASTER_SITE_BROWSER="$engine" node --import tsx --test tests/learn-css.e2e.mjs tests/learn-experiments.e2e.mjs || exit 1
done
```

Review unsupported values separately. At 320px and with 200% text, switch
between the shortest and longest values. Check the active declaration, the
preview, the scroll position and the return path to the directory. Test an
article with JavaScript disabled and compare its headings, examples, links
and diagram descriptions against the Markdown edition.

For interactive states, also focus the skip link, follow the fragment inside
the sticky-header example, toggle the checklist and expand the disclosure.
Geometry at rest cannot verify these.

## Coordinating the three hosts

1. Save the stable and v1 production deployment IDs and the active RC Worker
   version if one exists. Follow [the release procedure](release-cutover-runbook.md)
   for the stable site. Confirm the public revision in `/site-release.json`,
   the six editions and Markdown copies, sitemap, canonical and language links.
2. Match `scripts/legacy-docs-redirects.ts` to the v1 branch's
   `site/data/v2-docs.ts`. Keep the v1 controls usable, including the links
   for archived subjects. Verify the v1 export on a preview before publishing
   that exact export. Recheck the sitemap and robots directives.
3. Check every entry in `legacy/rc/routes.json` against a live destination.
   Deploy the Worker with its own configuration in `legacy/rc/wrangler.jsonc`.
   Check DNS and TLS, then an English and localized redirect with a query
   string, a missing path and robots.txt. Keep unsupported paths at 404.
4. If routing fails, restore the affected v1 deployment or Worker version.
   Before reverting a stable page, correct dependent redirects and links.
   Follow the stable recovery procedure for an artifact or version mismatch.

## Measuring discovery

Keep a 28-day prelaunch baseline. Compare complete 28-day periods by query
intent, locale, host and topic. Group old and current URLs for each intent.
Track indexed canonicals, clicks, impressions and visits to installation
separately. Check AI referrals and cited answers against the same language
and release. Keep overlapping reports separate. Distinguish a correct code
sample, a citation, a visit and a successful installation. Investigate stale
URLs, missing answers and miscompiled examples before expanding the catalog.
