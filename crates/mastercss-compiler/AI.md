# AI Notes For `mastercss-compiler`

## Responsibility

Canonical CSS directive parsing, import/native-style handling, Manifest v6 lowering,
and compiler report IR.

## Module Routing

- `directives.rs`, `syntax.rs`, `mixins.rs`, `theme.rs`, `variant.rs`: authoring IR.
- `imports.rs`, `native_style.rs`: import and native CSS processing. `theme.rs` owns token registration and modes.
- `import_order.rs`: whether external imports may move above inlined rules without changing the cascade, and the `@layer` statement that keeps layer order when they do. `statement_directives.rs`: warnings for statement directives compilation ignores.
- `protected_syntax.rs`: text Lightning CSS cannot parse or would print with another meaning (ratio math folding to a negative number, `@container` query lists, `var()`/`env()` with a computed name) is swapped for same-length placeholders before parsing and restored after printing, keeping byte offsets and mappings. Native CSS, directive output and `@theme` declarations share it; `custom_container.rs` expands list items one by one. `tests/upstream_lightningcss.rs` pins each limitation, and the `background-position: left` to `0` printing left as is, as a minimal Lightning CSS reproduction at the locked version: when an upgrade fails one, run the tests it names, then remove its workaround or update the pin.
- `manifest/`: normalization, preset merge, mixins, variants, and variables.
- `lower/`: public lowering API, resolution, merge, render, and focused tests.
- `pattern.rs`: pattern semantics shared by compiler domains.
- `graph_memo.rs`: process-wide reuse of identical JSON graph requests for the native and Wasm bindings.
- `manifest_store.rs`: manifests that graph requests pass and return as `{"$ref": key}` (`manifestRefs`), so per-stylesheet requests stop carrying the project and reference manifests. Registered text keys by content; a compiled manifest gets a fresh key, serializes only when read and carries the `ManifestProgram` its lowering already built. Entries are immutable; hosts keep them alive by holding them (the native `ManifestHandle`, which reports `approximate_size` as external memory so the collector frees dropped handles promptly, and once claimed a compiled entry lives exactly as long as its handles), and an unheld, dropped key fails with `UNKNOWN_MANIFEST_REFERENCE` so the host resends the manifest. Equal delivered and resolution manifests are stored as one entry.
- `lower/memo.rs`: reuse of a lowering (both manifests plus the resolution engine) onto stored manifests for an identical manifest input; most local stylesheets declare none. A resolution manifest that only gained native animation variables derives its program instead of compiling it.
- `referenceContext` requests compile a graph only for its manifests, dependencies, warnings and extraction policy; a referencing graph never reads its stylesheets or directive output.

## Guardrails

TypeScript supplies files and package resolution; Rust remains the semantic source.
Directive behavior changes require compiler tests and the public directive guide.
`@theme` accepts only ordered custom properties. A utility recipe whose `ident()` cannot fold once every parameter on its call path is bound is a definition error (`mastercss_engine::validate_utility_identifiers`, run from `mixins.rs`); mixins alone are not checked, since callers may bind what they read. Keyframes remain native CSS with per-file preserve/prune policy.
Tokens use `:root,:host`; static retains them and inline substitutes values once in
Master-generated declarations. Native custom properties do not register tokens.

## Validation

```sh
cargo test -p mastercss-compiler
cargo clippy -p mastercss-compiler --all-targets --all-features -- -D warnings
bun run --filter @master/css-compiler test
```
