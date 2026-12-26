# AI Notes For `@master/css-preset`

## Responsibility

`@master/css-preset` owns the default Master CSS stylesheet source and generated default preset artifacts.

## Owns

- Default token, mixin, native keyframe, custom media, and layer-statement source.
- `src/default-manifest.json`.
- `src/default-native.css`.
- Public preset CSS entries: `index.css`, `base.css`, `theme.css`, `media.css`, `container.css`, and `utilities.css`.

## Does Not Own

- Rust inference of token-family capabilities from utility definitions.
- Engine execution behavior.
- Project manifest discovery.
- Build integration behavior.
- Public facade behavior in `@master/css`.

## Public Surface

- Root preset package export.
- `./default-manifest.json`.
- CSS subpaths listed above.

## Key Files

- `src/theme.css`
- `src/colors.css` (internal color source imported by `theme.css`)
- `src/base.css`
- `src/utilities.css`
- `src/media.css`
- `src/container.css`
- `src/index.css`
- `src/default-manifest.json`
- `src/default-native.css`

## Risk Areas

- Default manifest or native CSS artifact output changes.
- Layer statement must stay `@layer theme, base, defaults, components, utilities;`.
- `[hidden]` is held in `base.css` twice: `display: none` in `base`, and `display: revert-layer` in `utilities`, which takes back a display utility and leaves a component's own `[hidden]` rule standing. Do not turn it into `!important`: components keep a hidden part's place, and print shows hidden panels.
- Token namespace changes must align with the parameter namespaces of loaded utility patterns.
- Additional recipes must justify multiple declarations or parameters; single-property token mappings use the exact direct-value body shape.

## Constraints

- Keep alias and namespace registries out of `default-manifest.json`.
- Regenerate `src/default-manifest.json` only for an intentional source change.
- Generate `src/default-native.css` from preset source; do not edit it by hand.
- Keep engine execution and build integration behavior at their owners.
- Keep all ten keyframes in native CSS outside `@theme`; their owning `theme.css` explicitly opts into `@prune native`. Generate the preset through the import graph so file policy and definition identities match project compilation.

## Validation

For behavior changes, use the focused tests below. Run lint for package changes; type-check/build when types or package output change. AI-guidance-only edits need lint and the root context check.

```sh
bun run --filter @master/css-preset test
bun run --filter @master/css-preset lint
bun run --filter @master/css-preset type-check
bun run --filter @master/css-preset build
```

## Utility And Token Ownership

Token values live in `src/theme.css`. All 118 token definitions, 105 function utilities and 294 static utilities live in `src/utilities.css`. Rust reads explicit utility registrations and infers direct-value capabilities from their bodies; language/tooling `tokenFamilies()` exposes effective manifest metadata. Theme-only environments must load utilities or author their own. Do not edit generated projections.

Author recipes in the stable `src/utilities.css` entrypoint using `@utility`. Only used classes and delivered native `@apply` roots emit CSS/resources. General parameter recipes require static arguments; token patterns bind symbolic token values. Grid counts and spans must be positive integers. Each token mapping has one canonical prefix. The font-family, font-size and font-weight namespaces share `font-*`; duration and easing share `transition-*` and `animation-*`. Delays retain distinct prefixes. A key must identify one namespace; ambiguity emits no CSS and requires a native declaration or distinct key. Metadata entries use prefix plus namespace. `text-*` is the explicit `@utility text-(--text <string>)` key recipe with explicit typography companion tokens; it is never a color alias. Direct declarations are `(property:value)` heads with full native property names. The 292 fixed utilities (`block`, `hidden`, `items-center`, `text-center`, `mx-auto`, `b-solid`, `whitespace-nowrap`, `w-full`, `order-first`, `pill`, …) are plain static `@utility` definitions that each emit exactly one declaration; do not add aliases, zero aliases such as `m-0`, synonyms, implied declarations or engine built-ins for them. Border and outline styles set only the style. The 100 direct-value functions take one `<number>` (`order` an `<integer>`): 97 lengths emit `calc(var(--value) * 1px)` and `grow`, `shrink` and `order` emit `var(--value)`; other units and dynamic values stay native declarations. Vendor declaration pairs belong to Rust output rules and apply to every utility declaration alike.

