use mastercss_compiler::{CssImportProvider, resolve_css_import_graph};

struct Files(String);
impl CssImportProvider for Files {
    type Error = String;
    fn load(&self, id: &str) -> Result<String, String> {
        match id {
            "entry" => Ok(self.0.clone()),
            "child" => Ok(".example{color:red}".into()),
            _ => Err("missing".into()),
        }
    }
    fn resolve(&self, specifier: &str, _: &str) -> Result<Option<String>, String> {
        Ok((specifier == "./child.css").then(|| "child".into()))
    }
}

#[test]
fn bh_0004_import_media_is_preserved_when_expanding() {
    let result =
        resolve_css_import_graph("entry", &Files("@import './child.css' print;".into())).unwrap();
    assert!(result.source.contains("@media print"), "{}", result.source);
}

#[test]
fn bh_0004_import_layer_is_preserved_when_expanding() {
    let result = resolve_css_import_graph(
        "entry",
        &Files("@import './child.css' layer(theme);".into()),
    )
    .unwrap();
    assert!(result.source.contains("@layer theme"), "{}", result.source);
}

#[test]
fn bh_0004_import_supports_is_preserved_when_expanding() {
    let result = resolve_css_import_graph(
        "entry",
        &Files("@import './child.css' supports(display:grid);".into()),
    )
    .unwrap();
    assert!(result.source.contains("@supports"), "{}", result.source);
}

#[test]
fn bh_0004_combined_conditions_wrap_layer_instead_of_declaring_it_unconditionally() {
    let result = resolve_css_import_graph(
        "entry",
        &Files("@import url('./child.css') layer(theme) supports(display:grid) print;".into()),
    )
    .unwrap();
    assert_eq!(
        result.source,
        "@supports (display: grid){@media print{@layer theme{.example{color:red}}}}"
    );
}

#[test]
fn bh_0004_anonymous_layers_remain_distinct_and_unqualified_css_stays_bare() {
    for (qualifier, expected) in [
        ("", ".example{color:red}"),
        (" layer", "@layer {.example{color:red}}"),
        (" layer(a.b)", "@layer a.b{.example{color:red}}"),
        (
            " screen, print",
            "@media screen, print{.example{color:red}}",
        ),
        (
            " supports((display:grid) and (color:red))",
            "@supports (display: grid) and (color: red){.example{color:red}}",
        ),
    ] {
        let source = format!("@import './child.css'{qualifier};@import './child.css'{qualifier};");
        let result = resolve_css_import_graph("entry", &Files(source)).unwrap();
        assert_eq!(result.source, expected.repeat(2));
        assert_eq!(result.dependencies, ["entry", "child"]);
    }
}

