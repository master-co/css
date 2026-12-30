# Blog: an argument supported by evidence

Help developers understand a problem, method, or feature that deserves attention. Check the [current content policy](../../../../site/AI.md#current-documentation-and-migration-ownership): public articles describe current behavior without introducing retired syntax or version history; only a release article says what changed. Feature introductions can explain present capabilities without inventing a development story.

## Choose a subject and angle

State the audience, problem, and argument in one sentence. If the result is merely “introduce Master CSS features”, narrow it to an angle that helps readers act or understand something differently.

| Article type | Useful sequence | Evidence needed |
| --- | --- | --- |
| Technical explanation | Concrete observation, mechanism, example, boundaries and costs | Implementation, specifications, reproducible output |
| Feature introduction | Reader problem, capability and value, representative use, applicability, next step | Current public API and executable examples; verify release claims separately |
| Release article | The most useful change first, a real example of it, other changes a reader will notice, upgrade steps | Release notes and commits, source and tests, output of the released version |
| Implementation case | Context and constraints, choice, implementation, result, transferable lesson | Real case material, code, or measurements; identify illustrative scenarios |

Research existing Guide and Reference content so Blog adds explanation, analysis, or a case study. Retain the short examples needed for the argument and link full setup or lookup to its owner instead of maintaining three copies of the same lesson.

## Develop the argument

Open with a concrete difficulty, a result worth explaining, or a verifiable observation. Promise only what the body answers. Stories, questions, and surprising numbers are optional.

For each section, check the evidence, its contribution to the central argument, and reasonable reader objections. Put relevant costs and counterexamples beside the claim rather than hiding them at the end.

End with a judgment or next step established by the article, such as choosing a rendering mode based on when class names become known. Link to the implementation guide. Add a call to action only when it serves the reader's goal.

## Pace a release article

A release article that is only prose and code asks the reader to imagine every result. Give each main change something to look at beside its claim: the [drawing](../../master-css-doc-illustrations/references/page-drawings.md) of its mechanism, its measurement as a [data figure](../../master-css-doc-illustrations/references/data-figures.md), or the example with its result.

- Open with the numbers that decide whether to read on, two to four of them, each with what it was before or without the feature.
- Introduce a figure with the sentence it proves, and put the condition or the exception right after it. Two figures never follow each other without text between them.
- Close with the choice the reader has to make, as a table, when the release adds an option beside others.
- A change that has no measurement and needs no drawing keeps its short example. Do not add a figure to fill a section.
- Use a video only when motion is the subject, on the article about what it shows. Give it a poster, captions or a text equivalent, and do not play it with sound.

## Claims and evidence

| Claim | Required verification |
| --- | --- |
| What a rendering mode produces | Current public interface, source or tests, and actual output |
| Why a mechanism may improve a result | Causal chain and applicability; identify the inference |
| Faster or smaller than an alternative | Comparable workload, versions, environment, baseline, metric, and measurement method |
| Measurements or charts | A committed snapshot and the script that recorded it, units, conditions, and meaningful variation |
| User experience or author story | User-provided material or credible public evidence; never invent a real event |
| Newly released, currently supported, or framework version | Current release evidence or official documentation; a checkout does not establish publication |

When evidence is missing, describe verifiable capabilities and limitations. Do not turn a mechanism into a measured outcome or add arbitrary numbers to sound specific. Cite near the claim and keep conclusions within the evidence. Put authoring status, such as missing user-supplied data, in the delivery note; the article itself retains the measurement conditions that help readers judge applicability.

## Project case: when CSS is generated

The current [Vite article](https://css.master.co/blog/vite-css-generation) and [Next.js article](https://css.master.co/blog/nextjs-progressive-rendering) locate same-type metadata, article layout, TOC, and technical topics. Existing slogans, time-sensitive wording, and claims still need verification.

For first-page CSS, check current server and integration behavior before choosing the argument. Without benchmarks, an article can explain when rules become available but cannot claim a measured improvement in paint timing.

## Editing example: remove an unsupported performance promise

Draft:

> Progressive rendering makes every page 50% faster and eliminates rendering delays.

After verifying the mechanism, a suitable revision is:

> In progressive mode, pre-rendered HTML includes the CSS generated for that document. The browser can use those rules without waiting for the Master CSS runtime to generate them. The effect on first paint depends on the page's other resources and should be measured in the target application.

This states the mechanism and measurement boundary. Do not use the revision if its mechanism cannot be verified. The draft's `50%` is a hypothetical unsupported claim, not a Master CSS measurement.

## Article integration

- Inspect same-type Blog metadata, page modules, and MDX. Use the article layout and current category flow; do not blindly copy possibly stale configuration from a neighboring page.
- Align titles and summaries with the actual argument. Use known author, date, and publication information. Preserve an existing date rather than implying republication after polishing; identify missing information in the delivery note.
- Each article has at least one figure drawn in the page. An article that explains only in prose and code asks the reader to picture the mechanism; add the drawing or measurement that shows it, and stop when nothing is left that words say poorly.
- Code, screenshots, charts, and portable text support the same argument. Retain necessary settings and results. Every number in the text matches the snapshot its figure reads.
- Let the argument determine length. Do not impose word counts, three-part structures, fixed calls to action, or keyword density.

## Site integration

- `/blog` lists every article under `site/content/blog`, newest first, with RSS at `/blog/rss.xml`. `site/i18n/sections.ts` lists the blog's languages; there is no Thai edition, and a Thai blog address redirects to the English page.
- Each article needs a cover in its metadata or a few lines of code in `site/content/blog/specimens.ts` for its entry on the index. Keep the words of its drawings in its own `illustrations.ts` and its measurements in its own `figures.ts`, so that a new figure does not make the translations of other articles stale.
- `site/utils/moved-posts.ts` lists the articles first published at master.co. Their RSS identity stays the old address, so subscribers do not see them twice. Never publish an article at a former slug from that list: a browser may still hold the permanent redirect from that address to master.co.
- Date a release article with the day the release was published. It may say what used to happen and how to upgrade; verify each claim against the release notes and source.

## Common failures

- Unqualified claims of superiority, speed, or universal applicability replace analysis.
- The opening promises a decision but the body only lists features.
- A feature introduction copies an entire Guide and drifts from its authoritative setup.
- Illustrative data, test output, or one measurement becomes a general performance claim.
- The writer invents team experiences, release history, or user stories.

Before delivery, check that readers can identify the argument, evidence, conditions, and next step, then follow the relevant [validation](review-and-validation.md).
