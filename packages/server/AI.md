# AI Notes For `@master/css-server`

## Responsibility

`@master/css-server` renders required CSS from HTML.

## Owns

- HTML parsing for server rendering.
- HTML class collection inputs for Rust render sessions.
- Rust render-session orchestration and hydration/resource IR mapping.
- Injection or update of `<style id="master-css">`.
- Accounting for the theme variables and native keyframes that inline styles and adapter-supplied linked stylesheets already deliver.
- Original link positions and same-origin child import publication through the host callback; Rust still owns resource selection.

## Does Not Own

- Engine CSS generation semantics.
- Runtime hydration or DOM observation.
- Static source scanning.
- Framework adapter lifecycle.

## Public Surface

- `renderHTML`
- `createServerRenderer` / `MasterCSSServerRenderer`
- `createHTMLRenderSession` / `MasterCSSHTMLRenderSession`
- `createHTMLTransformStream`, also as a method of the server renderer
- `./edge`: `createHTMLTransformStream` for hosts without the native engine, from a runtime program

Results are immutable snapshots. The HTML parser, DOM representation, native render
session, and live CSS state are internal.

## Key Files

- `src/render.ts`
- `src/render-html.ts`
- `src/html-render-session.ts`
- `src/create-server-renderer.ts`
- `src/html-stream.ts`, `src/edge.ts`
- `src/parse-html.ts`, `src/html-parser.ts`, `src/source-handler.ts`, `src/source-edits.ts` (internal)

## Risk Areas

- HTML entity decoding in class names.
- Existing `style#master-css` replacement.
- Injecting into documents without `<head>` or `<html>`.
- Source offsets: elements whose closing tag is omitted, unclosed placeholders, and pages that end inside a tag.
- Fixture `generated.css` output changes.
- Hydration manifest v5 `classNames`: rendered rule-producing classes in rule order, rendered classes without rules, rule-free classes referenced by the page's generated rule `selectorText` (`EngineSession::class_names_without_rules_in()`), then rule-free classes referenced by project selectors (`selector_class_names_without_rules()`, computed once per render session). A missing class makes a progressive page start its runtime engine; a reordered one changes resource discovery. Whether to inject or externalize the manifest follows the snapshot's rules.

## Streamed Pages

`src/html-stream.ts` sends a page on as it arrives, with a `<style data-master-css>` of the engine's CSS delta before the first tag that needs it. The first one starts with the layer order and goes to the end of the head; a small script beside each later one moves it there, so hydration finds the body React or another renderer wrote. The script removes itself in a microtask: Astro's client router walks a live list of the page's scripts and would skip the next one. A style cannot stand inside elements such as `select`, `svg`, `pre` or `colgroup`: their content waits for the closing tag. htmlparser2 closes a `select` at a `button` in it, so only the tag `</select>` ends the wait. Work is batched per macrotask. Streamed pages have no `id="master-css"` and no hydration manifest, so a runtime on them starts as on any page of linked CSS; pages that need `progressive` use `renderHTML`.

`src/edge.ts` must stay free of Node.js built-ins and of `@master/css/node`; `tests/edge-bundle.test.ts` bundles it with edge conditions and runs it without Node.js globals or WebAssembly. It does not count the resources of the page's inline styles; hosts pass `emittedGlobals`.

## Constraints

- Keep CSS generation semantics in the engine.
- Preserve sorted CSS output.
- Update existing `style#master-css` instead of injecting duplicates.
- Take positions from `src/html-parser.ts`: htmlparser2 ends a closing tag at its name, so the token after `</title >` would start inside the tag.
- `style#master-css` takes the `nonce` option, its own nonce, or that of the page's first script with one, so hosts that only put a nonce on scripts (SvelteKit, Nuxt modules) need no option. The hydration manifest is a data block, which no policy blocks.
- Edit the page source by offsets and never reserialize it: htmlparser2 follows neither the CDATA, script-escaping nor optional-tag rules of browsers, so a serialized page can differ from the authored DOM.
- Insert into the document's own `<head>`, or after the doctype when a page has neither `<html>` nor `<head>`.
- Replace the parser only for a demonstrated need.
- Treat `className` as HTML class only when required.

## Validation

For behavior changes, use the focused tests below. Run lint for package changes; type-check/build when types or package output change. AI-guidance-only edits need lint and the root context check.

```sh
bun run --filter @master/css-server test
bun run --filter @master/css-server lint
bun run --filter @master/css-server type-check
bun run --filter @master/css-server build
```

Fixture output lives in `tests/fixtures/**/generated.css`; update it only for intentional output changes.
