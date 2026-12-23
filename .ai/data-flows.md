# Data Flows

## Class To CSS

```txt
class string
  -> Rust EngineSession.ensure_class_rules(batch)
  -> match native declarations and explicit Manifest v6 utility registrations; expand native mixins for CSS reuse
  -> parse values, variables, selectors, and conditions
  -> calculate stable priority and layer indexes
  -> insert retained token declarations and transitive dependencies
  -> transition / snapshot / resource IR
  -> @master/css TypeScript host applies CSS text or CSSOM mutations
```

Main files:

- `crates/mastercss-engine/src/session.rs`
- `crates/mastercss-engine/src/utility.rs`
- `crates/mastercss-engine/src/condition.rs`
- `crates/mastercss-engine/src/generation.rs`
- `packages/css/src/engine/bound-engine.ts`
- `packages/css/src/engine/create-engine.ts`

Risks:

- Matching changes alter valid/invalid class behavior.
- Priority changes alter cascade outcomes without changing declarations.
- Selector or condition changes affect runtime, server, scanning, language tooling,
  and ESLint.
- CSS bytes, layer order, and keyframe placement are behavioral contracts.

Manifest envelopes are v6; hydration manifests are v5; transition and engine snapshot envelopes are v5. Executable data must carry
`languageVersion: 18` (binding ABI 35, program 2). Reject missing or unsupported language versions before
semantic execution. Native declaration output does not depend on host support
callbacks. CSS value checking belongs to compiler/tooling report or strict
failure policy, and browser support is a separate observation.

Conditions retain their ordered native wrappers and authored units.
Custom media names and mixin names are independent. The engine reserves the starting-style media name. Wrapper mixins use the same ordered contents IR as stylesheet applications; layers remain at call sites. Top-level `@theme` contains only token declarations. Tokens lower to ordered `:root,:host` runs. `static` retains tokens and their resources; `inline` substitutes the winning declaration value once in Master-generated declarations. Native selectors and conditions remain outside `@theme`, preserve their delivery, and do not register utility tokens. Reference-only static tokens supply context without unconditional output roots. Native keyframes share per-file preserve/prune policy with native classes: preserved ones stay native and verbatim and are never emitted, while `@prune native` makes them on-demand definitions that the engine emits like tokens, wrapped in their declared conditions and named layers. Exact-name `@safelist keyframes` creates roots; references and base manifests supply definitions on demand, and emitted globals deduplicate what another output delivers. Definition IDs preserve same-name resources and import occurrences. Preset adaptive colors and shadow colors use native light-dark(); both branches remain live, and color-scheme is ordinary CSS. General hue aliases are fixed swatches.

## CSS Authoring To Manifest

```txt
project CSS containing @import "@master/css"
  -> Rust project policy discovers and merges entries
  -> @master/css-compiler/project supplies filesystem and package resolution
  -> Rust compiler parses directives and native CSS
  -> Rust compiler lowers Manifest v6 plus native CSS results
  -> compiler / integrations / ESLint / language-server share that manifest
  -> Rust engine executes the manifest
```

Main files:

- `packages/compiler/src/project/entries.ts`
- `packages/compiler/src/project/manifest.ts`
- `packages/compiler/src/index.ts`
- `crates/mastercss-project/src/lib.rs`
- `crates/mastercss-compiler/src/directives.rs`
- `crates/mastercss-compiler/src/manifest/`
- `crates/mastercss-compiler/src/lower/`

Risks:

- Only `@import "@master/css"` identifies a project entry; it loads the full preset.
  Hosts also pass the default build manifest as base, so merges must stay idempotent:
  re-declared theme rules and variable values replace identical base copies, keyframes by ID.
- Package CSS entrypoints must not accidentally identify themselves as project roots.
- Import-graph order and manifest merge order affect every consumer.
- Mixin expansion and recipe sorting affect generated CSS and cascade behavior. Within a tier, rules sort recipes, then named atomic utilities by property family and coverage, then native declarations (`ordering.rs`); an `@apply` class sorts each outer condition branch by its head and outer suffixes only. Native @apply roots pin their expanded token closure through emittedGlobals; unreferenced definitions are not roots.
- Virtual ids and generated JavaScript module source are private official-integration
  protocol, not project semantics.

## Build-Time Scanning And Stylesheets

