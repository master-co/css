//! Sources as an editor holds them mid-edit: cut short, or with one stray delimiter.
//! They may fail, but only with a diagnostic; a panic aborts the host process.
use mastercss_compiler::{
    CompileCssDirectivesResult, CompileNativeCssOptions, LowerCssDirectivesOptions,
    LowerCssDirectivesRequest, analyze_css_dependencies, analyze_css_resources,
    compile_css_directives, compile_css_stylesheet_graph, compile_native_css,
    lower_css_directives_request,
};
use mastercss_schema::ErrorCode;
use serde_json::json;

const SOURCES: &[&str] = &[
    "@utility foo(--n <integer>: 2) { color: red; &:hover { width: calc(var(--n) * 1px) } @media print { @contents { --é: \"é\" } } }",
    "@mixin --m(--n <string>: \"é\") { @contents { color: red } } .a { @apply --m(\"x\") { &:hover { color: blue } } }",
    "@import \"./é.css\" layer(a) supports(display: grid) screen; @reference \"./é.css\"; @source not \"é\"; @safelist keyframes \"é\";",
    "@theme { --color-é: red; --x: { a: b } } @theme dark { --color-é: url(é.png) !important }",
    "@custom-media --sm (width >= 1px); @custom-container --md (width >= 1px); @media (--sm) { .é { color: red } }",
    "@layer a { @keyframes é { from { color: red } to { color: blue !important } } } .a { animation: é 1s; background: image-set(\"é.png\" 1x) }",
];

fn options(preserve_native_source: bool) -> CompileNativeCssOptions {
    CompileNativeCssOptions {
        preserve_native_source,
        ..Default::default()
    }
}

fn exercise(source: &str) {
    analyze_css_dependencies(source);
    analyze_css_resources(source);
    let _ = compile_native_css(source, &options(false));
    for preserve_native_source in [false, true] {
        let Ok(parsed) = compile_css_directives(source, &options(preserve_native_source)) else {
            continue;
        };
        let _ = lower_css_directives_request(
            &LowerCssDirectivesRequest {
                definition_sources: parsed.definition_sources,
                native_output: parsed.native_output,
                manifest_input: parsed.manifest_input,
                style_definitions: parsed.style_definitions.unwrap_or_default(),
                warnings: parsed.warnings,
            },
            &LowerCssDirectivesOptions::default(),
        );
    }
    let request = serde_json::from_value(json!({
        "graph": {"entry": "é.css", "files": {"é.css": source}, "edges": []},
        "urls": {"é.css": "/é.css"},
    }))
    .unwrap();
    let _ = compile_css_stylesheet_graph(&request);
}

#[test]
fn malformed_sources_never_panic() {
    for source in SOURCES {
        for (index, _) in source.char_indices() {
            let (before, after) = source.split_at(index);
            exercise(before);
            for stray in ["{ {", "}", "(", "\"", ";", "/*", "\\"] {
                exercise(&format!("{before}{stray}{after}"));
                exercise(&format!("{before}{stray}"));
            }
        }
    }
}

#[test]
fn a_block_without_a_selector_is_a_directive_error() {
    for source in [
        "@utility foo { { color: red } }",
        "@utility foo {\n  {\n",
        "@utility foo{{color:red}}",
        "@mixin --m { &:hover { { color: red } } }",
        "@mixin --m { @media print { { color: red } } }",
        "@mixin --m { @contents; } .a { @apply --m { { color: red } } }",
    ] {
        let error = compile_css_directives(source, &options(false))
            .err()
            .unwrap_or_else(|| panic!("{source}"))
            .diagnostic();
        assert_eq!(error.code, ErrorCode::CssDirectiveError, "{source}");
        assert!(
            error.message.contains("requires a selector"),
            "{source}: {}",
            error.message
        );
    }
}

/// The message of the error `source` fails with, and the source text it points at.
fn body_error(source: &str) -> (String, String) {
    let error = compile_css_directives(source, &options(false))
        .err()
        .unwrap_or_else(|| panic!("{source}"))
        .diagnostic();
    assert_eq!(error.code, ErrorCode::CssDirectiveError, "{source}");
    let range = error.range.unwrap_or_else(|| panic!("{source}"));
    let text = source.encode_utf16().collect::<Vec<_>>();
    let text = &text[range.start as usize..range.end as usize];
    (error.message, String::from_utf16(text).unwrap())
}

#[test]
fn an_invalid_selector_in_a_mixin_body_is_an_error_at_the_selector() {
    for selector in [
        "& >",
        "& > > a",
        "&,",
        ", a",
        "&:hover,, a",
        "&:",
        "&.",
        ".a*",
        "&:hover%",
        "&[open",
        // The type selector cannot lead these compounds.
        ".x&div",
        "&&*",
        ":is([open]&svg|a)",
    ] {
        for (start, end) in [
            (
                "/* é😀 */ @utility foo { color: red; ",
                " { color: blue } }",
            ),
            ("@utility foo { @media print { ", " { color: blue } } }"),
            ("@mixin --m { &:hover { ", " { color: blue } } }"),
            ("@mixin --m { @contents { ", " { color: blue } } }"),
            (
                "@mixin --m { @contents; } .a { color: red; @apply --m { ",
                " { color: blue } } }",
            ),
        ] {
            // An open bracket takes in the rest of the source.
            if selector == "&[open" {
                assert!(
                    compile_css_directives(&format!("{start}{selector}{end}"), &options(false))
                        .is_err()
                );
                continue;
            }
            let (message, text) = body_error(&format!("{start}{selector}{end}"));
            assert_eq!(text, selector, "{message}");
            assert!(
                message.ends_with(&format!("Invalid selector: {selector}")),
                "{message}"
            );
        }
    }
    for selector in [
        "&*",
        "&div",
        "&svg|a",
        "&-item",
        "> a",
        "+ &",
        "a, > b",
        ".x&",
        "& *",
        "&:has(> img)",
        "&:nth-child(2n + 1 of .a)",
        "&:lang(\"en\")",
        "&::part(label)",
        "&[data-x=\"&div,\"]",
        "&:not(&div)",
    ] {
        compile(
            &format!("@utility foo {{ {selector} {{ color: red }} }}"),
            false,
        );
        compile(
            &format!("@mixin --m {{ {selector} {{ color: red }} }}"),
            false,
        );
    }
    // The block of a custom property holds a value, not rules.
    compile("@utility foo { --x: { & > { a: b } } }", false);
}