The runtime keeps unused IR definitions for future DOM classes. Compiler-only parsing must not enter runtime bundles. No TypeScript semantic fallback is allowed.

## Refined preset contract

The preset contains 517 definitions: 118 token definitions (117 direct-value families and the `text` recipe), 105 function utilities (100 direct-value functions and five grid and line-clamp recipes) and 294 static utilities (292 fixed utilities, `sr-only` and `truncate`). Fixed behavior is a static utility, not a token: the 52 `full`, `fit`, `max` and `min` sizes of `w`, `h`, `size-x`, `size-y`, their `min-`/`max-` forms and `basis` emit `100%`, `fit-content`, `max-content` and `min-content`; `order-first`/`order-last` emit `-999999`/`999999`; `pill` emits only `border-radius: calc(infinity * 1px)`. No `--container-full`-style, `--radius-pill` or `--order-*` token and no `order-(--order)` family exist; same-named project tokens never override these statics, and projects may still declare their own tokens or utilities. Gap axes are `col-gap` and `row-gap` (token patterns and functions); other `x`/`y` names are unchanged. Color families use the full `color` namespace: `bg-surface-base`, `fg-text-muted`, `b-line-divider`; the role is part of the token key. Ten native keyframes live in `theme.css` under `@prune native` and are absent from unused native output. Migration `rc-preset` resolves the saved Manifest v3 token identities and preserves custom mixins.

## Palette boundary

`colors.css` defines exactly 23 families of 13 steps, one fixed alias per family, one `--color-text-<family>` alias per family, and the surface, line and text roles. The preset palette is a functional baseline, not a curated collection; aesthetic or material palettes belong in project `@theme` tokens. A new default family must be perceptually distinct from every existing family across its steps, must not take a name whose established CSS named-color or ecosystem palette meaning differs from its values, and must serve a role that project tokens or relative color syntax cannot. The eight unreleased natural material families were removed under this rule.

The shadow scale follows the same boundary. `--shadow-xs` … `--shadow-2xl` converge (each layer doubles offset and blur and pulls its spread in by half) and `--shadow-inset` is their sunken counterpart; `tests/design-tokens.test.ts` holds that geometry. Material light such as top highlights, extra contours or tray and stage surfaces belongs in project tokens, as the site's design system does.

`zinc` is the one deliberate exception to step-by-step distinctness: it is the interface neutral that the default surface, line and text roles use. It sits between achromatic `gray` and the bluer `neutral` with a faint metallic cast (hue 265, chroma at most 0.003) and a lightness curve tuned for surfaces, denser at the light end. `tests/design-tokens.test.ts` holds that cast, the monotonic lightness and the WCAG contrast of the default roles; change those roles only with the contrast checks.

## Conditions and wrappers

`src/media.css` owns eleven breakpoints, their eleven `--max-*` complements (`not (--md)`, so a redeclared breakpoint moves both) and six preference/orientation custom media queries. `src/container.css` owns thirteen `@custom-container` widths (`--3xs` 16rem to `--7xl` 80rem) and their `--max-*` complements, used as `@container(--md)` or `@container(card_--md)`; bare `@name` suffixes stay custom media, and `--container-*` tokens size elements without supplying thresholds. `theme.css` alone supplies no media. Use `@media(print)`/`@media(screen)`, `@motion-safe`/`@motion-reduce`, and explicit `@layer(base|defaults|components|utilities)` class suffixes. `@starting-style` is built into the engine. Use `@mixin` with `@contents` and `@apply(--name)` for custom selector or conditional wrappers; no variant registry or aliases remain. Layers belong at the call site.

## Atomic class authoring

The preset `@utility animate-(--animate)` pattern defines the direct-value family for `animation`, using the `animate` namespace. Each `--animate-name` token contains a complete native shorthand. Preset values include their duration and infinite repetition; custom values use native CSS defaults. The utility forwards the shorthand unchanged; there is no companion-setting mechanism. Use full-property declarations such as `(animation-duration:var(--duration-fast))` for overrides; token longhands follow the general order and may be reset by the shorthand. Engine declarations have no shorthand priority or value inference.

Browser regression for base-style decisions is separate from unit tests:
`bun run --filter @master/css-preset vitest run --config vitest.e2e.config.ts`.
It requires Playwright Chromium, Firefox and WebKit and checks both defaults and explicit opt-in classes.
