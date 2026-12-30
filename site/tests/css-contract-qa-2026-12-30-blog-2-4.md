# Master CSS 2.4 article: site CSS review

The reviewed build is the branch `docs/blog-v2-4`, which adds
`/blog/master-css-v2-4` to the blog that `css-contract-qa-2026-12-30-blog.md`
approved, built in its own worktree.

## Exact contract and change

The previous snapshot SHA256 is
`3b094cc365a8a53ccc89b1910e93f971aad41ed5a2a5a592aa44360e14a49029`: 2,902
routes, 69 contracts and 617 exact segments. The new snapshot has 2,907 routes.
The five added routes are the article in English, Taiwan Chinese, Japanese,
Korean and Simplified Chinese. Each has the contract of the 2.3 article in its
language. No route was removed, no contract or segment changed, and the project
manifest and both baselines are equal.

## Rendering

The article was opened in Chromium in all five languages, in light and dark at
390px, 768px and 1440px, and the index in English and Taiwan Chinese. No page
overflows horizontally or reports an error, and each theme loads its own figure.

## Delivery budget

`tests/style-delivery.budget.json` adds the English route with the exact values
of the 2.3 article, which loads the same stylesheets.
