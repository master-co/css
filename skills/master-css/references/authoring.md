# Authoring UI

Keep existing component abstractions and design choices. Use `@theme` for named
values, native CSS in `@layer components` for shared component styles, `@utility`
for on-demand classes, and `@mixin` for CSS reuse. Native component classes do not
automatically acquire Master selector or condition suffixes.

## Spell values

[SKILL.md](../SKILL.md#write-classes) has the grammar and the spellings that do not
exist. These rules decide between the correct ones:

| CSS intent | Class |
| --- | --- |
| `padding:16px` | `p(16)`, or the token when the project's scale has one |
| `gap:1rem` | `(gap:1rem)` |
| `padding:var(--spacing-card)` | `p-card`, if that token family is registered |
| `background-color` at half opacity | `bg-black/.5` |
| `transition:opacity 200ms` | `(transition:opacity_200ms)` |
| A style of a hovered ancestor | `flex:is(.group:hover_*)` |
| `[aria-expanded=true]` | `block[aria-expanded=true]` |
| A container query | `flex@container(--md)`; its sizes are not the breakpoints |

Direct-value number utilities use their defined units: `p(16)` emits
`padding:calc(16 * 1px)`. Never turn `1rem` into `16px` by assuming a root font size.
Use fixed utilities such as `flex`, `hidden`, `w-full` and `text-center` when they
exist. Query `custom-media` before assuming a breakpoint's threshold.
Whitespace in a native value or query is encoded as `_` outside strings, `url()`
and escapes, as in `(border:1px_solid_red)`; write `\_` for an underscore that
belongs to a name (`slide\_in`). `var(--brand_primary)` keeps its name and `__`
stays literal. `|` is the deprecated 2.0 spelling; do not write it in new classes.
Do not rewrite quoted strings or CSS escapes with a blanket replacement. Keep those
in native CSS when their class encoding is uncertain.

## Ask for class suggestions

Without MCP, use the project's CLI. When the project has no `@master/css-cli`, `npx`
can run the version that matches its `@master/css` without changing the project
(`npx @master/css-cli@<version> suggest …`); do not use a different release. Run from
the app root, or select it with `--cwd`:

```sh
npx master-css suggest 'display:flex; align-items:center; padding:16px; gap:1rem;'
```

The JSON envelope contains `result` (classes, CSS, `remainingCss` and declaration
verification), separate `validation`, `diagnostics` and `manifest.entries`. No
discovered Master CSS entry means preset context; verify the expected project
entry is present before relying on custom definitions. A load failure returns
`result: null` and a nonzero exit status. Use `--stdin` for a block beginning with
`--`, such as a custom-property declaration, or put `--` before the argument.

With MCP connected, call `mastercss_suggest_classes` with the same declaration block:

```json
{"declarations":"display:flex; align-items:center; padding:16px; gap:1rem;"}
```

The tool reads the active manifest, checks candidate declaration output, and
returns classes, generated CSS, validation statuses and `remainingCss`. It does
not rewrite files. `verification.declarations` checks output correspondence, not
CSS value validity; use the separate validation results for that.

- A `suggested` result is an authoring proposal. Moving declarations between an
  inline style, stylesheet selector and utilities changes cascade context.
- A `preserved` result retains the entire block. Keep it in native CSS and read
  the explanation instead of repeatedly trying a smaller input to bypass it.
- Literal values stay literal. Equal values alone do not justify choosing a
  product token with unrelated meaning.
- Complex selectors, comments, escapes, resource URLs, custom-property declarations and
  potentially overlapping properties can remain CSS. The first version does
  not invert multi-declaration recipes or arbitrary stylesheets.

If neither suggestion interface is available, inspect the project definitions
and use available manifest-query, syntax or inspection tools. Do not invent a replacement converter in
JavaScript. Apply a small edit, lint it, and check its browser behavior.

Keep component styles at their loading owner; shared definitions need not import
all native feature rules. Complete class maps support static extraction and native
pruning. Runtime/progressive may generate valid names first known in the browser.
Use [Route-level styles](https://css.master.co/guide/route-level-styles) for local
ownership and definition sharing, and [Scanning class names](https://css.master.co/guide/scanning-and-pruning)
for source discovery, complete alternatives and bounded safelists.
Read [delivery](delivery.md) only when optimization or a delivery failure is in scope.
