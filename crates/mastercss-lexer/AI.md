# AI Notes For `mastercss-lexer`

## Responsibility

Dependency-light tokenization for escapes, variables, directives, statements,
at-rules, and class lists.

Read the domain file matching the syntax first; `lib.rs` is the public assembly point
and `tests.rs` locks cross-domain behavior. Keep parser ownership out of TypeScript.

`class_head.rs` owns class head structure: `parse_native_declaration()` ends a `(property:value)` head at its closing parenthesis with CSS rules (strings, comments, escapes, nested brackets, `{}` only in custom properties, unquoted `url()`), requires exactly one declaration, detects a trailing native `!important` and rejects any other top-level `!`, and reports byte ranges for property, value and suffix; `decode_native_value()` turns `_` (and the deprecated `|`) into spaces outside protected text; `spaces.rs` owns that rule for values, queries and arguments (strings, comments, escapes, unquoted `url()`, `__`, and the `--name` that opens a `var()` stay literal; queries and `@apply` keep every `--name`). Engine, source extraction, language and lint consume it; never split a class by property, selector or utility lists. `native_head_cursor()` reports the property, value component or protected region at an editor cursor for completion.

`css_syntax.rs` keeps an unquoted `url()` opaque: a function token and its closing
parenthesis with nothing between them. Scans that look for a delimiter by character
skip names and URLs with `skip_name_or_url()`, so `url(a{b)` or `url(//a/*b)` never opens
a block or a comment.

`selector.rs` `selector_class_names()` returns only real class selectors, decoding
escapes and skipping attribute selectors and string contents.

`text.rs` (`concat_text!`, `decimal`) builds text without `core::fmt` for code that
engine sessions run per class; see the engine AI notes for when `format!` is allowed.

```sh
cargo test -p mastercss-lexer
cargo clippy -p mastercss-lexer --all-targets --all-features -- -D warnings
```
