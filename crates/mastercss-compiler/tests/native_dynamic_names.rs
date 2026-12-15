//! Native `var()` and `env()` names computed by a function, such as
//! `var(ident("--color-" var(--mode)))`. They compile in the three CSS entries
//! and `@theme` as authored, and only the names the lexer can know become
//! token dependencies.
use mastercss_compiler::{
    CompileCssStylesheetGraphRequest, CompileManifestOptions, CompileNativeCssOptions,
    CompilerError, LowerCssDirectivesOptions, LowerCssDirectivesRequest, compile_css_directives,
    compile_css_stylesheet_graph, compile_manifest_input, compile_native_css,
    lower_css_directives_request,
};
use mastercss_engine::EngineSession;
use serde_json::{Value, json};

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

fn manifest(source: &str) -> Value {
    let parsed = compile_css_directives(source, &CompileNativeCssOptions::default()).unwrap();
    compile_manifest_input(&parsed.manifest_input, &CompileManifestOptions::default())
        .unwrap()
        .manifest
}

/// The four dynamic names with the token dependencies the lexer can know.
const VALUES: [(&str, &str, &[&str]); 4] = [
    (
        "color",
        "var(var(--key), var(--color-fallback))",
        &["key", "color-fallback"],
    ),
    (
        "color",
        r#"var(ident("--color-" var(--mode)), var(--color-fallback))"#,
        &["mode", "color-fallback"],
    ),
    (
        "color",
        "var(attr(data-theme-prop type(<custom-ident>)))",
        &[],
    ),
    (
        "padding-top",
        "env(var(--safe-area-block-start))",
        &["safe-area-block-start"],
    ),
];

#[test]
fn dynamic_names_compile_as_authored_in_every_entry() {
    for (property, value, _) in VALUES {
        let source = format!(".x {{ {property}: {value}; }}");
        for (name, entry) in ENTRIES {
            let css = entry(&source).unwrap_or_else(|error| panic!("{name}: {source}: {error}"));
            assert!(
                css.contains(&format!("{property}: {value};")),
                "{name}: {css}"
            );
        }
    }
    // Nested functions, strings with commas or quotes, fallbacks and a computed
    // fallback name keep their spelling.
    let value = r#"var(ident("--a, \"b\"" var(--b) "-c"), var(--d, var(attr(data-x type(<custom-ident>)), "x, y")))"#;
    for (name, entry) in ENTRIES {
        let css = entry(&format!(".x {{ --v: {value}; color: {value}; }}")).unwrap();
        assert_eq!(css.matches(value).count(), 2, "{name}: {css}");
    }
}

#[test]
fn dynamic_names_in_theme_keep_known_dependencies() {
    for (_, value, dependencies) in VALUES {
        let manifest = manifest(&format!("@theme {{ --example: {value}; }}"));
        let variable = &manifest["variables"][""][0];
        assert_eq!(variable["values"][0]["value"], value, "{manifest}");
        assert_eq!(variable["dependencies"], json!(dependencies), "{value}");
        for (name, entry) in ENTRIES {
            entry(&format!("@theme {{ --example: {value}; }}"))
                .unwrap_or_else(|error| panic!("{name}: {value}: {error}"));
        }
    }
    // Known names keep their transitive dependencies; the computed name is opaque.
    let mut engine = EngineSession::create(
        &manifest(
            "@theme { --color-base: navy; --color-fallback: var(--color-base); --color-unused: red; --color-dynamic: var(ident(\"--color-\" var(--mode)), var(--color-fallback)); }",
        )
        .to_string(),
    )
    .unwrap();
    engine
        .ensure_class_rules(["(color:var(--color-dynamic))"])
        .unwrap();
    let css = engine.css_text();
    for token in ["--color-dynamic:", "--color-fallback:", "--color-base:navy"] {
        assert!(css.contains(token), "{token}: {css}");
    }
    assert!(!css.contains("--color-unused"), "{css}");
}

#[test]
fn malformed_dynamic_names_keep_their_diagnostics() {
    for (source, location) in [
        // An unclosed function, a name too short to protect, and an invalid
        // declaration after a protected one report where they always did.
        (".x { color: var(var(--key); }", ":1:17"),
        (".x { color: var(a(), red); }", ":1:17"),
        (".x { color: var(var(--key)) !!; }", ":1:29"),
        (
            ".x {\n  color: var(ident(\"--c-\" var(--m)));\n  color: red red !; }",
            ":3:18",
        ),
    ] {
        for (name, entry) in ENTRIES {
            let error = entry(source).unwrap_err().to_string();
            assert!(error.ends_with(location), "{name}: {source}: {error}");
        }
    }
    let error = manifest_error("@theme { --example: var(var(--key)) !!; }");
    assert!(error.starts_with("Invalid @theme declaration:"), "{error}");
}

fn manifest_error(source: &str) -> String {
    compile_css_directives(source, &CompileNativeCssOptions::default())
        .err()
        .map(|error| error.to_string())
        .unwrap_or_default()
}

#[test]
fn static_themes_deliver_the_candidates_of_a_dynamic_name() {
    let source = r#"@theme static { --color-light: white; --color-dark: black; }
@theme { --color-unused: orange; }
.card { --mode: dark; color: var(ident("--color-" var(--mode))); }"#;
    for (name, entry) in ENTRIES {
        let css = entry(source).unwrap();
        assert!(
            css.contains(r#"color: var(ident("--color-" var(--mode)));"#),
            "{name}: {css}"
        );
    }
    let engine = EngineSession::create(&manifest(source).to_string()).unwrap();
    let css = engine.css_text();
    assert!(
        css.contains("--color-light:white;--color-dark:black"),
        "{css}"
    );
    assert!(!css.contains("--color-unused"), "{css}");
}

#[test]
fn mixin_parameters_still_expand_ident_names_statically() {
    let parsed = compile_css_directives(
        "@theme{--text-sm:.875rem}@mixin --size(--k <string>) { font-size: var(ident(\"--text-\" var(--k))) }.a{@apply --size(\"sm\")}.b{font-size:var(ident(\"--text-\" var(--k)))}",
        &CompileNativeCssOptions::default(),
    )
    .unwrap();
    let css = lower_css_directives_request(
        &LowerCssDirectivesRequest {
            definition_sources: parsed.definition_sources,
            native_output: parsed.native_output,
            manifest_input: parsed.manifest_input,
            style_definitions: parsed.style_definitions.unwrap_or_default(),
            warnings: parsed.warnings,
        },
        &LowerCssDirectivesOptions::default(),
    )
    .unwrap()
    .css
    .unwrap();
    // A known mixin argument resolves the name; a native declaration stays dynamic.
    assert!(css.contains(".a{font-size:var(--text-sm)}"), "{css}");
    assert!(
        css.contains(r#"font-size: var(ident("--text-" var(--k)));"#),
        "{css}"
    );
}
