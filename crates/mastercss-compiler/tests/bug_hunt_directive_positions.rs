use mastercss_compiler::compile_css_stylesheet_graph;
use serde_json::json;

#[test]
fn diagnostics_after_source_directives_retain_original_utf16_offsets() {
    for prefix in [
        "@source './src/**';\n",
        "@reference './😀.css';\r\n@source './src/**';@preserve native;\n",
        "@source './😀.html';\n/*😀*/@source './src/**';\n",
    ] {
        for (body, token) in [
            (".example {\n  @contents;\n}", "@contents"),
            ("@contents;", "@contents"),
        ] {
            let source = format!("{prefix}{body}");
            let request = serde_json::from_value(json!({
                "graph":{"entry":"entry.css","files":{"entry.css":source},"edges":[]},
                "urls":{"entry.css":"/entry.css"},
                "baseManifest":{"version":6,"languageVersion":18,"mixins":[],"utilities":[]},
                "resolutionManifest":{"version":6,"languageVersion":18,"mixins":[],"utilities":[]}
            }))
            .unwrap();
            let error = compile_css_stylesheet_graph(&request)
                .unwrap_err()
                .diagnostic();
            assert_eq!(error.source.as_deref(), Some("entry.css"));
            let start = source[..source.find(token).unwrap()].encode_utf16().count() as u32;
            let range = error
                .range
                .as_ref()
                .unwrap_or_else(|| panic!("{source}: {error:?}"));
            assert_eq!(range.start, start, "{source}: {error:?}");
            assert_eq!(
                range.end,
                start + token.encode_utf16().count() as u32,
                "{source}"
            );
        }
    }
}

/// Compilation ignores these; saying so is a warning, so the stylesheet still builds.
#[test]
fn ignored_statement_directives_are_reported_where_they_are() {
    for (statement, message) in [
        (
            "@media print{@source \"a\";}",
            "@source has no effect inside a rule",
        ),
        (
            ".a{@SAFELIST \"a\";color:red}",
            "@safelist has no effect inside a rule",
        ),
        (
            "@layer x{@prune native;}",
            "@prune has no effect inside a rule",
        ),
        (
            "@media print{@reference \"./x.css\";}",
            "@reference has no effect inside a rule",
        ),
        ("@safelist \"a\"{}", "@safelist has no effect with a block"),
        ("@preserve native{}", "@preserve has no effect with a block"),
        (
            "@reference url(\"./a.css\");",
            "@reference takes one quoted stylesheet path",
        ),
        (
            "@reference x;",
            "@reference takes one quoted stylesheet path",
        ),
        ("@prune foo;", "@prune takes `native`"),
        ("@preserve", "@preserve takes `native`"),
        ("@source a;", "@source takes one or more quoted globs"),
        (
            "@source \"a\" not \"b\";",
            "@source takes one or more quoted globs",
        ),
        (
            "@blocklist a;",
            "@blocklist takes one or more quoted classes",
        ),
    ] {
        let source = format!("/*😀*/.é{{background:url(./a.png)}}\n{statement}");
        let request = serde_json::from_value(json!({
            "graph":{"entry":"entry.css","files":{"entry.css":source},"edges":[]},
            "urls":{"entry.css":"/entry.css"},
            "resourceURLs":{"entry.css":{"./a.png":"/a-longer-name.png"}}
        }))
        .unwrap();
        let graph = compile_css_stylesheet_graph(&request).unwrap().directives;
        let single =
            mastercss_compiler::compile_css_directives(&source, &Default::default()).unwrap();
        for (notices, file) in [
            (&graph.notices, "entry.css"),
            (&single.notices, "master.css"),
        ] {
            assert_eq!(notices.len(), 1, "{statement}: {notices:?}");
            assert!(notices[0].message.starts_with(message), "{notices:?}");
            let reference = notices[0].source.as_ref().unwrap();
            assert_eq!(reference.file.as_deref(), Some(file));
            let start = source[..source.rfind('@').unwrap()].encode_utf16().count() as u32;
            assert_eq!(reference.range.start, start, "{statement}");
            assert_eq!(reference.loc.as_ref().unwrap().start.line, 2, "{statement}");
        }
    }
    let valid = "@source \"a\" \"b\";@source not \"c\";@safelist \"d\";@safelist keyframes \"e\";@blocklist \"f*\";@prune native;@PRESERVE Native";
    let result = mastercss_compiler::compile_css_directives(valid, &Default::default()).unwrap();
    assert_eq!(result.notices, []);
}
