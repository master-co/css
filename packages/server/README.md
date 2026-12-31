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
<p align="center">Server-side HTML renderer for Master CSS</p>

<p align="center">
  <a aria-label="GitHub release (latest by date including pre-releases)" href="https://github.com/master-co/css/releases">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=212022&label=&style=for-the-badge&logo=github&logoColor=fff">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=f6f7f8&label=&style=for-the-badge&logo=github&logoColor=%23000">
      <img alt="GitHub release" src="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=f6f7f8&label=&style=for-the-badge&logo=github">
    </picture>
  </a>
  <a aria-label="NPM Package" href="https://www.npmjs.com/package/@master/css-server">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/npm/dm/@master/css-server?color=212022&label=%20&logo=npm&style=for-the-badge">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/npm/dm/@master/css-server?color=f6f7f8&label=%20&logo=npm&style=for-the-badge">
      <img alt="NPM package ( download / month )" src="https://img.shields.io/npm/dm/@master/css-server?color=f6f7f8&label=%20&logo=npm&style=for-the-badge">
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
npm install @master/css-server
```

`@master/css-server` owns HTML parsing and style/hydration injection. Every entry
requires an explicit `MasterCSSManifest`; class-only rendering belongs to
`@master/css/node`.

Use this package for the HTML step of the [`prerender` and `progressive` rendering modes](https://css.master.co/guide/rendering-modes). Both generate CSS from the rendered page. For `prerender`, pass `hydrationManifest: false`. For `progressive`, deliver the hydration manifest so the browser runtime can reuse the page CSS and generate rules for later classes.

## API

### `renderHTML()`

The one-shot API owns and releases its render session. Its result is an immutable
snapshot and does not expose DOM nodes, bindings, or disposable CSS state.
`result.html` is the input with only the `style#master-css` and hydration manifest
elements written; all other markup keeps its source text.

```ts
import { renderHTML } from '@master/css-server'

const result = renderHTML('<div class="text-center"></div>', {
  manifest,
  hydrationManifest: 'inject'
})

console.log(result.html)
console.log(result.cssText)
console.log(result.classNames)
console.log(result.diagnostics)
```

Under a Content Security Policy, `style#master-css` takes the nonce that the page's scripts carry. Pass
`nonce` when they have none.

### `createServerRenderer()`

Create a manifest-scoped renderer when one process renders multiple documents.
Generated rules are cached across calls while every call returns an independent
snapshot.

```ts
import { createServerRenderer } from '@master/css-server'

const renderer = createServerRenderer({ manifest })
const first = renderer.renderHTML('<div class="text-center"></div>')
const second = renderer.renderHTML('<div class="fg-red"></div>')

renderer.dispose()
```

Long-lived renderers cache up to 8192 unique classes before starting a new cache generation. Finite build jobs can pass `{ maxCachedClasses: Infinity }` and dispose the renderer when the build ends. Recreate the renderer whenever its manifest changes.

### `createHTMLRenderSession()`

Use one session per streaming document. `write()` accepts successive chunks and
`end()` returns the final transformed chunk plus the complete immutable snapshot.
The session owns its renderer and releases it after `end()`, failure, or `dispose()`.

```ts
import { createHTMLRenderSession } from '@master/css-server'

const session = createHTMLRenderSession({ manifest })
const firstChunk = session.write('<html><head>')
const final = session.end('</head><body class="block"></body></html>')
```

### `createHTMLTransformStream()`

Sends a page on while it is being rendered, with the CSS of each part in front of it. Use it with
renderers that stream, such as React's `renderToReadableStream()`:

```tsx
import { createHTMLTransformStream } from '@master/css-server'
import { renderToReadableStream } from 'react-dom/server'

const stream = await renderToReadableStream(<App />, { bootstrapModules: ['/client.js'] })

return new Response(stream.pipeThrough(createHTMLTransformStream({ manifest })), {
  headers: { 'content-type': 'text/html' }
})
```

It reads and writes `Uint8Array` chunks. The first style element ends the `<head>`; a one-line script
moves each later one there before React hydrates. Under a Content Security Policy, pass the response's
`nonce` for both. A server with many pages calls `renderer.createHTMLTransformStream({ nonce })` on one
`createServerRenderer()`.

Streamed pages carry no hydration manifest. Combine them with `static` CSS or
[`backfill`](https://css.master.co/guide/rendering-modes#backfill) for classes that appear later;
`progressive` pages need `renderHTML()` or `createHTMLRenderSession()`.

### `@master/css-server/edge`

The same stream for Cloudflare Workers, Deno Deploy and other hosts without native addons. It runs the
JavaScript engine on a compiled runtime program:

```ts
import { createHTMLTransformStream } from '@master/css-server/edge'
import program from 'virtual:master-css-program'

const response = await fetch(request)
return new Response(response.body.pipeThrough(createHTMLTransformStream({ program })), response)
```

Without a build integration, compile the program in a Node.js build step with
`compileRuntimeProgram(manifest)` from `@master/css/node`. Pass `emittedGlobals` when a stylesheet of
the page already delivers theme variables or keyframes.

Use official framework integrations when possible; they compose this package with manifest loading, source scanning, and runtime hydration.
