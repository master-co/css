# Master CSS MCP Server

Model Context Protocol server for Master CSS tooling. It lets AI clients inspect a Master CSS workspace, audit setup, read the active project manifest, inspect CSS-first directives, trace classes through extraction and generated CSS, render or compare CSS output, run lint diagnostics, request syntax suggestions, read and check the component contracts of a design system, and apply reviewed fix previews.

## Installation

Use Node.js 24 or later.

```bash
npm install -D @master/css-mcp
```

You can also run it directly:

```bash
npx -y @master/css-mcp@latest --root /absolute/path/to/project
```

## MCP client config

Most MCP clients accept a command and arguments for stdio servers:

```json
{
  "mcpServers": {
    "master-css": {
      "command": "npx",
      "args": ["-y", "@master/css-mcp@latest", "--root", "/absolute/path/to/project"]
    }
  }
}
```

Use an absolute `--root` path so the server resolves the intended workspace.

To verify the connection in an empty workspace, call `mastercss_inspect_class` with:

```json
{"className": "p-md", "context": "preset"}
```

Read `result.data.css` in the response. It contains `.p-md{padding:var(--spacing-md)}`.
The `preset` context uses the bundled Master CSS defaults, so this check works before you set up a project.

## Project tools

| Tool | Use |
| --- | --- |
| `mastercss_suggest_classes` | Suggest project-aware classes for an isolated CSS declaration block without writing files. Preserves the block when conversion needs review; checks declaration output, not surrounding cascade or browser rendering. |
| `mastercss_workspace_info` | Report workspace roots, resolved packages, and manifest status. |
| `mastercss_setup_audit` | Audit package, entry stylesheet, manifest, integration, and package-resolution setup. |
| `mastercss_inspect_class` | Inspect one class and return generated rules and CSS text. |
| `mastercss_trace_class` | Trace one class through source extraction, scanner state, missing CSS classification, and generated rules. |
| `mastercss_extract_classes` | Extract class positions and validation summaries from files or an in-memory source buffer. |
| `mastercss_inspect_directives` | Inspect CSS-first directives and report manifest, dependency, warning, and CSS effects. |
| `mastercss_render_css` | Generate CSS from HTML or a class list. |
| `mastercss_scan_project` | Scan sources, check optional classes, and report scanner state, stylesheet entries, generated CSS metadata, and missing CSS diagnostics. Optionally inspect stylesheet token references and design policies. |
| `mastercss_manifest_query` | Query active manifest tokens, utilities, mixins, custom media, and token families. |
| `mastercss_css_compare` | Compare class/content output under one manifest, or two resolved project snapshots including definition changes and known consumers. |
| `mastercss_lint_project` | Report class problems in workspace files, and every class that generates no CSS, without writing files. |
| `mastercss_lint_content` | Report the same for an in-memory source buffer without writing files. |
| `mastercss_suggest_syntax` | Return language-service completions and hover context. |
| `mastercss_contract_list` | List the component contracts of the workspace's design-system dependencies, merged with the project's own. Filter by `query`, `tier`, or `category`. |
| `mastercss_contract_get` | Return one or more contracts by name or by any class they define. |
| `mastercss_contract_check` | Check an in-memory source buffer or workspace files against the contracts with the checker a design-system dependency declares, without writing files. |
| `mastercss_preview_fixes` | Create a diff preview and confirmation token. |
| `mastercss_preview_directive_format` | Preview Master CSS directive formatting for files, or format in-memory content without writing. |
| `mastercss_apply_preview` | Apply a preview after token, hash, and workspace checks. |

`@theme` defines utility tokens with direct custom-property declarations and optional `static` / `inline` modifiers. Native CSS controls scoped overrides and does not add utility candidates. Directive inspection and manifest queries report the same Rust-backed contract as the compiler and language service.

The server also sends `instructions` when a client connects: the class grammar, the spellings agents most often get wrong, and the order to use these tools in.

## Find classes that style nothing

A class name Master CSS does not recognize generates no CSS, and it can be correct: it may belong to author CSS or a script. The lint tools therefore report such names outside the diagnostics, in `result.data.unrecognizedClasses`:

```json
{
  "className": "md:flex",
  "suggestions": ["flex@md"],
  "count": 2,
  "locations": [{ "filePath": "/project/src/page.html", "line": 3, "column": 13 }]
}
```

A class is listed when it generates no CSS and no stylesheet of the project, or `<style>` element of the same file, defines it. `suggestions` holds up to three spellings that generate valid CSS with the active manifest; one can be several classes separated by spaces. Without suggestions, `reason` says why a utility rejects the name when one does. `mastercss_inspect_class` and `mastercss_render_css` give the same suggestions.

Classes whose rule browsers drop are errors under `files`: `unknown-pseudo` for `flex:col` and `unknown-property` for `(widht:50%)`.