```txt
source files or build-tool modules
  -> @master/css-tooling/scanner
  -> Rust built-in extraction plus private official Vue/Svelte adapters
  -> owner-scoped source replacement and shared class reference counts
  -> Rust classification and engine transition
  -> @master/css-compiler/project discovers managed CSS entries
  -> @master/css-compiler/stylesheet compiles directives and native CSS
  -> combine manifest, native CSS, generated CSS, and emitted-global metadata
  -> official adapter publishes virtual CSS and manifest assets
```

Main files:

- `packages/tooling/src/scanner/core.ts`
- `packages/tooling/src/source/session.ts`
- `packages/compiler/src/stylesheet/index.ts`
- `packages/vite/src/modes/static.ts`
- `packages/webpack/src/plugin.ts`
- `packages/next/src/build-state.ts`
- `crates/mastercss-scanner/src/lib.rs`
- `crates/mastercss-source/src/lib.rs`

Risks:

- False positives increase CSS output; false negatives omit required CSS.
- Static rendering cannot infer arbitrary truncated dynamic strings.
- Source adapters are first-party implementation details, not a public registration API.
- Markdown/MDX AST extraction excludes prose, fences, inline code and frontmatter; live examples have parented virtual sources. Parse failure never becomes an empty update or raw fallback.
- `scanSource` replaces; `removeSource` withdraws virtual descendants; `reconcileSources` replaces exact owner membership. Native registrations and safelists have explicit owners.
- Node discovery shares project/workspace `.gitignore` policy. Explicit excludes and current build outputs win over includes.
- Stylesheet import order, extraction directives, and native CSS pruning affect exact bytes.

## Runtime

```txt
document or shadow root
  -> MasterCSSRuntime.start({ manifest, emittedGlobals, root, hydrationManifest, engine })
  -> resolve hydration data; defer the engine when style#master-css has a non-empty hydration manifest
  -> runtime.observe()
  -> deferred: track class counts against the hydration manifest's classNames (rendered classes, then rule-free classes in the page's rule selectors and in project selectors); leave the CSSOM untouched
  -> first uncovered class, ready(), rule API, refresh() or idle startup: import the engine and the project manifest
  -> register emitted variable and managed keyframe counts; replace the complete external snapshot on HMR
  -> find or create style#master-css
  -> replay classNames in order, verify engine CSS against the pre-rendered CSSOM, or connect current classes; reconcile classes counted while deferred
  -> MutationObserver detects class and subtree changes
  -> class reference counts change
  -> browser engine transition
  -> add/remove native CSS rules in stable order
```

Main files:

- `packages/runtime/src/core.ts`
- `packages/runtime/src/host.ts`
- `packages/runtime/src/hydration.ts`
- `packages/runtime/src/mutation.ts`
- `packages/runtime/src/startup.ts`
- `packages/runtime/src/layer.ts`
- `packages/runtime/src/utility-layer.ts`
- `packages/runtime/src/class-tracker.ts`

Risks:

- Hydration must reconstruct the same virtual state as fresh execution.
- A deferred engine must reach the same state as one started eagerly; TypeScript only records usage until the engine reconciles it.
- Native CSSRule order must match Rust priority and stable layer order.
- Reference-count errors can leak rules or remove active rules.

## Language Tooling

```txt
document text + cursor / requested range
  -> @master/css-tooling/language Rust session
  -> versioned UTF-16 analysis, completion, inspection, color, formatting, and edit IR
  -> @master/css-language-service maps IR to editor document values
  -> @master/css-language-server maps service results to LSP
  -> @master/css-vscode supplies extension lifecycle and active highlighting
```

Main files:

- `packages/tooling/src/language/session.ts`
- `packages/tooling/src/language/binding-session.ts`
- `crates/mastercss-language/src/lib.rs`
- `packages/language-service/src/core.ts`
- `packages/language-service/src/shiki.ts`
- `packages/language-server/src/core.ts`

TextMate and Shiki presentation assets live in language-service. Framework-neutral
class policy and source ranges stay in Rust tooling sessions.

## Lint And Diagnostics

```txt
class list or project inputs
  -> Rust lint / scanner / report sessions in @master/css-tooling
  -> tooling reports CSS syntax/value knowledge without filtering emitted rules
  -> @master/eslint-plugin-css adapts diagnostics and edit plans to ESLint
  -> @master/css-compiler/diagnostics orchestrates complete project inspection
  -> CLI and MCP format or transport the report
```

Policy, sorting, classification, and report shape stay in Rust. ESLint visitors, CLI
output, and MCP transport must not reproduce those semantics.
