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

## Master CSS Webpack example

This example uses `MasterCSSPlugin` from `@master/css-webpack` in its default `static` mode, alongside `HtmlWebpackPlugin`. `src/index.js` imports the shared `src/style.css` stylesheet.

Install and build the workspace packages from the repository root, then start the example:

```sh
bun install --frozen-lockfile
bun run build
cd examples/webpack
bun run dev
```

Open the URL printed by Webpack. From this directory, run `bun run build` to generate the production files in `dist/`.

Webpack also supports `runtime` and can supply the browser runtime for `progressive`. When your server handles HTML, it supplies the rendered styles for `prerender` or `progressive`. See the [Webpack installation guide](https://css.master.co/guide/installation/webpack) for setup.
