# AI Notes For `@master/css-astro`

## Responsibility

`@master/css-astro` adapts Master CSS to Astro. It wraps `@master/css-vite`, injects runtime code for runtime and progressive modes, and registers Astro middleware for `prerender` and `progressive` server rendering.

## Owns

- Astro integration entrypoints and options.
- Astro middleware for server-rendered HTML CSS injection.
- Astro-specific runtime manifest preload and hydration wiring.

## Does Not Own

- Vite mode semantics; keep behavior aligned with `@master/css-vite`.
- Core runtime behavior, CSS generation, scanning, or server rendering.
- Astro source extraction implementation; `@master/css-tooling/source` owns it.
- Vite's HTML prerender plugin, which would duplicate style injection.

## Astro Build Contracts

- Server environments load inline manifests: Astro renders server asset URLs as public paths and moves server assets into the client output before prerendering (`inlineServerManifests`). Client environments import the emitted runtime program asset, which runtime-mode static builds preload after the build (`runtime-preload.ts`).
- Class usage is scanned in every environment. Astro keeps one stylesheet file when its prerender and server environments bundle the same CSS modules, with the content of the server environment, so that environment also generates the classes the earlier one used (`shareServerClassUsage`).
- During a build, `astro:build:start` lends prerendering middleware the final client stylesheets (`prerender-stylesheets.ts`) so the hydration manifest accounts for linked CSS; rendered native imports publish under `_master-css/native/`. Deployed server routes render without stylesheet descriptions.
- `stream` (with `prerender`) pipes on-demand responses through the server renderer's transform stream, with the nonce of the response's `content-security-policy` header; pages Astro prerenders during a build keep one stylesheet.
- `backfill` injects the same page script as the runtime modes, which `@master/css-vite` resolves to the backfill bootstrap.
- Page CSS is processed only by the server environments, which Astro builds before the client. In runtime mode the client bundle's emitted globals also count the server environments' final emitted globals (`deliverServerEmittedGlobals`). Progressive pages carry their own emitted globals in their hydration manifests, so the client bundle keeps only its own there.

## Public Surface

- Default Astro integration export.
- `./middleware` subpath.

## Key Files

- `src/core.ts`
- `src/options.ts`
- `src/middleware.ts`
- `src/server.ts`
- `src/runtime-preload.ts`
- `src/output-stylesheets.ts`
- `src/prerender-stylesheets.ts`
- `src/index.ts`

## Risk Areas

- Runtime script injection can duplicate Vite runtime injection.
- Progressive and `prerender` modes depend on Astro middleware seeing HTML before it is sent or written.
- Tests are sparse, so integration behavior needs focused coverage or example validation.

## Safe Changes

- Focused Astro option or middleware fixes.
- Runtime/preload wiring fixes that stay aligned with Vite mode semantics.
- Tests or example validation for Astro integration behavior.

## Dangerous Changes

- Re-enabling Vite's HTML prerender plugin for Astro `progressive` and `prerender` without duplicate-style handling.
- Changing runtime, scanner, server, or CSS generation behavior in this package.
- Diverging mode defaults from `@master/css-vite`.

## Validation

```sh
bun run --filter @master/css-astro test
bun run --filter @master/css-astro lint
bun run --filter @master/css-astro type-check
bun run --filter @master/css-astro build
```

Validate with an Astro example when Astro rendering behavior changes.
