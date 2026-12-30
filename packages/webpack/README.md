<br>
<div align="center">

<p align="center">
  <a href="https://css.master.co">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/master-co/css/main/assets/brand/master-css-github-dark.png">
      <img alt="Master CSS" src="https://raw.githubusercontent.com/master-co/css/main/assets/brand/master-css-github-light.png" width="100%">
    </picture>
  </a>
</p>
<p align="center">Webpack plugin for Master CSS</p>

<p align="center">
  <a aria-label="GitHub release (latest by date including pre-releases)" href="https://github.com/master-co/css/releases">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=212022&label=&style=for-the-badge&logo=github&logoColor=fff">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=f6f7f8&label=&style=for-the-badge&logo=github&logoColor=%23000">
      <img alt="GitHub release" src="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=f6f7f8&label=&style=for-the-badge&logo=github">
    </picture>
  </a>
  <a aria-label="NPM Package" href="https://www.npmjs.com/package/@master/css-webpack">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/npm/dm/@master/css-webpack?color=212022&label=%20&logo=npm&style=for-the-badge">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/npm/dm/@master/css-webpack?color=f6f7f8&label=%20&logo=npm&style=for-the-badge">
      <img alt="NPM package ( download / month )" src="https://img.shields.io/npm/dm/@master/css-webpack?color=f6f7f8&label=%20&logo=npm&style=for-the-badge">
    </picture>
  </a>
  <a aria-label="Follow @mastercorg" href="https://twitter.com/mastercorg">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/static/v1?label=%20&message=twitter&color=212022&logo=twitter&style=for-the-badge">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/static/v1?label=%20&message=twitter&color=f6f7f8&logo=twitter&style=for-the-badge">
      <img alt="Follow @mastercorg" src="https://img.shields.io/static/v1?label=%20&message=twitter&color=f6f7f8&logo=twitter&style=for-the-badge">
    </picture>
  </a>
  <a aria-label="GitHub Actions" href="https://github.com/master-co/css/actions/workflows/release.yml">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/github/actions/workflow/status/master-co/css/release.yml?branch=main&label=%20&color=212022&logo=githubactions&style=for-the-badge">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/github/actions/workflow/status/master-co/css/release.yml?branch=main&label=%20&color=f6f7f8&logo=githubactions&style=for-the-badge&logoColor=%23000">
      <img alt="GitHub release workflow" src="https://img.shields.io/github/actions/workflow/status/master-co/css/release.yml?branch=main&label=%20&color=f6f7f8&logo=githubactions&style=for-the-badge&logoColor=%23000">
    </picture>
  </a>
</p>

</div>

## Installation

```bash
npm install @master/css-webpack
```

## Usage

```js
import MasterCSSPlugin from '@master/css-webpack'

export default {
  plugins: [
    new MasterCSSPlugin()
  ]
}
```

The plugin accepts these four `mode` values:

| `mode` | What the Webpack plugin delivers |
| --- | --- |
| `static` (default) | Generates a stylesheet from source classes at build time. |
| `runtime` | Starts the browser runtime, which generates rules for classes as they appear. |
| `prerender` | Produces the same build output as `static`; a separate server renderer is needed to generate CSS from the rendered HTML. |
| `progressive` | Starts the browser runtime; a separate server renderer can add initial CSS and the page hydration manifest. |

With `static` or `prerender`, `backfill: true` also [generates the CSS of classes that first
appear in the browser](https://css.master.co/guide/rendering-modes#backfill). A page loads the engine only when such a class appears.

The browser runtime executes the project's runtime program, the
manifest compiled at build time: development inlines it, and production builds emit
it as a hashed `master-css-program.<hash>.bin` asset that runtime-mode HTML
preloads. In `progressive` mode, the runtime defers its engine when the server that
renders the HTML injects one, and loads the program only when the engine starts.

In `runtime` and `progressive` modes, when `output.filename` is fixed, uses only a build-wide hash, or is a callback,
the injected runtime entry uses its own content-hashed file under `_master-css/`.
Application filenames retain their configured behavior. Chunk-specific templates
such as `[name].js` or `[contenthash].js` also apply to the runtime entry.

## Client types

Add the client type reference when TypeScript source files import `virtual:master-utilities.css`, `virtual:master-css-manifest`, `virtual:master-css-program`, `virtual:master-css-emitted-globals`, `?master-css-manifest`, or `?master-css-program` modules:

```ts
/// <reference types="@master/css/client" />
```

## Stylesheet entry

Import the default stylesheet from your application CSS so the plugin can replace it with generated Master CSS:

```css
@import '@master/css';
```

The Webpack plugin uses `MasterCSSScanner` from `@master/css-tooling/scanner/node` for source scanning and writes generated CSS through virtual modules.

For production builds with `mode: 'static'` that emit CSS assets, the plugin
flattens managed stylesheet imports into the host CSS asset, so a page loads one
render-blocking stylesheet. Cascade order is unchanged: layer statements and the
rules of other modules in the same CSS chunk keep their positions, `layer()`,
`supports()` and media qualifiers become the equivalent `@layer`, `@supports`
and `@media` blocks, and empty stylesheets disappear. A stylesheet that keeps an
external import, a namespace, or an import under a qualifier stays a separate
`master-css-*` CSS asset, as do the imports before it in the same file, because
an `@import` cannot follow rules. Those CSS assets and the `master-css-resource-*`
files are emitted beside the host CSS asset; deploy them together. Changes to
imported CSS or resource contents participate in the entry CSS content hash.
Each emitted resource uses the same captured bytes for its filename and contents.
Later builds read a fresh snapshot, including changes made during publication.

The flattening step does not produce a source map, so a production CSS asset
that contains Master CSS has none, even with `devtool: 'source-map'`.
Development builds keep the map of the authored CSS in the same asset.

In production static watch builds, missing imported CSS or resources are
reported as compilation errors. Restoring those files triggers a new build.
Removing a managed stylesheet entry also releases its unused graph dependencies.
Watch builds reconcile the current module graph, including cached modules when
an import is restored. Shared resources and separately loaded project manifest
dependencies remain watched while they still have an active owner.
Each production static stylesheet keeps its own position in the host CSS chunk.
Separate entrypoints and lazy chunks receive their own native stylesheet graphs
and resources; lazy native styles take effect when their CSS chunk is loaded.

See the [Webpack installation guide](https://css.master.co/guide/installation/webpack) for a complete project setup.
