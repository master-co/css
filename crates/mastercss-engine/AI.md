# AI Notes For `mastercss-engine`

## Responsibility

Canonical Manifest v6 execution: class matching, values, selectors, conditions,
priority, resources, rule generation, snapshots, and transitions.

Sessions execute a `Program`. `compile_program` validates a manifest and encodes the
compiled program (`program.rs`); `EngineSession::create`/`from_manifest` compile,
encode and decode it, keeping the compact manifest JSON for `manifest_json`, and
`EngineSession::from_parsed_manifest` does the same for the compiler's typed
`MasterCssManifest` without keeping JSON. `EngineSession::from_program` decodes a
received encoding. `from_manifest` reuses the decoded `Program` of an identical
manifest text (`program_cache.rs`): sessions share it as `Arc<Program>`, and the one
in-place change, `rebuild` adding native animation variables, copies on write.
`ManifestProgram` shares a compiled manifest with hosts that create sessions from it
(`with_animation_variables` derives a manifest that differs only there).
`ensure_hosted_stylesheets_resources` registers a page's stylesheets with at most one
rebuild; `mastercss-render` defers registration until its state is read, because a
rebuild per stylesheet re-registered all earlier ones.
Both paths run `finish_program` for derived lookup state, so a host that starts from a
manifest executes exactly what a browser receiving the program executes. Sessions take
emitted globals as `EmittedGlobals` values; hosts that receive JSON use
`parse_emitted_globals`.

## Module Routing

- `session.rs`, `state.rs`: lifecycle, batch execution, snapshots, transition state.
- `utility.rs`, `value_syntax.rs`: utility lookup and value/declaration matching.
- `condition.rs`: custom media, variants, selectors, and conditional wrappers.
- `generation.rs`, `render.rs`: generated rule assembly and render IR. `render.rs` owns compatibility declarations for every utility declaration.
- `ordering.rs`: rule shape (recipe, named atomic, native) and the property family and coverage that `compare_rule_priority` sorts atomics by. Shapes come from the expanded structure before compatibility declarations and are stored in `RulePriorityIr` when a rule is generated.
- `mixin.rs`: the static mixin subset: definition validation, expansion of mixins and utility recipes, parameters and `ident()` folding. `validate_utility_identifiers` rejects recipe `ident()` that can never fold; only the compiler calls it, so manifests built before it still load and only the affected class stays invalid.
- `class_apply.rs`: `@apply` classes, one stored rule per outer condition branch; inner mixin selectors and conditions never raise the outer tier.
- `resources.rs`, `stylesheet_resources.rs`: scoped variables and references.
- `manifest.rs`: manifest validation, compilation into a `Program`, and `finish_program`.
- `program.rs`: the versioned binary `Program` encoding; decoding checks every bound.
- `completion.rs`: completion-facing engine data.
- `decimal.rs`: numbers decided on their decimal digits, which keeps range checks exact; use it instead of `str::parse::<f64>()`. `packages/engine-js/src/value.ts` ports it.
- `hash.rs`: the `HashMap` and `HashSet` aliases every module uses, hashed with an FxHash-style hasher; build them with `default()`.
- `tests/`: lifecycle and syntax behavior; `tests.rs` owns broader unit coverage.

## Guardrails

Exact CSS bytes, layer placement, priority, selectors, resources, and native/Wasm
parity are behavioral contracts. Do not add host filesystem, DOM, or editor policy.

A `(property:value)` head is a native declaration (`resources.rs` `native_declaration`), never a utility; other heads match function, static (the name up to the first suffix delimiter) and token utilities. No built-in native utilities or key matchers exist; the program's `Key` matcher tag is reserved. Token keys containing `_` have no bare token utility.

Token utility identity is (form, decoded prefix, namespace); same-branch replacement is complete. Select the longest prefix, then a unique namespace by key before checking sign or opacity. Ambiguous keys emit no CSS. Retain requested classes without rules so refresh can restore them after ambiguity or missing-token changes. Metadata consumers use the resolved branch, never prefix alone.

A token key resolves to its variable on demand through `utility::utility_variable`: explicit aliases first, then each `~namespace` reference in order, where the earliest declared variable whose namespace key is the key wins (`namespace_variable_names` inverts `get_variable_key_by_namespace`, and every candidate is checked forward). `finish_program` builds no per-utility token maps: mapping every variable of every token utility was nearly all of session creation. Tooling lists a utility's tokens with `utility_variable_entries`, which must keep the same precedence.

`class_names_without_rules_in(selectors)` returns the classes in the given selectors that generate no rules themselves. Render applies it to the page's generated rule `selectorText` (state classes such as `active`) and, through `selector_class_names_without_rules()`, to theme preludes and mixin or `@utility` body selectors (including conditions, `@apply` contents and `@contents` fallbacks). Both lists follow the rendered classes in hydration manifest `classNames`, so client-toggled state and mode classes keep a progressive runtime's engine deferred; a class that generates rules must never appear in either.

## Browser Engine

Browsers do not run this crate: `packages/engine-js` executes the same programs in JavaScript and must produce byte-identical results (`.ai/architecture.md#browser-engine`). A change to what sessions execute (matching, values, selectors, conditions, priority, ordering, mixins, resources, transitions, snapshots, emitted globals, the program encoding or `finish_program`) lands with the matching `packages/engine-js` change: run `bun run build:rust:wasm`, then `bun run --filter @master/css-engine-js differential` at zero differences, adding differential sources for new syntax. Retired syntax has no JavaScript counterpart.

Code that sessions run for each class joins text with `concat_text!` and `mastercss_lexer::text::decimal`, and short lists sort with a small insertion sort or a partition. Both were chosen for the former browser runtime Wasm; `format!` stays fine in diagnostics, tests and tooling-only modules such as `completion.rs`. `EngineError::message()` is the single source of error text, which `Display` also writes.

## Validation

```sh
cargo test -p mastercss-engine
cargo clippy -p mastercss-engine --all-targets --all-features -- -D warnings
cargo xtask parity
```
