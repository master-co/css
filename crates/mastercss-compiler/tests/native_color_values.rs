//! Color and background values the three CSS entries must print with their
//! authored meaning: `color-mix()` keeps its space, order, weights and
//! variables; system colors stay keywords; background lists keep their length.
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

/// Asserts each entry prints `expected` as the declaration block of `source`.
fn assert_declarations(source: &str, expected: &str) {
    for (name, entry) in ENTRIES {
        let css = entry(source).unwrap_or_else(|error| panic!("{name}: {source}: {error}"));
        let css = css.split_whitespace().collect::<Vec<_>>().join(" ");
        assert!(css.contains(expected), "{name}: {expected} in {css}");
    }
}

#[test]
fn color_mix_keeps_its_space_order_weights_and_variables() {
    for value in [
        // Weights that sum past 100% and an omitted weight are the browser's
        // to normalize: an omitted weight must not print as a negative one.
        "color-mix(in oklch, red 75%, blue 75%, green)",
        "color-mix(in oklch, red 20%, blue, green)",
        "color-mix(in oklch, var(--primary), transparent)",
    ] {
        assert_declarations(&format!(".a{{color:{value}}}"), &format!("color: {value};"));
    }
}

#[test]
fn system_colors_stay_keywords() {
    // Keywords are case-insensitive, so lowercase printing keeps their meaning.
    assert_declarations(
        ".a{background-color:AccentColor;color:AccentColorText;accent-color:var(--brand)}",
        "background-color: accentcolor; color: accentcolortext; accent-color: var(--brand);",
    );
}

#[test]
fn background_lists_keep_their_length() {
    assert_declarations(
        ".a{background-image:url(a.png);background-position:left,center,right}",
        "background-image: url(\"a.png\"); background-position: 0, center, 100%;",
    );
    assert_declarations(
        ".a{background-image:url(a.png),url(b.png),url(c.png);background-position:left}",
        "background-image: url(\"a.png\"), url(\"b.png\"), url(\"c.png\"); background-position: 0;",
    );
}
