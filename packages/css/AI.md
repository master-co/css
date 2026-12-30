# AI Notes For `@master/css`

## Responsibility

`@master/css` is the public Manifest v6 execution surface. It binds the canonical Rust
engine through native or Wasm bindings in Node, and the JavaScript engine
(`@master/css-engine-js`, `binding: 'js'`) through the binding's browser entry in
browsers, and exposes the stable preset CSS entrypoints. Engines execute either a
manifest, which only Node hosts compile, or a runtime program compiled from one;
browsers accept only programs.

## Owns

- Public engine session creation and binding selection.
- Bound engine state and transition application.
- Public schema/type exports required by engine consumers.
- Ambient virtual-module declarations exposed through `./client`.
- CSS proxies for `index.css`, `base.css`, `theme.css`, `media.css`,
  `container.css`, and `utilities.css`.

## Does Not Own

- Class, value, selector, condition, priority, layer, variable, or animation semantics;
  those stay in Rust.
- CSS directive lowering, project loading, stylesheet composition, or diagnostics;
  use `@master/css-compiler`.
- Extraction, scanning, validation, lint, or language analysis; use
  `@master/css-tooling`.
- Runtime DOM observation; use `@master/css-runtime`.

## Public Surface

- `createEngine({ program })` from `.` for universal async loading; `{ manifest }`
  works only in Node.
- `createEngineSync()` from `./node` for native-only Node loading.
- `takeCSSDelta()` on engines and render sessions: the CSS a host appends to what it took
  before. Snapshots and transitions stay the way to keep a stylesheet sorted and exact.
- `compileRuntimeProgram()` (native, else Wasm) and `compileRuntimeProgramSync()`
  (native) from `./node`, which compile the programs browsers execute.
- Manifest v6, generated rule, engine state, and emitted-global types.
- Virtual manifest, program, class-heads, emitted-global, and generated CSS declarations from `./client`.
- Stable CSS subpaths listed above.

Do not add Config APIs, semantic TypeScript helpers, engine deep imports, or
compatibility subpaths.

## Key Files

- `src/index.ts`
- `src/node.ts`
- `src/engine/binding.ts`
- `src/engine/bound-engine.ts`
- `src/engine/create-engine.ts`
- `src/*.css`
- `crates/mastercss-engine/AI.md`

## Risk Areas

- Native/Wasm/JavaScript engine behavior divergence; the engine-js differential and `tests/engine/browser-engine-parity.test.ts` guard the browser engine.
- Engine state disposal and refresh.
- Generated CSS bytes, layer order, priority, variables, animations, and snapshots.
- Accidentally widening the public API or pulling tooling/compiler code into runtime
  consumers.

## Validation

```sh
bun run --filter @master/css test
bun run --filter @master/css lint
bun run --filter @master/css type-check
bun run --filter @master/css build
```

Run Rust engine parity and downstream runtime/server checks for semantic or output
changes.
