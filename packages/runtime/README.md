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
<p align="center">Browser runtime for Master CSS</p>

<p align="center">
  <a aria-label="GitHub release (latest by date including pre-releases)" href="https://github.com/master-co/css/releases">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=212022&label=&style=for-the-badge&logo=github&logoColor=fff">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=f6f7f8&label=&style=for-the-badge&logo=github&logoColor=%23000">
      <img alt="GitHub release" src="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=f6f7f8&label=&style=for-the-badge&logo=github">
    </picture>
  </a>
  <a aria-label="NPM Package" href="https://www.npmjs.com/package/@master/css-runtime">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/npm/dm/@master/css-runtime?color=212022&label=%20&logo=npm&style=for-the-badge">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/npm/dm/@master/css-runtime?color=f6f7f8&label=%20&logo=npm&style=for-the-badge">
      <img alt="NPM package ( download / month )" src="https://img.shields.io/npm/dm/@master/css-runtime?color=f6f7f8&label=%20&logo=npm&style=for-the-badge">
    </picture>
  </a>
  <a aria-label="JSDelivr" href="https://www.jsdelivr.com/package/npm/@master/css-runtime">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/jsdelivr/npm/hm/@master/css-runtime?color=212022&label=%20&logo=jsdelivr&style=for-the-badge">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/jsdelivr/npm/hm/@master/css-runtime?color=f6f7f8&label=%20&logo=jsdelivr&style=for-the-badge">
      <img alt="JSDelivr hits (npm scoped)" src="https://img.shields.io/jsdelivr/npm/hm/@master/css-runtime?color=f6f7f8&label=%20&logo=jsdelivr&style=for-the-badge">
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
npm install @master/css-runtime
```

The [rendering modes](https://css.master.co/guide/rendering-modes) that use this package are `runtime` and `progressive`. The `static` and `prerender` modes deliver generated CSS without a Master CSS browser runtime; [`startBackfill()`](#startbackfill) adds the classes their CSS lacks.

Initialize the runtime with the project's runtime program and emitted global CSS state provided by an official integration:

```js
import { MasterCSSRuntime } from '@master/css-runtime'
import program from 'virtual:master-css-program'
import emittedGlobals from 'virtual:master-css-emitted-globals'

const cssRuntime = await MasterCSSRuntime.start({ program, emittedGlobals })
cssRuntime.observe()
```

The runtime program is the project manifest compiled for the browser engine. Integrations compile it at build time; other Node build steps can call `compileRuntimeProgram(manifest)` from `@master/css/node`. Browsers cannot compile manifests.

Apps that only use the default preset and have no Master CSS bundler integration can import its program from the runtime package:

```js
import { MasterCSSRuntime } from '@master/css-runtime'

const cssRuntime = await MasterCSSRuntime.start({
  program: () => import('@master/css-runtime/default-program').then(module => module.defaultProgram)
})
cssRuntime.observe()
```

## CDN IIFE

Use the CDN runtime for a plain HTML page with the default preset. Keep the script, compiled program and base stylesheet pinned to the same release. This example uses version `2.0.0`.

```html
<!DOCTYPE html>
<html lang="en" hidden>

<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="preload" as="style" href="https://cdn.master.co/css-preset@2.0.0/src/base.css">
  <link rel="preload" as="script" href="https://cdn.master.co/css-runtime@2.0.0">
  <link rel="preload" as="fetch" crossorigin href="https://cdn.jsdelivr.net/npm/@master/css-runtime@2.0.0/dist/default-program.bin">
  <link rel="stylesheet" href="https://cdn.master.co/css-preset@2.0.0/src/base.css">
  <script src="https://cdn.master.co/css-runtime@2.0.0"></script>
</head>

<body>
  <h1 class="m-2xl italic font-5xl font-heavy fg-text-strong">Hello World</h1>
</body>

