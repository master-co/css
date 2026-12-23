use mastercss_compiler::{analyze_css_resources, compile_css_stylesheet_graph};
use serde_json::json;

#[test]
fn resources_use_css_url_and_image_set_grammar_including_authoring_bodies() {
    let source = r#"/* 😀 url(fake-comment) */
@import url(child.css);@namespace svg url(namespace-uri);@reference url(reference.css);
@theme { --hero: u\72l("im\61ge.png?q=1#part"); }
 @utility paint { background: image-set("small.png" 1x, url(big.png) type("image/png") 2x); }
.example { content:'url(fake-string)';mask:url(#mask);background:url('');src:URL(font.woff2);background-image:-webkit-image-set("retina.png" 2x); }
"#;
    let refs = analyze_css_resources(source);
    assert_eq!(
        refs.iter().map(|r| r.url.as_str()).collect::<Vec<_>>(),
        [
            "image.png?q=1#part",
            "small.png",
            "big.png",
            "font.woff2",
            "retina.png",
        ]
    );
    for r in &refs {
        let start = mastercss_lexer::utf16_to_byte_offset(source, r.start).unwrap();
        let end = mastercss_lexer::utf16_to_byte_offset(source, r.end).unwrap();
        let text = &source[start..end];
        assert!(text.contains('(') && text.ends_with(')'), "{text}");
    }
}

#[test]
fn opaque_url_payloads_and_invalid_values_do_not_create_nested_resources() {
    let source = r#".a{a:url(/*literal*/image.png);border:url(data:image/svg+xml,%3Csvg%3E);c:url("data:text/plain,url(fake)");d:url(bad space.png);e:image-set("bad.png" nonsense);f:var(--image,url(fallback.png));g:url(a\)b.png)}"#;
    assert_eq!(
        analyze_css_resources(source)
            .iter()
            .map(|r| r.url.as_str())
            .collect::<Vec<_>>(),
        [
            "/*literal*/image.png",
            "data:image/svg+xml,%3Csvg%3E",
            "data:text/plain,url(fake)",
            "fallback.png",
            "a)b.png",
        ]
    );
}

#[test]
fn source_owner_is_retained_when_theme_resource_is_used_in_another_file() {
    let request = serde_json::from_value(json!({
        "graph": {"entry":"entry", "files": {
            "entry":"@import './child.css';.example{@apply --always{background-image:var(--hero);}}",
            "child":"@theme {--hero:url(image.png)}.native{background:image-set('small.png' 1x,url(big.png) 2x)}"
        }, "edges":[{"from":"entry","specifier":"./child.css","resolved":"child"}]},
        "urls":{"entry":"/output/main.css","child":"/output/child.css"},
        "resourceURLs":{"child":{"image.png":"/original/child/image.png","small.png":"/original/child/small.png","big.png":"/original/child/big.png"}},
        "baseManifest":{"version":6,"languageVersion":18,"mixins":[{"name":"--always","body":[{"type":"contents","fallback":[]}]}],"utilities":[{"kind":"static","name":"always","body":[{"type":"contents","fallback":[]}]}]}
    })).unwrap();
    let result = compile_css_stylesheet_graph(&request).unwrap();
    assert!(
        result.stylesheets[0]
            .generated_css
            .contains("background-image:var(--hero)")
    );
    assert!(
        result.stylesheets[1]
            .css
            .contains("/original/child/small.png")
    );
    assert!(
        result.stylesheets[1]
            .css
            .contains("/original/child/big.png")
    );
    assert!(
        result
            .manifest
            .to_string()
            .contains("/original/child/image.png")
    );
}

#[test]
fn relocation_requires_complete_independent_mappings_and_preserves_local_fragments() {
    let base = json!({
        "graph":{"entry":"entry","files":{"entry":".a{background:url(image.png);mask:url(#mask);cursor:url(''),auto}"},"edges":[]},
        "urls":{"entry":"/output.css"},"baseManifest":{"version":6,"languageVersion":18,"mixins":[{"name":"--always","body":[{"type":"contents","fallback":[]}]}],"utilities":[{"kind":"static","name":"always","body":[{"type":"contents","fallback":[]}]}]},
        "resourceURLs":{}
    });
    for (map, expected) in [
        (json!({}), "Missing resource URL mapping for image.png"),
        (
            json!({"entry":{"image.png":"../still-relative.png"}}),
            "Resource URL must be root-relative or absolute",
        ),
    ] {
        let mut request = base.clone();
        request["resourceURLs"] = map;
        let error =
            compile_css_stylesheet_graph(&serde_json::from_value(request).unwrap()).unwrap_err();
        assert!(error.to_string().contains(expected), "{error}");
    }
    let mut request = base;
    request["resourceURLs"] = json!({"entry":{"image.png":"https://assets.test/a.png?q=1#part", "#mask":"/wrong-mask", "":"/wrong-empty"}});
    let result = compile_css_stylesheet_graph(&serde_json::from_value(request).unwrap()).unwrap();
    assert!(
        result.stylesheets[0]
            .css
            .contains("https://assets.test/a.png?q=1#part")
    );
    assert!(result.stylesheets[0].css.contains("#mask"));
    assert!(!result.stylesheets[0].css.contains("wrong-"));
}

#[test]
fn theme_urls_are_resolved_before_manifest_merging_and_unmapped_absolute_urls_survive() {
    let request = serde_json::from_value(json!({
        "graph":{"entry":"entry","files":{"entry":"@theme {--hero:url(images/hero.svg);--remote:url(https://assets.test/remote.svg)}.a{background:url(data:image/svg+xml,%3Csvg%3E);filter:url(#filter)}"},"edges":[]},
        "urls":{"entry":"/moved.css"},"baseManifest":{"version":6,"languageVersion":18,"mixins":[{"name":"--always","body":[{"type":"contents","fallback":[]}]}],"utilities":[{"kind":"static","name":"always","body":[{"type":"contents","fallback":[]}]}]},
        "resourceURLs":{"entry":{"images/hero.svg":"/original/images/hero.svg"}}
    })).unwrap();
    let output = compile_css_stylesheet_graph(&request).unwrap();
    assert!(
        output
            .manifest
            .to_string()
            .contains("/original/images/hero.svg")
    );
    assert!(
        output
            .manifest
            .to_string()
            .contains("https://assets.test/remote.svg")
    );
    assert!(
        output.stylesheets[0]
            .css
            .contains("data:image/svg+xml,%3Csvg%3E")
    );
    assert!(output.stylesheets[0].css.contains("#filter"));
}

#[test]
fn analysis_ranges_stay_in_original_source_across_removed_references_and_repeated_urls() {
    let source = "/*😀*/@reference 'other.css';.a{background:url(a.png),url(a.png)}";
    let analysis = mastercss_compiler::analyze_css_dependencies(source);
    assert_eq!(analysis.resources.len(), 2);
    assert!(!analysis.source_without_references.contains("@reference"));
    for resource in analysis.resources {
        let start = mastercss_lexer::utf16_to_byte_offset(source, resource.start).unwrap();
        let end = mastercss_lexer::utf16_to_byte_offset(source, resource.end).unwrap();
        assert_eq!(&source[start..end], "url(a.png)");
    }
}

#[test]
fn inline_theme_urls_keep_definition_ownership_in_apply_and_classes() {
    let request = serde_json::from_value(json!({
        "graph": {"entry":"entry", "files": {
            "entry":"@import './child.css';.example{@apply --surface}.native{background-image:var(--image-card)}",
            "child":"@theme inline{--image-card:url(image.png)}@mixin --surface{background-image:var(--image-card)} @utility surface {background-image:var(--image-card)}"
        }, "edges":[{"from":"entry","specifier":"./child.css","resolved":"child"}]},
        "urls":{"entry":"/output/main.css","child":"/output/child.css"},
        "resourceURLs":{"child":{"image.png":"/assets/child/image.png"}},
        "baseManifest":{"version":6,"languageVersion":18}
    })).unwrap();
    let result = compile_css_stylesheet_graph(&request).unwrap();
    let css = &result.stylesheets[0].css;
    assert!(css.contains("/assets/child/image.png"), "{css}");
    assert!(css.contains("var(--image-card)"), "{css}");
    let mut engine = mastercss_engine::EngineSession::create(&result.manifest.to_string()).unwrap();
    engine
        .ensure_class_rules(["surface", "(background-image:var(--image-card))"])
        .unwrap();
    let css = engine.css_text();
    assert_eq!(css.matches("/assets/child/image.png").count(), 2, "{css}");
    assert!(!css.contains("--image-card:"));
}

/// `var()` and `calc()` leave an `image-set()` unparsed until it is computed. Its
/// URLs are still resources, and nothing but their text changes.
#[test]
fn image_set_urls_relocate_beside_computed_values() {
    for (value, expected) in [
        (
            r#"image-set(var(--x) 1x, url(b.png) 2x)"#,
            r#"image-set(var(--x) 1x, url("/r/b.png") 2x)"#,
        ),
        (
            r#"IMAGE-SET("a.png" calc(1x * 2), URL( 'b.png' ) type("image/png") 1x)"#,
            r#"IMAGE-SET("/r/a.png" calc(1x * 2), URL( "/r/b.png" ) type("image/png") 1x)"#,
        ),
        (
            r#"-webkit-image-set(var(--x, "a.png") 1x, linear-gradient(red, var(--c, "b.png")) 2x)"#,
            r#"-webkit-image-set(var(--x, "/r/a.png") 1x, linear-gradient(red, var(--c, "b.png")) 2x)"#,
        ),
        (
            r#"image-set(url(https://x.test/a.png) var(--res), "a.png" var(--res))"#,
            r#"image-set(url(https://x.test/a.png) var(--res), "/r/a.png" var(--res))"#,
        ),
        // Without a computed part it is invalid, and stays as authored.
        (r#"image-set("a.png" 1q)"#, r#"image-set("a.png" 1q)"#),
    ] {
        let source = format!(".a{{background:{value}}}/*é*/.b{{@contents}}");
        let request = |source: &str| {
            serde_json::from_value(json!({
                "graph": {"entry":"entry", "files": {"entry":source}, "edges":[]},
                "urls":{"entry":"/entry.css"},
                "options":{"preserveNativeCSS":true,"preserveNativeSource":true},
                "resourceURLs":{"entry":{"a.png":"/r/a.png","b.png":"/r/b.png","https://x.test/a.png":"https://x.test/a.png"}}
            }))
            .unwrap()
        };
        let output =
            compile_css_stylesheet_graph(&request(&format!(".a{{background:{value}}}"))).unwrap();
        assert_eq!(
            output.stylesheets[0].css,
            format!(".a{{background:{expected}}}")
        );
        let error = compile_css_stylesheet_graph(&request(&source))
            .unwrap_err()
            .diagnostic();
        let start = source[..source.find("@contents").unwrap()]
            .encode_utf16()
            .count() as u32;
        assert_eq!(error.range.unwrap().start, start, "{value}");
    }
}
