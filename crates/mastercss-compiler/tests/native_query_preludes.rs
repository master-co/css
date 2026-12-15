//! `@media` and `@container` preludes Lightning CSS cannot print with their
//! authored meaning: ratio math it folds into a negative number, and container
//! query lists it does not read. Each case runs through the three CSS entries.
use mastercss_compiler::{
    CompileCssStylesheetGraphRequest, CompileNativeCssOptions, CompilerError,
    LowerCssDirectivesOptions, LowerCssDirectivesRequest, compile_css_directives,
    compile_css_stylesheet_graph, compile_native_css, lower_css_directives_request,
};
use serde_json::json;

fn native(source: &str) -> Result<String, CompilerError> {
    compile_native_css(source, &CompileNativeCssOptions::default()).map(|result| result.css)
}

fn direct(source: &str) -> Result<String, CompilerError> {
    let parsed = compile_css_directives(source, &CompileNativeCssOptions::default())?;
    let result = lower_css_directives_request(
        &LowerCssDirectivesRequest {
            definition_sources: parsed.definition_sources,
            native_output: parsed.native_output,
            manifest_input: parsed.manifest_input,
            style_definitions: parsed.style_definitions.unwrap_or_default(),
            warnings: parsed.warnings,
        },
        &LowerCssDirectivesOptions::default(),
    )?;
    Ok(result.css.unwrap_or(result.generated_css))
}

fn graph(source: &str) -> Result<String, CompilerError> {
    let request: CompileCssStylesheetGraphRequest = serde_json::from_value(json!({
        "graph":{"entry":"entry.css","files":{"entry.css":source},"edges":[]},
        "urls":{"entry.css":"/entry.css"},
        "baseManifest":{"version":6,"languageVersion":18}
    }))
    .unwrap();
    compile_css_stylesheet_graph(&request).map(|result| result.stylesheets[0].css.clone())
}

type Entry = fn(&str) -> Result<String, CompilerError>;
const ENTRIES: [(&str, Entry); 3] = [("native", native), ("direct", direct), ("graph", graph)];

/// Each entry's output for `source`, with whitespace collapsed for comparison.
fn outputs(source: &str) -> Vec<(&'static str, String)> {
    ENTRIES
        .iter()
        .map(|(name, entry)| {
            let css = entry(source).unwrap_or_else(|error| panic!("{name}: {source}: {error}"));
            (*name, css.split_whitespace().collect::<Vec<_>>().join(" "))
        })
        .collect()
}

fn assert_preludes(source: &str, expected: &[&str]) {
    for (name, css) in outputs(source) {
        for prelude in expected {
            assert!(css.contains(prelude), "{name}: {prelude} in {css}");
        }
    }
}

#[test]
fn ratio_math_folding_to_a_negative_number_keeps_its_authored_text() {
    for (source, prelude) in [
        (
            "@media (aspect-ratio > calc(-1)) { .a { --mq: yes } }",
            "@media (aspect-ratio > calc(-1)) {",
        ),
        (
            "@media (min-aspect-ratio: calc(-1)/2) { .b { --min: yes } }",
            "@media (min-aspect-ratio: calc(-1)/2) {",
        ),
        (
            "@container (aspect-ratio > calc(-1)) { .a { --cq: yes } }",
            "@container (aspect-ratio > calc(-1)) {",
        ),
        (
            "@media (calc(-1) < aspect-ratio < 2/1), print { .a { --mq: yes } }",
            "@media (calc(-1) < aspect-ratio < 2/1), print {",
        ),
        (
            "@media (16/calc(-9) <= aspect-ratio) { .a { --mq: yes } }",
            "@media (16/calc(-9) <= aspect-ratio) {",
        ),
        (
            "@media screen { @media (aspect-ratio >= calc(-1)) { .a { --mq: yes } } }",
            "@media screen { @media (aspect-ratio >= calc(-1)) { .a { --mq: yes; } } }",
        ),
        (
            ".a { @media (aspect-ratio > calc(-1)) { --mq: yes } }",
            "@media (aspect-ratio > calc(-1)) {",
        ),
    ] {
        assert_preludes(source, &[prelude]);
    }
}