## Read a result

Every tool returns one envelope, as `structuredContent` and as the same JSON in a text block:

- `metadata` names the context, the manifest fingerprint, the project's entries and its own stylesheets. `mastercss_workspace_info` lists the complete dependencies and versions.
- `diagnostics` holds problems of the project or the request. Lint and contract findings are under their file in `result.data.files`.
- `result` has a `status` and `data`, or an `error` with a `code` and `message`.

Lint, contract and scan reports of a large project are shortened: errors and correctable classes come first, `omitted` counts what is left out, and `summary` counts everything. Pass `patterns` to see the rest. A result over 4 MB is the error `RESULT_TOO_LARGE`, because MCP clients close the connection on larger messages.

## Inspect token use in stylesheets

Pass `designSystem` to `mastercss_scan_project` with the default project context to include a version 1 report in `result.data.designSystem`. This option cannot be combined with `context: "preset"`:

```json
{
  "designSystem": {
    "version": 1,
    "metadata": {
      "--color-brand-old": {
        "description": "Previous brand color",
        "deprecated": true,
        "replacement": "--color-brand"
      }
    },
    "rawValuePolicy": {
      "requireProperties": ["color", "background-color"]
    }
  }
}
```

The report covers project-owned CSS reached from the project's Master CSS entries, plus any `routeStylesheets` globs for stylesheets imported from JavaScript. It includes authored `var()` reference ranges in UTF-16 offsets, selector and at-rule ancestry, source importers, token-family collisions, each component class's attribute vocabulary (`components`), and diagnostics for the supplied metadata and raw-value policy. Ordinary native CSS can reference the same `@theme` tokens as Master CSS classes. Unregistered custom properties may come from native CSS or inheritance and are not automatically missing-token errors.

Metadata and policies are analysis inputs: they do not change generated CSS, manifests, or runtime programs. Unrecognized option fields are rejected. Omit `rawValuePolicy` to skip native declaration raw-value checks. Read `project.excluded` and `coverage`: package sources and files outside the project root are excluded, importer links include reference-only context, and the report does not establish DOM usage, cascade winners, computed styles, or browser behavior. `includeSnapshot` remains available in the same call.

## Contracts of a design system

A design system built on Master CSS can describe each component in a contract: its classes and where they go, its states, public properties and smallest correct markup. The contract tools serve those contracts from the same server, so an agent can read a component's contract before writing its markup and check the result afterward. [`@master/ui`](https://ui.master.co) is the first library that ships contracts this way.

A library declares its contracts in its own `package.json`:

```json
{
  "name": "your-design-system",
  "masterCSS": {
    "contracts": "./dist/contracts.json",
    "check": "./check/index.js",
    "essentials": ["use", "classes", "example"]
  }
}
```

- `contracts` is a path inside the package to a JSON file holding `{ "contracts": [...] }`. A contract is an object with a string `name` and a `classes` array; every other field belongs to the library. The tools read `title`, `category`, `tier`, `use`, `description` and `keywords` when they exist: `use` says when to choose the component, and `keywords` lists other words people search for, such as `modal` for a dialog.
- `check` is optional: a path inside the package to an ES module. It exports either function below, and optionally `patterns`, the globs to check when a call names no input. Both return diagnostics with `code`, `severity`, `message`, `line`, `column` and, when they apply, `className`, `contract` and `hint`.
- `essentials` is optional: the fields an agent needs to write the component, in reading order. `mastercss_contract_get` returns these and names the rest in `omittedFields`.

| Export | Called with |
| --- | --- |
| `checkProject(files, contracts, options)` | All files at once, as `{ path, source }` with paths relative to the root. Returns `[{ file, diagnostics }]`. It takes precedence, and suits rules that need more than one file. |
| `check(source, contracts, options)` | One file at a time. Returns its diagnostics. |

`options` holds `knows(className)`, `strict`, and for `checkProject` also `root`, `partial` (the call names only some files of the project) and `sources` (where each contract comes from).

The server reads `dependencies`, `devDependencies` and `peerDependencies` from the `package.json` in the workspace root, resolves each package from that root and keeps those that declare `masterCSS.contracts`. Packages that do not resolve or do not declare the field are skipped. When none declares contracts, the server reads the same fields of the monorepo root above: the nearest directory whose `package.json` lists `workspaces` or that holds a `pnpm-workspace.yaml`, without leaving the repository.

A project adds contracts of its own with globs in the same field of its root `package.json`, one contract per JSON file:

```json
{
  "masterCSS": {
    "contracts": ["contracts/*.json"]
  }
}
```

A project with a `master-ui.json` also contributes the JSON files of its `directory` (`ui` by default) and its `contracts` globs. A project contract replaces a library contract of the same `name`. A contract returned by `mastercss_contract_get` carries its `source`: `{ "kind": "package", "package", "version" }`, or `{ "kind": "project", "file" }` with `replaces` naming the library contract it took over.

