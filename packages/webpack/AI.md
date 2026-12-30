# AI Notes For `@master/css-webpack`

## Responsibility

`@master/css-webpack` provides a Webpack integration plugin based on `MasterCSSScanner`, `webpack-virtual-modules`, and build-tool runtime injection.

It accepts `static`, `runtime`, `prerender`, and `progressive`. The plugin generates the same stylesheet in `prerender` as in `static`; an external server renderer owns any CSS generated from HTML and its page hydration data.

## Owns

- Webpack plugin integration.
- Runtime mode script injection and runtime/program preload for HTML assets emitted by the Webpack compilation.
- Virtual module update orchestration.
- Webpack style CSS loader behavior.

## Does Not Own

- Scanner extraction behavior.
- Engine CSS generation.
- Project manifest loading protocol.
- Framework-specific lifecycle behavior.

## Public Surface

- Root Webpack plugin export.

## Key Files

- `src/index.ts`
- `src/plugin.ts`
- `src/options.ts`
- `src/runtime.ts`, `src/progressive-runtime.ts`, `src/backfill-runtime.ts`
- `src/stylesheet-loader.ts`
- `src/plugins/*`

## Risk Areas

- Module source detection depends on Webpack internals.
- Virtual module updates affect static CSS output.
- `.scss` and `.sass` files reach the stylesheet loader after sass-loader, so the host's Sass options and package imports apply (`utils/sass-loader-order.ts`). Only a Master entry written in Sass is composed before sass-loader.
- Production static builds flatten each host CSS asset's stylesheet graph with Rust `renderStylesheetBundle({ inlineImports: true })` and emit only fragments a retained import still reaches (`utils/build-stylesheet-delivery.ts`). Development replaces the slot with inline generated CSS.
- Runtime HTML mutation only covers compilation HTML assets; do not claim devServer static file mutation.
- Script/preload tags must match Webpack output type: `modulepreload` for module output and `preload as="script"` for classic output.
- Tests are sparse, so behavior changes need coverage.
- Browser entries import `virtual:master-css-program` (lazily in progressive mode and with `backfill`), never the manifest. Manifests and programs emitted as assets (any `mode` but `development`) omit `source` provenance through `toProductionManifestJSON`; development inline modules keep it. Only program and manifest assets that the compilation's virtual modules reference are emitted (`program-assets.ts`, `manifest-json-assets.ts`).
- Virtual module id behavior must stay compatible with configured scanner options.
- Runtime, preload, mode default, and cascade-layer changes must be audited against Vite, Next, Nuxt, and Astro so integration behavior does not drift.

## Safe Changes

- Focused Webpack plugin fixes.
- Virtual module tests.
- Loader behavior tests.

## Dangerous Changes

- Duplicating scanner logic here.
- Replacing `MasterCSSScanner` as the source of extraction behavior.
- Changing virtual module id behavior casually.
- Injecting runtime through app source rewrites instead of Webpack asset/entry orchestration.

## Validation

```sh
bun run --filter @master/css-webpack test
bun run --filter @master/css-webpack lint
bun run --filter @master/css-webpack type-check
bun run --filter @master/css-webpack build
```

Run the Webpack example build when plugin behavior changes.