#[test]
fn other_queries_keep_lightning_css_printing() {
    for (source, prelude) in [
        // Folded positive ratios and lengths match as authored.
        (
            "@media (aspect-ratio > calc(1)) { .a { --mq: yes } }",
            "@media (aspect-ratio > 1) {",
        ),
        (
            "@media (width > calc(-1px)) { .a { --mq: yes } }",
            "@media (width > -1px) {",
        ),
        // A bare negative already prints as authored.
        (
            "@media (aspect-ratio > -1) { .a { --mq: yes } }",
            "@media (aspect-ratio > -1) {",
        ),
        (
            "@media (min-aspect-ratio: 16/9) { .a { --mq: yes } }",
            "@media (aspect-ratio >= 16 / 9) {",
        ),
        (
            "@container card (inline-size > 30em) { @container style(--large: true) { .card { display: grid } } }",
            "@container card (inline-size > 30em) { @container style(--large: true) {",
        ),
        // A comma inside a function is not a list separator.
        (
            "@container style(--pair: a, b) { .card { display: grid } }",
            "@container style(--pair: a, b) {",
        ),
    ] {
        assert_preludes(source, &[prelude]);
    }
}

#[test]
fn protected_preludes_wrap_applied_declarations_and_keep_mappings() {
    let source = "@mixin --paint{color:red}@media (aspect-ratio > calc(-1)) { .a { @apply --paint; } }\n.b { color: blue }";
    let css = direct(source).unwrap();
    let compact = css.split_whitespace().collect::<String>();
    assert!(
        compact.contains("@media(aspect-ratio>calc(-1)){.a{color:red}}"),
        "{css}"
    );
    let parsed = compile_css_directives(
        "@media (aspect-ratio > calc(-1)) { .a { color: red } }\n.b { color: blue }",
        &CompileNativeCssOptions::default(),
    )
    .unwrap();
    let start = parsed.native_css.find(".b").unwrap() as u32;
    let mapping = parsed
        .native_mappings
        .iter()
        .find(|mapping| mapping.generated_start == start)
        .unwrap_or_else(|| panic!("{:?}", parsed.native_mappings));
    // `.b` starts at byte 55 of the source; the prelude stays the same length.
    assert_eq!(mapping.source.range.start, 55);
}

const SCALE: &str =
    "@custom-container --md (width >= 40rem);@custom-container --lg (width >= 60rem);";

#[test]
fn container_query_lists_expand_each_item() {
    assert_preludes(
        &format!("{SCALE}@container (--md), (--lg) {{ .card {{ display: grid }} }}"),
        &["@container (width >= 40rem), (width >= 60rem) {"],
    );
    assert_preludes(
        "@container card (inline-size > 30em), style(--large: true) { .card { display: grid } }",
        &["@container card (inline-size > 30em), style(--large: true) {"],
    );
    // Each item keeps its own container name, and a whole-item alias expands as is.
    assert_preludes(
        "@custom-container --md (width >= 28rem);@custom-container --both (--md) and style(--density: compact);@container card (--both), sidebar not (--md), (--md) { .card { gap: 1rem } }",
        &[
            "@container card (width >= 28rem) and style(--density: compact), sidebar not (width >= 28rem), (width >= 28rem) {",
        ],
    );
    // One rule body serves the whole list; a nested rule still requires both.
    for (name, css) in outputs(&format!(
        "{SCALE}@container (--md), (--lg) {{ .card {{ display: grid }} }}"
    )) {
        assert_eq!(css.matches(".card").count(), 1, "{name}: {css}");
    }
}

#[test]
fn container_query_lists_wrap_applied_declarations() {
    let css = direct(&format!(
        "{SCALE}@mixin --grid{{display:grid}}@container (--md), card style(--large: true) {{ .card {{ @apply --grid; }} }}"
    ))
    .unwrap();
    assert!(
        css.contains("@container (width >= 40rem), card style(--large: true)"),
        "{css}"
    );
    assert!(
        css.contains("display:grid") || css.contains("display: grid"),
        "{css}"
    );
}

#[test]
fn container_query_list_errors_name_their_item() {
    let source = format!("{SCALE}@container (--md), (--nope) {{ .card {{ display: grid }} }}");
    for (name, entry) in ENTRIES {
        let error = entry(&source).unwrap_err();
        assert_eq!(
            error.to_string(),
            "Undefined custom container --nope",
            "{name}"
        );
        if let CompilerError::Directive { range, .. } = &error {
            let range = range.as_ref().unwrap_or_else(|| panic!("{name}: no range"));
            assert_eq!(range.start as usize, SCALE.len(), "{name}");
        }
    }
    // An invalid item reports Lightning CSS's own error where it is.
    let source = "@container card (inline-size > 30em), (width > ) { .card { display: grid } }";
    for (name, entry) in ENTRIES {
        let error = entry(source).unwrap_err().to_string();
        assert!(error.ends_with(":1:48"), "{name}: {error}");
    }
}
