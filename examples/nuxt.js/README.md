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

</div>

## Master CSS Nuxt example

This example registers `@master/css-nuxt` in `nuxt.config.ts` and uses its default `static` mode. The global style block in `app.vue` imports `@master/css`.

Install and build the workspace packages from the repository root, then start the example:

```sh
bun install --frozen-lockfile
bun run build
cd examples/nuxt.js
bun run dev
```

Open the URL printed by Nuxt. From this directory, run `bun run build`, then `bun run preview` to inspect the production build. Use `bun run generate` to produce a prerendered site.

Nuxt also supports `runtime`, `prerender`, and `progressive`. The module uses Nitro to render CSS from HTML in `prerender` and `progressive`. See the [Nuxt installation guide](https://css.master.co/guide/installation/nuxtjs).
