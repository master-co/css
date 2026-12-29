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

## Documentation
Check out the official [documentation](https://css.master.co/guide/installation/svelte).

This example explicitly selects `masterCSS({ mode: 'progressive' })` from `@master/css-svelte/vite`, loads `virtual:master-css-runtime` in `src/hooks.client.ts`, and re-exports the named SvelteKit server `handle` from `@master/css-svelte/hooks.server`. The integration's default mode is `static`, which needs neither hook.

To use `runtime`, keep only the Master CSS client bootstrap. To use `prerender`, remove that bootstrap and create the server handle with `createMasterCSSHandle({ manifest, emittedGlobals, hydrationManifest: false })`.