#[test]
fn an_unclosed_string_in_a_mixin_body_is_an_error_at_the_string() {
    for (source, string) in [
        ("@utility foo{content:\"a", "\"a"),
        ("@utility foo{content:'é😀", "'é😀"),
        ("@utility foo{content:\"", "\""),
        ("@utility foo{content:\"a\\\"", "\"a\\\""),
        ("@mixin --m{color:red;&:hover{content:\"a}}", "\"a}}"),
        ("@utility foo{content:\"a\n;color:red}.b{color:blue}", "\"a"),
        ("@utility foo{background:url(\"a.png)", "\"a.png)"),
        ("@mixin --m{@contents}.a{@apply --m{content:'a", "'a"),
    ] {
        let (message, text) = body_error(source);
        assert_eq!(text, string, "{source}: {message}");
        assert!(message.ends_with("Unclosed string"), "{source}: {message}");
    }
    for source in [
        "@utility foo{content:\"a\\\"b\";quotes:'\"' '\"'}",
        "@utility foo{content:\"a\\\nb\"}",
        "@utility foo{content:\"\"",
        "@utility foo{background:url(it's.png)}",
    ] {
        compile(source, false);
    }
}

fn compile(source: &str, preserve_native_source: bool) -> CompileCssDirectivesResult {
    compile_css_directives(source, &options(preserve_native_source))
        .unwrap_or_else(|error| panic!("{source}: {error}"))
}

/// The last statement of a file needs no semicolon.
#[test]
fn a_statement_directive_can_end_with_the_file() {
    for end in ["", "\n", " /* end */", ";"] {
        for preserve_native_source in [false, true] {
            let read = |statement: &str| {
                let source = format!(".a{{color:red}}{statement}{end}");
                let result = compile(&source, preserve_native_source);
                assert!(!result.native_css.contains('@'), "{}", result.native_css);
                assert!(result.notices.is_empty(), "{source}: {:?}", result.notices);
                result
            };
            assert!(read("@prune native").extraction_policy.prune_native);
            assert!(read("@preserve native").extraction_policy.preserve_native);
            let policy = read("@source \"a\"").extraction_policy;
            assert_eq!(policy.include, ["a"]);
            assert_eq!(read("@safelist \"b\"").extraction_policy.safelist, ["b"]);
            assert_eq!(
                read("@blocklist \"c\"").extraction_policy.blocklist.len(),
                1
            );
            let references = read("@reference \"./d.css\"").references.unwrap();
            assert_eq!(references[0].source, "./d.css");
        }
    }
}

/// CSS closes what a file leaves open. Hosts append generated CSS to the output, so
/// source kept as authored is closed as well.
#[test]
fn preserved_source_closes_what_it_leaves_open() {
    for (source, expected) in [
        (".a{color:red}/* tail", ".a{color:red}/* tail*/"),
        (".a{color:red}/* tail *", ".a{color:red}/* tail **/"),
        (".a{color:red", ".a{color:red}"),
        ("@media print{.a{color:red}", "@media print{.a{color:red}}"),
        (".a{width:calc(1px + (2px", ".a{width:calc(1px + (2px))}"),
        (".a{content:\"é", ".a{content:\"é\"}"),
        (".a{content:'\"\\", ".a{content:'\"\\\n'}"),
        (".a{color:red}/* \"{ */", ".a{color:red}/* \"{ */"),
        (
            "@import \"https://x.test/a.css\"",
            "@import \"https://x.test/a.css\";",
        ),
        ("@layer a, b /* end */", "@layer a, b /* end */;"),
    ] {
        assert_eq!(compile(source, true).native_css, expected, "{source}");
        let native = compile_native_css(source, &options(true)).unwrap();
        assert_eq!(native.css, expected, "{source}");
    }
    let source = "@media print{@keyframes k{to{color:red";
    for native in ["", "@preserve native;"] {
        let result = compile(&format!("{native}{source}"), true);
        let keyframes = result.manifest_input.keyframes.unwrap();
        assert_eq!(keyframes[0].text, "@keyframes k{to{color:red}}");
    }
    // Directives the file leaves open are consumed as usual.
    for source in [
        "@utility a{color:red",
        ".a{@apply --m;}@mixin --m{color:red",
    ] {
        let result = compile(source, true);
        assert!(
            !result.native_css.contains("color"),
            "{}",
            result.native_css
        );
    }
    let aliased = "@custom-media --s (width>1px);@media (--s){.a{color:red";
    let native = compile_native_css(aliased, &options(false)).unwrap();
    assert!(!native.css.contains("--s"), "{}", native.css);
    assert!(native.css.contains(".a"), "{}", native.css);
}