| Call | Result |
| --- | --- |
| `mastercss_contract_list` with optional `query`, `tier`, `category` | `libraries` and a compact `contracts` list of names, categories and uses. The best match for `query` comes first; when no contract matches every word, the closest ones are returned with a `note`. `source` is given for project contracts and when several libraries are installed. Nothing declaring contracts is an empty list with a `note`, not an error. |
| `mastercss_contract_get` with `name` or `names`, and optional `fields` | `contracts`, each with the names that `requested` it, its `source` and the `contract`. A name is a contract name or any class in a contract, so `btn-primary` returns the button contract. `fields` picks other fields than the essentials, and `["*"]` returns all. A name that does not exist is listed in `notFound` with the closest contract and class names; the call is an error when none exists. |
| `mastercss_contract_check` with `content` and optional `filePath`, or `patterns` | Diagnostics per file, a `summary`, `coverage`, and the `checkers` that ran. Without input it checks the checker's `patterns`, or the project's markup files. |

A library in its own repository can declare `masterCSS.check` in the root `package.json` too; that checker then reads the contracts its root `masterCSS.contracts` globs select.

`mastercss_contract_check` runs code from the package that declares the checker. The server imports it only from a path inside that package, runs it in a worker thread, and stops it with `CONTRACT_CHECKER_FAILED` when a call takes longer than 10 seconds, with 50 ms more for each further file, or the checker exceeds its memory limit. Each check loads the checker again, so an upgraded library takes effect without a restart.

`mastercss_contract_check` passes the checker `knows(className)`, which answers from the project manifest whether a class styles something: a class of the project's stylesheets, or a Master CSS class whose rule browsers keep, and `strict: true` only when that manifest loaded; `classValidation` and `strict` in the result say which happened. When contracts exist but no library declares a checker, `coverage.status` is `no-checker` and lookups still work. With several libraries, each checker reads its own library's contracts as the project replaced them, and contracts no checker owns go to the first one.

## Prompt templates

| Prompt | Use |
| --- | --- |
| `debug-missing-css` | Debug scanner coverage, manifest loading, invalid syntax, native CSS pruning, and stylesheet entry configuration. |
| `review-mastercss-classes` | Review class lists and propose only safe, scoped write previews. |
| `migrate-to-mastercss` | Plan a conversion from CSS, CSS Modules, Sass, Tailwind CSS, CSS-in-JS or component-library styling to current Master CSS. |

## Machine-readable results

Every tool returns a `version: 3` envelope with `metadata`, `diagnostics` and `result`. Success data lives in `result.data`; failures have `result.status: "error"` and an error code and message, and set MCP `isError`. JSON text matches `structuredContent`. Metadata identifies the actual context, manifest and package contracts; read the tool’s published output schema for its payload.

## Safety

Read-only tools do not write files. `mastercss_contract_check` is the one tool that runs code from the workspace: it imports the checker module of a package that is a declared dependency of the workspace root, only from a path inside that package, and runs it in the server process. Project contract files are read as data and never executed. Restart the server after upgrading a library so that its checker is loaded again.

File writes use a two-step preview/apply flow, validate workspace containment, and verify original file hashes before writing. Lint fixes, generated CSS output writes, and directive formatting for files all use preview tokens before `mastercss_apply_preview` can write anything.

Concurrent applies coordinate across MCP processes for the same OS user through a local lock directory under `~/.cache/mastercss`. Hash validation and writes run one apply at a time across all workspace roots. A waiting apply times out after 30 seconds without taking over a live writer; its token can be retried until it expires. External editors do not participate in this lock, so edits made after hash validation can still race with apply. Multi-file writes are sequential and do not provide rollback or crash atomicity.

## Related docs

- [MCP Server guide](https://css.master.co/guide/ai-coding#connect-the-mcp-server)
- [AI Coding guide](https://css.master.co/guide/ai-coding)


## Compare a project before and after editing

Call `mastercss_scan_project` with `includeSnapshot: true` before editing and save `result.data.snapshot`. Repeat after editing, then pass the two objects to `mastercss_css_compare` as `beforeSnapshot` and `afterSnapshot`. Both are required; snapshot inputs cannot be mixed with class/content, `filePath` or `context` inputs.

The project result is `{ version: 3, mode: 'project', comparison }` inside the usual version 3 envelope. `comparison.version` is 1. It reports changed definitions, known class consumers and files, before/after generated rules, native references, output assets and delivery order. Read `coverage` even when there are no differences: dynamic sources, remote content, binary assets and final browser behavior are not exhaustively checked. Native consumers are conservative at stylesheet granularity.

These tools use the installed compiler. Check workspace package versions, language/binding versions and manifest metadata before using documentation or examples; use the project-local, lockfile-pinned MCP package for reproducible sessions.
