use mastercss_compiler::{
    CompileCssStylesheetGraphInput, CompileNativeCssOptions, analyze_css_dependencies,
    analyze_css_resources, analyze_standalone_directives, compile_css_directives,
    compile_css_stylesheet_graph_input, compile_native_css, has_local_style_directives,
    inspect_css, resolve_prepared_css_import_graph,
};
use serde_json::{Value, json};

fn marked(source: &str) -> String {
    format!("\u{feff}{source}")
}

/// A mark is one UTF-16 unit, as the space these sources start with.
fn spaced(source: &str) -> String {
    format!(" {source}")
}

#[test]
fn a_byte_order_mark_never_joins_the_first_rule() {
    let source = "@import \"@master/css\";@source \"./é/**\";.a{color:red}";
    assert!(inspect_css(&marked(source)).has_master_entry);
    assert_eq!(
        serde_json::to_value(analyze_css_dependencies(&marked(source))).unwrap(),
        serde_json::to_value(analyze_css_dependencies(&spaced(source))).unwrap()
    );
    let analysis = analyze_standalone_directives(&marked(source));
    assert_eq!(analysis.extraction_policy.include, ["./é/**"]);
    assert!(has_local_style_directives(&marked("@reference \"./a.css\";"), "a.css").unwrap());
    assert_eq!(
        analyze_css_resources(&marked("@import \"./a.css\";.a{background:url(./a.png)}")),
        analyze_css_resources(&spaced("@import \"./a.css\";.a{background:url(./a.png)}"))
    );

    for (source, class) in [
        ("@theme{--color-a:red}", "color-a"),
        ("@utility a{color:red}", "color"),
        (".a{@apply --m}@mixin --m{color:red}", "--m"),
        ("@charset \"utf-8\";.a{color:red}", ".a"),
    ] {
        for preserve_native_source in [false, true] {
            let options = CompileNativeCssOptions {
                preserve_native_source,
                ..Default::default()
            };
            let result = compile_css_directives(&marked(source), &options).unwrap();
            let result = serde_json::to_string(&result).unwrap();
            assert!(result.contains(class), "{result}");
            assert!(!result.contains('\u{feff}'), "{result}");
            assert_eq!(
                result,
                serde_json::to_string(&compile_css_directives(&spaced(source), &options).unwrap())
                    .unwrap()
            );
        }
    }
    let native = compile_native_css(&marked(".a{color:red}"), &Default::default()).unwrap();
    assert!(native.css.starts_with(".a"), "{}", native.css);
}

#[test]
fn a_byte_order_mark_is_dropped_from_every_file_of_a_graph() {
    let compile = |prefix: &str, inline: bool| {
        let source = |css: &str| format!("{prefix}{css}");
        let input: CompileCssStylesheetGraphInput = serde_json::from_value(json!({
            "graph": {
                "entry": "entry.css",
                "files": {
                    "entry.css": source("@import \"./child.css\";@utility a{color:red}.a{background:url(./é.png)}"),
                    "child.css": source("@theme{--color-a:red}.child{color:red}"),
                },
                "edges": [{"from": "entry.css", "specifier": "./child.css", "resolved": "child.css"}],
            },
            "urls": {"entry.css": "/entry.css", "child.css": "/child.css"},
            "resourceURLs": {"entry.css": {"./é.png": "/é.png"}},
            "inlineImports": inline,
        }))
        .unwrap();
        serde_json::to_value(compile_css_stylesheet_graph_input(&input).unwrap()).unwrap()
    };
    for inline in [false, true] {
        let output = compile("\u{feff}", inline);
        assert_eq!(output, compile(" ", inline));
        assert!(!output.to_string().contains('\u{feff}'), "{output}");
    }

    let graph: Value = serde_json::to_value(
        resolve_prepared_css_import_graph(
            &serde_json::from_value(json!({
                "entry": "entry.css",
                "files": {
                    "entry.css": marked("@import \"./child.css\";.entry{color:red}"),
                    "child.css": marked("@reference \"./tokens.css\";.child{color:red}"),
                },
                "edges": [{"from": "entry.css", "specifier": "./child.css", "resolved": "child.css"}],
            }))
            .unwrap(),
        )
        .unwrap(),
    )
    .unwrap();
    assert_eq!(graph["source"], "  .child{color:red}.entry{color:red}");
    assert_eq!(graph["references"][0]["source"], "./tokens.css");
}