</html>
```

The IIFE starts automatically and registers the document runtime as `globalThis.masterCSSRuntime`. It starts the engine and program download immediately, then waits for the initial document to finish parsing before observing classes and revealing the page. The bundle includes the JavaScript engine. The Master CDN and jsDelivr npm package entries load `dist/default-program.bin` inside that package; explicit `.js` URLs load `default-program.bin` beside the script. Keep both artifacts from the same build.

The program is fetched binary data, so its preload uses `as="fetch" crossorigin`, including on the same origin. The classic script preload uses `as="script"`. For `cdn.master.co`, both the binary preload and runtime fetch use its jsDelivr destination directly, because the Master CDN redirect does not carry CORS headers. The CDN must serve the program with CORS headers. No Wasm is loaded and no code is evaluated from strings, so a page needs neither `wasm-unsafe-eval` nor `unsafe-eval`.

## Content Security Policy

The runtime writes its rules to a style element, which a policy without `'unsafe-inline'` applies only with a nonce. It uses the nonce of the first element in the document that has one, such as the script that loads it or the `<meta property="csp-nonce">` of Vite:

```html
<!-- Content-Security-Policy: script-src 'nonce-R4nd0m'; style-src 'self' 'nonce-R4nd0m'; connect-src 'self' -->
<script nonce="R4nd0m" src="/master-css/global.min.js"></script>
```

Pass `MasterCSSRuntime.start({ nonce })` when no element of the page carries it. `connect-src` allows the program, and the external hydration manifest of a progressive page. From the CDN, allow it and its jsDelivr redirect target for scripts, stylesheets and connections.

`startBackfill()` adds its rules to a constructed stylesheet and needs no nonce.

The optional `hidden` attribute prevents the unstyled first paint. Handled startup failures, including a three-second timeout, reveal the content. If the runtime script itself cannot load or JavaScript is disabled, it cannot remove `hidden`; omit it when content must remain readable or use static CSS.

Load the script with `defer` on a page that carries pre-rendered CSS and a hydration manifest. A blocking script in the `<head>` runs before that CSS is parsed, so it downloads the program even when the page never needs it; it still hydrates the CSS once the document is parsed.

### One script

`dist/standalone.min.js` is the same runtime with the default program inside, about 50 KB with Brotli. It makes no request, so it also works from `file://`, under a policy without `connect-src`, and inlined into the page:

```html
<script src="https://cdn.jsdelivr.net/npm/@master/css-runtime@2/dist/standalone.min.js"></script>
```

A page whose CSS is pre-rendered is better served by the two files: it never downloads the program unless it needs it.

To try a local build, serve `packages/preset/src/base.css`, `dist/global.min.js`, and `dist/default-program.bin` in one directory. Replace the corresponding URLs above with relative URLs. The IIFE does not read global options or custom programs. Use ESM `await MasterCSSRuntime.start({ program, emittedGlobals })` for custom inputs.

## API

### `MasterCSSRuntime`

```ts
import { MasterCSSRuntime } from '@master/css-runtime'
import program from 'virtual:master-css-program'

const cssRuntime = await MasterCSSRuntime.start({ program })
cssRuntime.observe()
```

`MasterCSSRuntime` is the DOM/CSSOM host around an engine session; browsers execute the runtime program with the JavaScript engine, whose CSS output matches the Rust engine. Public state is available only through `snapshot()` and the readonly global facade.

| API | Type | Description |
| --- | --- | --- |
| `MasterCSSRuntime.start(options)` | `Promise<MasterCSSRuntime>` | Initializes or reuses the runtime for `options.root`. |
| `ready()` | `Promise<this>` | Starts the engine if it is deferred and resolves when it is ready; rejects when engine startup fails, or with `RUNTIME_DISPOSED` after `dispose()`. |
| `observe()` | `this` | Observes class attribute changes. Throws `RUNTIME_DISPOSED` after `dispose()`. |
| `disconnect()` | `this` | Stops observation and clears non-hydrated runtime state. A pending engine startup continues. |
| `refresh(program?, emittedGlobals?)` | `this` | Replaces the runtime program and, when provided, the emitted global CSS state; without a program it re-executes the current one. A deferred or failed runtime starts its engine from the new inputs; during engine startup the refresh is applied once the engine is ready. |
| `ensureClassRules(classNames)` | `MasterCSSEngineTransition` | Synchronously ensures rules for a readonly class-name collection. |
| `deleteClassRules(classNames)` | `MasterCSSEngineTransition` | Synchronously deletes rules for a readonly class-name collection, bypassing retention. |
| `snapshot()` | `MasterCSSRuntimeSnapshot` | Returns frozen class rules, usage counts, layers, CSS text, binding, engine state, and hydration state. |
| `binding` | `'js' \| 'native' \| 'wasm' \| undefined` | The engine binding: `'js'` in browsers; `undefined` until the engine is ready. |
| `dispose()` | `void` | Idempotently releases observation, CSSOM state, and the binding session, and cancels a pending engine startup. |

| Option | Description |
| --- | --- |
| `program` | The runtime program as a `Uint8Array` or `ArrayBuffer`, or `() => Promise<Uint8Array \| ArrayBuffer>` to load it only when the engine starts. Required. |
| `emittedGlobals` | Variables and keyframes already emitted by the project CSS entry. |
| `hydrationManifest` | Explicit page hydration data. Without it, `start()` reads inline or external hydration data from the document. |
| `root` | The `Document` or `ShadowRoot` to observe; defaults to `document`. |
| `engine` | `'eager'` starts the engine during `start()`. `'deferred'` waits for the first class that the page hydration manifest does not cover. Defaults to `'deferred'` when `style#master-css` has a valid, non-empty hydration manifest, and `'eager'` otherwise. |
| `enginePrefetch` | `'none'` (default) starts a deferred engine only when it is needed. `'idle'` starts it during browser idle time, including the engine module and runtime program downloads, so later uncovered classes do not wait. |
| `binding` | `'auto'` (default), `'wasm'`, or `'native'`. Browsers execute programs with the JavaScript engine and reject `'wasm'` and `'native'`, which run in Node. |
| `startupTimeoutMs` | Fails hydration data loading or engine startup that takes longer than this with `RUNTIME_STARTUP_TIMEOUT`. |
| `onDiagnostic` | Receives startup and engine startup diagnostics. |

