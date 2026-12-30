# Blog on css.master.co: site CSS review

The reviewed build is the branch `docs/site-blog` on `main` at `d3b6c0bd4`,
built in its own worktree. It publishes `/blog` and five articles in English,
Taiwan Chinese, Japanese, Korean and Simplified Chinese.

## Exact contract and change

The previous snapshot SHA256 is
`48b1d12e2073840a91c7be2c46714222f5a764eb322e75d04c91d3f1ff380500`
(approved by `css-contract-qa-2026-12-30-learn-css.md`): 2,872 routes, 66
contracts and 577 exact segments. The new snapshot has 2,902 routes, 69
contracts and 617 segments. The 30 added routes are the blog's; none is
removed. The project manifest and the semantic and public baselines are equal.

Ten routes, `/404` and the bare example pages among them, deliver the same
bytes. The other 2,862 existing routes, in 61 pairs of old and new contract,
keep the same rules in the same layers, compared as multisets with duplicates.
Blog pages now share the footer, the pager and the contents styles with the
documentation, so the bundler moves those rules into files of their own: three
more on a document, four on `/benchmarks` and one on the homepage. The new
layer wrappers and line breaks add 52, 78 and 2 bytes. On `/benchmarks` the
minifier also prints the declarations of one unchanged `.ui-expand-control`
rule in another order.

Moving the files changes the order of some rules inside `components.site`. No
two of them compete for an element, as the rendering below shows.

An earlier build added 149 bytes to every route: `styles/blog.css` named
`--color-red` and `--color-green` as fallbacks, and the global theme block
emits every token a local stylesheet reads. The fallbacks were never used and
are gone.

The blog's pages also say where a line may end in Korean, which breaks at its
spaces, and in a Japanese title, which breaks between phrases
(`styles/blog-line-breaks.css`). Only the 30 blog routes load it.

## Rendering

The blog was first reviewed on `main` at `1b527e0e5`, before Learn CSS. Each
changed English route was opened from the new build, and the CSS of the
previous snapshot and of the new one were applied to it in turn, at 390px in
light, 1440px in dark and 1440px in print. In Chromium none of the 416,244
readings of an element or pseudo-element differed in any computed property.

WebKit lays some wide tables out again by a few pixels when a stylesheet is
replaced, also when the same CSS replaces itself, so there each stylesheet had
a new page. Of the 228 comparisons, over the same elements, 226 were equal. In
print, three elements of `/reference/packages` and of `/reference/tokens/radius`
differed once and not again in four repetitions, whichever CSS was compared.

On `d3b6c0bd4` the Chromium comparison was repeated for 103 routes: every
changed English route outside Learn CSS, its directory, its six dedicated
lessons and 20 of its 394 experiments, which share one contract. None of the
483,776 readings differed.

The blog's own pages were reviewed in light and dark at 390px, 768px and
1440px without horizontal overflow.

## Delivery budget

`test:style-delivery` measures 475 budgeted routes 795 gzip and 563 Brotli bytes
and three files above their ceilings, `/benchmarks` 938, 642 and four, and the
homepage 53, 30 and one. Smaller files compress less well; import depth and
inline CSS are unchanged. `tests/style-delivery.budget.json` records these
exact values and adds the six English blog routes.
