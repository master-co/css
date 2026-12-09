# Thai edition and shared site 0.3.9 site CSS review

The reviewed build is `main` with the Thai edition published at `/th` and
`@master/internal-site` raised from 0.3.8 to 0.3.9. The committed snapshot
verified the base build exactly in CI, so every change below comes from this
change.

## Exact contract and changes

The previous snapshot SHA256 is
`7a1db8364f70386ff8a1a95f08c8eada9d3efc611c829868d36f0fccb8eedb11`
(approved by `css-contract-qa-2026-11-28-ui-2.3.0.md`): 389 routes, 58
contracts and 520 exact segments. The new snapshot records 466 routes in the
same 58 contracts with the same 520 segments. The project manifest and the
semantic and public baselines are equal, and no existing route changed its
contract.

The 77 added routes are `/th` and the Thai Guide, Reference, Benchmarks and
404 pages. Each Thai route uses the contract of its English route: the Thai
edition delivers exactly the English CSS. Shared site 0.3.9 changes copy,
locale handling and dates only; it adds or changes no stylesheet.

## Verification

The production build, the translation audit (0 problems), lint, type-check and
the site's unit suites pass. The Thai home page, Guide, Reference and
Benchmarks pages were read in a development build in light and dark at desktop
and 390px widths; the home title breaks only between Thai phrases.

## Delivery

The style delivery audit covers 466 routes. Every Thai route shares the
ceiling of its English route, which the audit allows only for identical CSS
assets and inline CSS, so no budget changes.
