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

Results are immutable snapshots. The HTML parser, DOM representation, native render
session, and live CSS state are internal.

## Key Files

- `src/render.ts`
- `src/render-html.ts`
- `src/html-render-session.ts`
- `src/create-server-renderer.ts`
- `src/parse-html.ts`, `src/html-parser.ts`, `src/source-handler.ts`, `src/source-edits.ts` (internal)

## Risk Areas

- HTML entity decoding in class names.
- Existing `style#master-css` replacement.
- Injecting into documents without `<head>` or `<html>`.
- Source offsets: elements whose closing tag is omitted, unclosed placeholders, and pages that end inside a tag.
- Fixture `generated.css` output changes.
- Hydration manifest v5 `classNames`: rendered rule-producing classes in rule order, rendered classes without rules, rule-free classes referenced by the page's generated rule `selectorText` (`EngineSession::class_names_without_rules_in()`), then rule-free classes referenced by project selectors (`selector_class_names_without_rules()`, computed once per render session). A missing class makes a progressive page start its runtime engine; a reordered one changes resource discovery. Whether to inject or externalize the manifest follows the snapshot's rules.

## Constraints

- Keep CSS generation semantics in the engine.
- Preserve sorted CSS output.
- Update existing `style#master-css` instead of injecting duplicates.
- Take positions from `src/html-parser.ts`: htmlparser2 ends a closing tag at its name, so the token after `</title >` would start inside the tag.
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
