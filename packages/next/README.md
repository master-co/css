# @master/css-next

Next.js integration for Master CSS.

## Installation

```bash
npm install @master/css-next
```

## Usage

```js
import withMasterCSS from '@master/css-next'

/** @type {import('next').NextConfig} */
const nextConfig = withMasterCSS({
  /* your Next.js config */
})

export default nextConfig
```

## Modes

`@master/css-next` defaults to static rendering and supports these mode values:

| Mode | Description |
| --- | --- |
| `static` | Scans source files with `MasterCSSScanner` from `@master/css-tooling/scanner/node`, writes a generated stylesheet, and wires Master CSS stylesheet imports into Turbopack CSS processing. |
| `runtime` | Injects the browser runtime through the Next.js client instrumentation hook. Utility rules are generated in the browser. |
| `prerender` | Uses the Next.js Adapter API to add CSS to HTML produced by `next build`, without a browser runtime. |
| `progressive` | Adds initial CSS to build-time HTML and uses the browser runtime for later classes. The runtime can defer its engine until an uncovered class appears. |

The adapter does not process HTML produced by request-time SSR. On those routes, `static` can cover classes visible in source, and `runtime` or `progressive` can generate rules in the browser.

## Static rendering

In static mode, import the generated stylesheet from your app stylesheet:

```css
@import '@master/css';

.main {
  background-color: var(--color-primary);
}

@theme {
  --color-primary: #ff0000;
}
```

Static mode is the default. To select it explicitly:

```js
import withMasterCSS from '@master/css-next'

/** @type {import('next').NextConfig} */
const nextConfig = await withMasterCSS({
  /* your Next.js config */
}, {
  mode: 'static'
})

export default nextConfig
```

Static mode uses source-glob scanning as the correctness baseline. A Turbopack CSS loader replaces `@import '@master/css'` with generated CSS. Native CSS is preserved by default. Enable `pruneNativeCSS: true` for intentional project pruning, or use `@prune native;` for one source file. With integration-level pruning enabled, `@preserve native;` excludes one source file.

The generated entry can import companion stylesheets. Static mode publishes these stylesheets and referenced resources together for Turbopack, preserving source-relative resource URLs. Resource updates receive new filenames; earlier immutable assets remain available to builds already reading them. Static preparation rejects output failures so callers can retry after the cause is removed.

## Client types

Add `@master/css/client` to a project environment file when TypeScript imports Master CSS virtual modules.

```ts
/// <reference types="@master/css/client" />
```

## Runtime input imports

The integration exposes canonical project-level runtime input modules:

```ts
import manifest from 'virtual:master-css-manifest'
import program from 'virtual:master-css-program'
import emittedGlobals from 'virtual:master-css-emitted-globals'
```

Use these virtual modules when application code should receive the same manifest graph and emittedGlobals global CSS state discovered from the project CSS entry. Browser code passes `program`, the manifest compiled for the browser engine, to `MasterCSSRuntime.start()`; browsers cannot execute manifests. A CSS entry import with `?master-css-manifest` or `?master-css-program` returns that entry's manifest or program.

## Options

The `options` object is passed to `withMasterCSS(nextConfig, options)`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | Enables the integration. Use `false` to disable it. |
| `mode` | `'runtime' \| 'prerender' \| 'static' \| 'progressive'` | `'static'` | Next.js integration mode. |
| `runtime` | `boolean \| { enabled?: boolean; avoidFOUC?: boolean }` | `{ enabled: false }` | Enabled by runtime/progressive modes. Explicit enabled values must agree with the mode. `avoidFOUC` has no effect in Next.js. |
| `backfill` | `boolean` | `false` | With `static` or `prerender`, [generates the CSS of classes that first appear in the browser](https://css.master.co/guide/rendering-modes#backfill). A page loads the engine only when such a class appears. |
| `pruneNativeCSS` | `boolean` | `false` | Opts project-owned native CSS into pruning. |
| `scanner` | `MasterCSSScannerConfiguration` | `{}` | Scanner configuration for static mode. |
| `buildReport` | `boolean \| string` | `false` | Write a build report with rendered files. `true` writes `.next/master-css-build-report.json`; a string is resolved from `distDir`. |
| `debug` | `boolean` | `false` | Log rendered output details during `next build`. |
| `adapterOrder` | `'master-first' \| 'external-first'` | `'master-first'` | Adapter execution order when composing with another Next adapter. |

See the [Next.js installation guide](https://css.master.co/guide/installation/nextjs) for a full setup.
