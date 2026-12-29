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

## Master CSS Next.js example

This App Router example uses `withMasterCSS()` from `@master/css-next` in its default `static` mode. `app/layout.tsx` imports the shared `app/globals.css` stylesheet.

Install and build the workspace packages from the repository root, then start the example:

```sh
bun install --frozen-lockfile
bun run build
cd examples/next.js
bun run dev
```

Open the URL printed by Next.js. From this directory, run `bun run build`, then `bun run start` to inspect the production server. Run `bun run lint` to check the example.

Next.js also supports `runtime`, `prerender`, and `progressive`. The adapter renders CSS into HTML produced during the build in `prerender` and `progressive`. See the [Next.js installation guide](https://css.master.co/guide/installation/nextjs).