### Progressive hydration

```ts
import { MasterCSSRuntime } from '@master/css-runtime'

const cssRuntime = await MasterCSSRuntime.start({
  program: () => import('virtual:master-css-program').then(module => module.default),
})
cssRuntime.observe()
```

`start()` resolves explicit, inline, or external hydration data before returning. When `style#master-css` has a valid, non-empty hydration manifest, the engine is deferred: `start()` does not load the engine module or the runtime program, and the runtime leaves the pre-rendered CSSOM untouched while it tracks class usage. The hydration manifest's `classNames` lists every server-rendered class, including ordinary authored CSS classes that generate no Master CSS rules, and classes that selectors reference without generating rules: state classes such as `active` in the page's generated rules, and project selector classes such as a `dark` mode class a page script adds. The first connected class outside that list starts the engine. The runtime then replays the listed classes in the engine, verifies the pre-rendered CSS against its output, generates the uncovered classes, and releases hydrated classes that are no longer connected. A page whose classes are all pre-rendered never downloads the engine.

Pre-rendered CSS stays in the document after `disconnect()` and `dispose()`. Once an engine has worked on it, some of its rules may be released, so the next `start()` on the same `style#master-css` starts the engine at once to verify the CSS, and rebuilds it when it no longer matches.

`snapshot().engine` reports `'deferred'`, `'loading'`, `'ready'`, or `'failed'`. While the engine is deferred or loading, `ensureClassRules()` and `deleteClassRules()` throw `RUNTIME_ENGINE_NOT_READY` and start the engine; call `await cssRuntime.ready()` before using them. Until the engine is ready, `snapshot().classRules` lists connected classes with their usage counts and no rules, `cssText` comes from `style#master-css`, and no layers are reported. If engine startup fails, `onDiagnostic` receives the failure, pre-rendered CSS stays in place, and classes outside the hydration manifest remain unstyled. Rule APIs keep throwing `RUNTIME_ENGINE_NOT_READY` without restarting the engine; `refresh()` or a new `start()` retries.

`emittedGlobals` tells the runtime which variables and keyframes were already emitted by the project CSS entry, so future dynamic classes can reuse them without inserting duplicate global CSS. These counts are cumulative for the lifetime of the runtime and cannot be unregistered.

Concurrent `start()` calls for the same root share one startup. The first call's program, binding, engine options, timeout, and diagnostic callback remain authoritative; pending `emittedGlobals` counts are added together, and the last explicitly provided hydration manifest is used. Every caller resolves to the same fully coordinated runtime.

`globalThis.MasterCSSRuntime` keeps the constructor name and `globalThis.masterCSSRuntime` exposes the readonly facade, including `ready()`.

### `startBackfill()`

Generates the CSS of classes the page's stylesheets lack, on pages whose CSS a build or server delivers. A page starts with an observer of about 4 KB with Brotli and loads the engine and the program when the first missing utility class appears.

```ts
import { startBackfill } from '@master/css-runtime/backfill'
import classHeads from 'virtual:master-css-class-heads'

const backfill = startBackfill({
  program: () => import('virtual:master-css-program').then(module => module.default),
  classHeads
})
```

Integrations start it with [`backfill: true`](https://css.master.co/guide/rendering-modes#backfill). It reads the classes that the delivered Master CSS layers style, leaves those stylesheets alone, and adds its rules to a constructed stylesheet, which needs no `style-src` permission.

| Option | Description |
| --- | --- |
| `program` | The runtime program, or a function that loads it when the engine starts. Required. |
| `classHeads` | The names of the project's utilities and tokens, which tell their classes from others. Without them, any class the stylesheets lack loads the engine. |
| `root` | The `Document` or `ShadowRoot` to observe; defaults to `document`. |
| `onDiagnostic` | Receives a failure to load the engine; the next missing class tries again. |

`dispose()` stops it and removes the CSS it added. A stylesheet from another origin cannot be read without CORS; its classes count as missing.

## Related docs

- [General installation](https://css.master.co/guide/installation)
- [Using CDNs](https://css.master.co/guide/installation#cdn)
- [Runtime rendering](https://css.master.co/guide/rendering-modes#runtime-rendering)
