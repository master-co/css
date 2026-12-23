---
name: master-css
description: Build, edit, review, and debug UI in Master CSS projects, optimize their CSS delivery, or bring CSS and Tailwind components into Master CSS when requested. Use project tokens, utilities, native CSS, and compiler-backed checks. Do not switch an unrelated project's styling system without a request.
license: MIT
metadata:
  author: master-co
  version: "1.1"
  compatibility: Master CSS Manifest v6 and language v18; project-matched MCP or CLI recommended.
---

# Master CSS

Master CSS class names look like Tailwind's and are not. A wrong name generates no
CSS, and neither the build nor the type checker reports it: the element just stays
unstyled. Write from the grammar below, then [check every class](#check-what-you-wrote).

## Write classes

A class is a name, then `:state`, then `@condition`, then an optional `!`.

| To write | Spelling |
| --- | --- |
| A named utility | `flex`, `grid`, `items-center`, `justify-between`, `w-full`, `truncate` |
| A token of the project | `p-md`, `gap-sm`, `r-lg`, `bg-blue-60`, `fg-gray-50`, `text-sm`, `font-bold` |
| Pixels, without a unit | `p(16)`, `w(320)`, `b(1)` |
| Equal columns | `grid-cols(3)` |
| Any other declaration | `(width:50%)`, `(gap:1rem)`, `(z-index:10)`, `(border:1px_solid_red)` |
| States and conditions | `bg-blue-60:hover`, `grid-cols(3)@md`, `flex:hover@md`, `flex@dark` |

- A declaration in parentheses takes the full CSS property name; `_` is a space.
- Text color is `fg-*`. Text size is `text-*`.
- Colors run from 0, the lightest, to 100: `gray-50` is a middle gray, not a near white.
- Preset breakpoints are not Tailwind's: `xs` 768px, `sm` 834px, `md` 1024px, `lg` 1280px.
  `@max-md` is below `md`.

These come from other systems or from guessing, and style nothing:

| Not | But |
| --- | --- |
| `hover:bg-blue-500`, `md:flex` | `bg-blue-50:hover`, `flex@md` |
| `p-4`, `rounded-lg`, `r-full` | `p(16)`, `r-lg`, `pill` |
| `text-gray-500`, `border-gray-200` | `fg-gray-50`, `b-gray-20` |
| `w(full)`, `w(50%)`, `h(7rem)` | `w-full`, `(width:50%)`, `(height:7rem)` |
| `w-[50%]`, `bg-[#fff]` | `(width:50%)`, `(background-color:#fff)` |
| `flex:col`, `overflow:hidden` | `flex-col`, `overflow-hidden` |
| `ai-center`, `jc-space-between` | `items-center`, `justify-between` |
| `flex-1`, `z-10`, `opacity-50`, `cursor-pointer` | `(flex:1)`, `(z-index:10)`, `(opacity:.5)`, `(cursor:pointer)` |
| `p-x-md`, `m-t-md`, `r-t-sm`, `b-b` | `px-md`, `mt-md`, `rtl-sm rtr-sm`, `bb(1)` |
| `font-normal`, `list-none`, `transition` | `font-regular`, `(list-style-type:none)`, `(transition:all_.15s)` |
| `text-base`, `bg-transparent`, `no-underline`, `h-screen` | `text-md`, `(background:transparent)`, `(text-decoration-line:none)`, `(height:100vh)` |
| `size(40)`, `grid-cols-3`, `col-span-2`, `line-clamp-2` | `w(40) h(40)`, `grid-cols(3)`, `grid-col-span(2)`, `clamp-lines(2)` |

Tokens differ per project, so look a token up instead of guessing it. Complex
selectors, keyframes and shared component rules can stay native CSS.

## Choose colors

Use the project's own colors first. With the preset:

- `bg-surface-base`, `bg-surface-raised`, `b-line-divider`, `fg-text-strong`,
  `fg-text-body`, `fg-text-muted` and `fg-text-link` change with the light and dark
  theme. Numbered steps such as `gray-20` do not.
- Write colored text as `fg-text-green`, with any hue, and quiet text as
  `fg-text-muted`: both are readable in either theme. On white, `fg-green-60` and
  `fg-gray-40` are not.
- A status label or notice puts that text on a tint: `bg-green/.1 fg-text-green`,
  not `bg-green-10 fg-green-60`.
- White text is readable on step 60 of the grays, `blue`, `indigo`, `violet` and
  `purple`, and on step 80 of `red`, `orange`, `amber` and `green`. It is not on
  `yellow`, `teal` or `cyan`.

## Establish the project context

Read the nearby component, CSS entry, installed package versions, rendering mode,
and available validation commands. With MCP, `mastercss_workspace_info` confirms the
root and entry; use `mastercss_setup_audit` if setup is broken. The active project
manifest is authoritative. A load failure requires fixing that context, not
silently using `context: "preset"`.

Look names up with `mastercss_manifest_query`, one `namespace` such as `color` or
`spacing` at a time. Prefer nearby product tokens and component patterns, and never
infer a token's value from its name. When a declaration's spelling is uncertain,
`mastercss_suggest_classes` turns CSS into classes.

**Design system components.** When `mastercss_contract_list` returns contracts, a
component's contract is the source of its classes and markup. Search with `query`
for what the interface needs, read the ones you use with `mastercss_contract_get`
(`names` takes several), and start from their examples. Do not restyle what a
component already draws.

This skill targets Manifest v6 / language v18. Read the project's matching release
documentation if its versions differ. The current documentation is
<https://css.master.co>; use its Reference index and per-page Markdown for focused
lookups, not the complete bundle.

## Choose the workflow

- **Build or edit UI:** read [authoring](references/authoring.md) for CSS placement
  or the declaration suggestion tool.
- **Import external styles:** read [importing](references/importing.md) for one
  CSS or Tailwind component. Preserve its values and behavior unless redesign is
  requested. This is not a whole-project automatic migration.
- **Review or debug:** read [troubleshooting](references/troubleshooting.md) to
  distinguish extraction, matching, CSS validity, and browser behavior.
- **Optimize or diagnose delivery:** read [delivery](references/delivery.md) for
  performance assessment, loading-boundary refactors or delivery-related missing
  CSS. Ordinary component edits do not require a whole-site audit.

Preserve semantic HTML, accessibility, component APIs and interactions while
changing styles. Keep feature styles with their owners. Extraction needs complete
class names in the source: write literal maps for finite alternatives, not
`'bg-' + color`. For volatile values, set a CSS variable that one class reads.

## Check what you wrote

1. Lint every file you changed: `mastercss_lint_content` with its content or
   `mastercss_lint_project` with `patterns`. Without MCP, run the CLI:

   ```sh
   npx master-css lint 'src/**/*.tsx' --exit-code never
   ```

   If the project does not have `@master/css-cli`, run the version that matches its
   `@master/css` without adding a dependency: `npx @master/css-cli@<version> lint …`.
2. Fix every diagnostic, then read `unrecognizedClasses`: the classes that generate
   no CSS and that no project stylesheet defines. One with `suggestions` is a wrong
   spelling: use a suggestion that means what you intended. One without is a mistake
   too unless a script or another stylesheet uses the name.
   A report without that field comes from an older release; pass the classes to
   `mastercss_render_css` and read `invalid`, or run `inspect --classes '…'`.
3. Check markup of contract components with `mastercss_contract_check`.
4. Lint again after the last edit, then run the project's own lint, build and tests.
5. Look at the result in a browser when one is available: the affected widths, themes
   and states. Without one, say that the appearance is unverified.

Matching, CSS value validity and browser support are separate results: `unknown` is
not `invalid`, and `not-checked` is not verified support. For a repair, use the
[evidence review](references/troubleshooting.md#verify-a-repair).

MCP previews apply only their advertised fix or generated-output kinds; use ordinary
source edits for component changes. Finish with changed behavior, the inputs and
states checked, any retained CSS and unresolved issues. Stop at the user's agreed
scope and validation budget, reporting incomplete work.
