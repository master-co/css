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

## Master CSS Vite example

This example explicitly selects `masterCSS({ mode: 'static' })` from `@master/css-vite`. `src/main.ts` imports the shared `src/style.css` stylesheet.

Install and build the workspace packages from the repository root, then start the example:

```sh
bun install --frozen-lockfile
bun run build
cd examples/vite
bun run dev
```

Open the URL printed by Vite. From this directory, run `bun run build` to generate `dist/`, then `bun run preview` to inspect the production build.

Vite also supports `runtime`, `prerender`, and `progressive`. See the [Vite installation guide](https://css.master.co/guide/installation/vite) to choose a mode based on where class names first appear.
