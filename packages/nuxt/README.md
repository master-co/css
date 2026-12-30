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
<p align="center">Nuxt module for Master CSS</p>

<p align="center">
  <a aria-label="GitHub release (latest by date including pre-releases)" href="https://github.com/master-co/css/releases">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=212022&label=&style=for-the-badge&logo=github&logoColor=fff">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=f6f7f8&label=&style=for-the-badge&logo=github&logoColor=%23000">
      <img alt="GitHub release" src="https://img.shields.io/github/v/release/master-co/css?include_prereleases&color=f6f7f8&label=&style=for-the-badge&logo=github">
    </picture>
  </a>
  <a aria-label="NPM Package" href="https://www.npmjs.com/package/@master/css-nuxt">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/npm/dm/@master/css-nuxt?color=212022&label=%20&logo=npm&style=for-the-badge">
      <source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/npm/dm/@master/css-nuxt?color=f6f7f8&label=%20&logo=npm&style=for-the-badge">
      <img alt="NPM package ( download / month )" src="https://img.shields.io/npm/dm/@master/css-nuxt?color=f6f7f8&label=%20&logo=npm&style=for-the-badge">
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
npm install @master/css-nuxt
```

## Usage

```ts
export default defineNuxtConfig({
  modules: [
    '@master/css-nuxt'
  ]
})
```

Import the default stylesheet from a global Vue style block:

```vue
<style>
@import '@master/css';
</style>
```

| `mode` | Where Master CSS generates utility rules |
| --- | --- |
| `static` (default) | Scans source and writes the rules to a stylesheet. |
| `runtime` | Generates rules in the browser for classes as they appear. |
| `prerender` | Uses Nitro to put rules for classes in the rendered HTML into `style#master-css`. |
| `progressive` | Uses Nitro for initial CSS and starts the browser engine when a class outside the page manifest appears. |

In `mode: 'runtime'`, the module publishes a hashed runtime program asset and preloads it with `<link rel="preload" as="fetch">` from the Nuxt document head when it also injects the client runtime plugin. To omit the browser runtime, choose `static` or `prerender`; `runtime: false` conflicts with `runtime` and `progressive` modes and is rejected.

`static` and `runtime` modes also work with `ssr: false`. `prerender` and `progressive` need server rendering for their initial CSS; with `ssr: false` the module warns, `prerender` generates no utility rules, and `progressive` only starts the browser runtime.

## Options

The module options extend `@master/css-vite` options.

```ts
export default defineNuxtConfig({
  modules: [
    ['@master/css-nuxt', {
      mode: 'progressive'
    }]
  ]
})
```

Default options:

| Option | Default | Description |
| --- | --- | --- |
| `enabled` | `true` | Enables the module. |
| `mode` | `'static'` | Selects `static`, `prerender`, `runtime`, or `progressive` rendering. |
| `scanner` | `{}` | Scanner configuration passed through to the shared Vite pipeline. |
| `runtime` | `{ enabled: false }` | Enabled by runtime/progressive modes. Explicit enabled values must agree with the mode. `avoidFOUC` has no effect in Nuxt, whose HTML is rendered by Nitro. |
| `backfill` | `false` | With `static` or `prerender`, [generates the CSS of classes that first appear in the browser](https://css.master.co/guide/rendering-modes#backfill). A page loads the engine only when such a class appears. |

See the [Nuxt installation guide](https://css.master.co/guide/installation/nuxtjs) for a full project setup.