struct NestedFiles(&'static str);
impl CssImportProvider for NestedFiles {
    type Error = String;
    fn load(&self, id: &str) -> Result<String, String> {
        Ok(match id {
            "entry" => "@import 'child' layer(outer) supports(display:grid) screen;".into(),
            "child" => self.0.into(),
            "grandchild" => ".example{color:red}".into(),
            _ => return Err("missing".into()),
        })
    }
    fn resolve(&self, specifier: &str, _: &str) -> Result<Option<String>, String> {
        Ok(matches!(specifier, "child" | "grandchild").then(|| specifier.into()))
    }
}

#[test]
fn bh_0004_nested_local_imports_preserve_each_condition_and_layer_scope() {
    let result = resolve_css_import_graph("entry", &NestedFiles(
        "@import 'grandchild' layer(inner) supports(color:red) (min-width:500px);.child{display:block}"
    )).unwrap();
    assert_eq!(
        result.source,
        "@supports (display: grid){@media screen{@layer outer{@supports (color: red){@media (width >= 500px){@layer inner{.example{color:red}}}}.child{display:block}}}}"
    );
    assert_eq!(result.dependencies, ["entry", "child", "grandchild"]);
}

#[test]
fn bh_0004_external_import_keeps_its_authored_qualifiers() {
    let source =
        "@import 'https://example.test/style.css' layer(remote) supports(display:grid) print;";
    let result = resolve_css_import_graph("entry", &Files(source.into())).unwrap();
    assert_eq!(result.source, source);
}

#[test]
fn bh_0004_unresolved_nested_import_is_an_explicit_limit_not_invalid_nested_css() {
    let error = resolve_css_import_graph(
        "entry",
        &NestedFiles("@import 'https://example.test/style.css';.child{display:block}"),
    )
    .unwrap_err();
    assert!(
        error
            .to_string()
            .contains("resolve its nested imports first")
    );
}

/// An import qualifier wraps the imported rules, but the imported stylesheet's
/// definitions are global declarations. Keeping them inside the wrapper both
/// misrepresents them and leaves a directive the lowering cannot handle.
struct DefiningChild(&'static str);
impl CssImportProvider for DefiningChild {
    type Error = String;
    fn load(&self, id: &str) -> Result<String, String> {
        match id {
            "entry" => Ok("@import './child.css' layer(cards) supports(display:grid) screen;\n.after{margin:1px}".into()),
            "child" => Ok(self.0.into()),
            _ => Err("missing".into()),
        }
    }
    fn resolve(&self, specifier: &str, _: &str) -> Result<Option<String>, String> {
        Ok((specifier == "./child.css").then(|| "child".into()))
    }
}

#[test]
fn qualified_imports_reject_global_master_definitions() {
    for source in [
        "@custom-media --wide (width > 40rem);",
        "@theme { --color-card: red; }",
        "@mixin --print { @media print { @contents; } } @utility print { @media print { @contents; } }",
        " @mixin --card { padding: 1rem; } @utility card { padding: 1rem; } ",
        " @mixin --card { padding: 1rem; } @utility card { padding: 1rem; } ",
        " @mixin --card { padding: 1rem; } @utility card { padding: 1rem; } ",
    ] {
        let error = resolve_css_import_graph("entry", &DefiningChild(source)).unwrap_err();
        let message = error.to_string();
        assert!(message.contains("Qualified import"), "{message}");
        assert!(message.contains("./child.css"), "{message}");
        assert!(
            message.contains("without media/supports/layer"),
            "{message}"
        );
    }
}

#[test]
fn bh_0004_unqualified_import_leaves_definitions_where_they_were() {
    struct Plain;
    impl CssImportProvider for Plain {
        type Error = String;
        fn load(&self, id: &str) -> Result<String, String> {
            match id {
                "entry" => Ok("@import './child.css';\n.after{margin:1px}".into()),
                "child" => Ok("@mixin --paint {padding:2rem} @utility paint {padding:2rem}\n.card{padding:3rem}".into()),
                _ => Err("missing".into()),
            }
        }
        fn resolve(&self, specifier: &str, _: &str) -> Result<Option<String>, String> {
            Ok((specifier == "./child.css").then(|| "child".into()))
        }
    }
    let result = resolve_css_import_graph("entry", &Plain).unwrap();
    assert_eq!(
        result.source,
        "@mixin --paint {padding:2rem} @utility paint {padding:2rem}\n.card{padding:3rem}\n.after{margin:1px}"
    );
}

/// An unresolved import is hoisted to the top, which also hoists the first
/// appearance of the layer it names. Pin the authored order so the hoist cannot
/// reorder the cascade, and leave stylesheets it cannot reorder untouched.
struct ExternalAfterLocal(&'static str);
impl CssImportProvider for ExternalAfterLocal {
    type Error = String;
    fn load(&self, id: &str) -> Result<String, String> {
        Ok(match id {
            "entry" => self.0,
            "./local.css" => ".example{color:red}",
            "./nested.css" => "@import './local.css';@import './external.css';",
            "./external.css" => "@import 'https://example.test/style.css'",
            "./layers.css" => "@layer theme, base;@layer base{.base{color:red}}",
            "./open-comment.css" => ".example{color:red}/* tail",
            "./open-block.css" => ".example{color:red",
            "./open-statement.css" => "@source \"./a\"",
            _ => return Err("missing".into()),
        }
        .into())
    }
    fn resolve(&self, specifier: &str, _: &str) -> Result<Option<String>, String> {
        Ok(specifier.starts_with("./").then(|| specifier.to_owned()))
    }
}

#[test]
fn bh_0004_hoisted_external_import_pins_the_authored_layer_order() {
    let result = resolve_css_import_graph(
        "entry",
        &ExternalAfterLocal(
            "@import './local.css' layer(a);@import 'https://example.test/style.css' layer(b);",
        ),
    )
    .unwrap();
    assert!(
        result.source.starts_with("@layer a, b;\n"),
        "{}",
        result.source
    );
}

/// Moving an import above rules of its own cascade layer would let them override it.
#[test]
fn an_external_import_after_rules_of_its_layer_is_an_error() {
    for source in [
        "@import './local.css';@import 'https://example.test/style.css';",
        "@import './local.css' layer(a);@import 'https://example.test/style.css' layer(a);",
        "@import './local.css' layer(a.b);@import 'https://example.test/style.css' layer(a);",
        "@import './local.css' layer;@import 'https://example.test/style.css' layer(a);",
        "@import './local.css' layer(a) print;@import 'https://example.test/style.css' layer(a);",
        "@import './nested.css';",
        // No statement can place the layer `d` after an anonymous one.
        "@import './local.css' layer(a);@import 'https://example.test/a.css' layer;@layer d{.d{color:red}}@import 'https://example.test/style.css' layer(e);",
    ] {
        let error = resolve_css_import_graph("entry", &ExternalAfterLocal(source)).unwrap_err();
        assert!(
            matches!(error, mastercss_compiler::CompilerError::Import { .. }),
            "{source}: {error:?}"
        );
        let message = error.to_string();
        assert!(
            message.contains("@import 'https://example.test/style.css'"),
            "{message}"
        );
    }
}

#[test]
fn external_imports_lead_without_changing_the_cascade() {
    for (source, expected) in [
        // Unlayered rules override every layer, wherever the import is.
        (
            "@import './local.css' layer(a);@import 'https://example.test/style.css';",
            "@import 'https://example.test/style.css';\n@layer a{.example{color:red}}",
        ),
        (
            "@import './local.css';@import 'https://example.test/style.css' layer(a);",
            "@import 'https://example.test/style.css' layer(a);\n.example{color:red}",
        ),
        // Definitions are not rules, and an `@layer` in a comment is no statement.
        (
            "@theme{--a:red}/* @layer x; */@import './local.css' layer(a);@import 'https://example.test/style.css' layer(b);",
            "@layer a, b;\n@import 'https://example.test/style.css' layer(b);\n@theme{--a:red}/* @layer x; */@layer a{.example{color:red}}",
        ),
        // The layers of inlined files keep their place too.
        (
            "@import './layers.css';@import './local.css' layer(c);@import 'https://example.test/style.css' layer(e);",
            "@layer theme, base;\n@layer c, e;\n@import 'https://example.test/style.css' layer(e);\n@layer base{.base{color:red}}@layer c{.example{color:red}}",
        ),
        (
            "@import './local.css' layer(a);@import 'https://example.test/style.css' layer;@layer d{.d{color:red}}",
            "@layer a;\n@import 'https://example.test/style.css' layer;\n@layer a{.example{color:red}}@layer d{.d{color:red}}",
        ),
        // Imports are not separated: a statement between them would end them.
        (
            "@import 'https://example.test/a.css';@import './layers.css';@import 'https://example.test/style.css' layer(e)",
            "@layer theme, base, e;\n@import 'https://example.test/a.css';\n@import 'https://example.test/style.css' layer(e);\n@layer theme, base;@layer base{.base{color:red}}",
        ),
        // One that already leads stays where it is.
        (
            "@charset \"utf-8\";@layer a,b;@import 'https://example.test/style.css';@import './local.css';",
            "@charset \"utf-8\";@layer a,b;@import 'https://example.test/style.css';.example{color:red}",
        ),
        (
            "@import './external.css';@import './local.css';",
            "@import 'https://example.test/style.css';.example{color:red}",
        ),
    ] {
        let result = resolve_css_import_graph("entry", &ExternalAfterLocal(source)).unwrap();
        assert_eq!(result.source, expected, "{source}");
        mastercss_compiler::compile_css_directives(&result.source, &Default::default())
            .unwrap_or_else(|error| panic!("{source}: {error}"));
    }
}

#[test]
fn an_inlined_file_ends_where_it_ends() {
    for (child, expected) in [
        (
            "open-comment",
            ".example{color:red}/* tail*/.after{color:red}",
        ),
        ("open-block", ".example{color:red}.after{color:red}"),
        ("open-statement", "@source \"./a\";.after{color:red}"),
    ] {
        let source: &'static str = format!("@import './{child}.css';.after{{color:red}}").leak();
        let result = resolve_css_import_graph("entry", &ExternalAfterLocal(source)).unwrap();
        assert_eq!(result.source, expected);
    }
}

#[test]
fn bh_0004_an_authored_layer_order_is_never_restated() {
    let result = resolve_css_import_graph(
        "entry",
        &ExternalAfterLocal(
            "@layer a,b;@import './local.css' layer(a);@import 'https://example.test/style.css' layer(b);",
        ),
    )
    .unwrap();
    assert_eq!(
        result.source.matches("@layer a").count(),
        2,
        "{}",
        result.source
    );
    assert!(
        result.source.starts_with("@layer a,b;"),
        "{}",
        result.source
    );
}

#[test]
fn bh_0004_layer_blocks_take_part_in_the_authored_order() {
    let result = resolve_css_import_graph(
        "entry",
        &ExternalAfterLocal(
            "@layer base{.base{display:block}}@import './local.css' layer(a);@import 'https://example.test/style.css' layer(b);",
        ),
    )
    .unwrap();
    assert!(
        result.source.starts_with("@layer base, a, b;\n"),
        "{}",
        result.source
    );
}

#[test]
fn bh_0004_a_fully_resolved_graph_keeps_its_bytes() {
    struct AllLocal;
    impl CssImportProvider for AllLocal {
        type Error = String;
        fn load(&self, id: &str) -> Result<String, String> {
            match id {
                "entry" => Ok("@import './local.css' layer(a);@layer b{.b{display:block}}".into()),
                "child" => Ok(".example{color:red}".into()),
                _ => Err("missing".into()),
            }
        }
        fn resolve(&self, specifier: &str, _: &str) -> Result<Option<String>, String> {
            Ok((specifier == "./local.css").then(|| "child".into()))
        }
    }
    let result = resolve_css_import_graph("entry", &AllLocal).unwrap();
    assert!(!result.source.contains("@layer a, b;"), "{}", result.source);
}

struct DiamondFiles;

impl CssImportProvider for DiamondFiles {
    type Error = String;
    fn load(&self, id: &str) -> Result<String, String> {
        let level: usize = id.parse().map_err(|_| "missing".to_owned())?;
        Ok(if level == 30 {
            ".example{color:red}".into()
        } else {
            format!("@import './{next}';@import './{next}';", next = level + 1)
        })
    }
    fn resolve(&self, specifier: &str, _: &str) -> Result<Option<String>, String> {
        Ok(specifier.strip_prefix("./").map(str::to_owned))
    }
}

#[test]
fn repeated_shared_imports_stop_before_growing_exponentially() {
    let started = std::time::Instant::now();
    let error = resolve_css_import_graph("0", &DiamondFiles).unwrap_err();
    assert!(error.to_string().contains("more than"), "{error}");
    assert!(started.elapsed() < std::time::Duration::from_secs(5));
}

/// `(--name)` in the media queries of a retained import is an alias only a browser
/// would see. The dashed names of its layer and `supports()` are ordinary CSS.
#[test]
fn a_retained_import_keeps_dashed_names_outside_its_media_queries() {
    use mastercss_compiler::{compile_css_directives, compile_native_css};
    for qualifiers in [
        "supports(--css: variables)",
        "supports(width: var(--x))",
        "layer(--foo)",
        "layer supports((--css: variables) and (display: grid)) (width >= 1px)",
    ] {
        for url in ["\"https://x.test/a.css\"", "url(https://x.test/a.css)"] {
            let source = format!("@import {url} {qualifiers};.a{{color:red}}");
            let result = compile_css_directives(&source, &Default::default())
                .unwrap_or_else(|error| panic!("{source}: {error}"));
            assert!(result.native_css.starts_with("@import"), "{source}");
            compile_native_css(&source, &Default::default())
                .unwrap_or_else(|error| panic!("{source}: {error}"));
            let request = serde_json::from_value(serde_json::json!({
                "graph":{"entry":"a.css","files":{"a.css":source},"edges":[]},
                "urls":{"a.css":"/a.css"}
            }))
            .unwrap();
            mastercss_compiler::compile_css_stylesheet_graph(&request)
                .unwrap_or_else(|error| panic!("{source}: {error}"));
        }
    }
    let alias = "@custom-media --wide (width>=1px);@import \"https://x.test/a.css\" layer(--foo) screen and (--wide);";
    let error = compile_native_css(alias, &Default::default()).unwrap_err();
    assert!(error.to_string().contains("custom media"), "{error}");
}
