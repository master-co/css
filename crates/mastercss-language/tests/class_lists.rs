//! Which text of a document is a class list.

use mastercss_language::{
    AnalyzeDocumentRequestIr, LanguageColorCandidateInputIr, LanguageDocumentSettingsIr,
    LanguageSession,
};
use std::time::Instant;

fn settings(value: serde_json::Value) -> LanguageDocumentSettingsIr {
    serde_json::from_value(value).unwrap()
}

/// Each class with its source text when the two differ.
fn classes_with(source: &str, language: &str, settings: serde_json::Value) -> Vec<String> {
    let session = LanguageSession::create(r#"{"version":6,"languageVersion":18}"#).unwrap();
    let request: AnalyzeDocumentRequestIr = serde_json::from_value(serde_json::json!({
        "source": source,
        "languageId": language,
        "settings": settings,
    }))
    .unwrap();
    session
        .analyze_document(&request)
        .unwrap()
        .class_positions
        .into_iter()
        // An empty list keeps a position, where completion starts.
        .filter(|position| !position.token.is_empty())
        .map(|position| {
            if position.token == position.raw {
                position.token
            } else {
                format!("{} <- {}", position.token, position.raw)
            }
        })
        .collect()
}

fn classes(source: &str, language: &str) -> Vec<String> {
    classes_with(source, language, serde_json::json!({}))
}

#[test]
fn an_apostrophe_in_text_does_not_open_a_string() {
    assert_eq!(
        classes("<p>Don't</p>\n<div class=\"flex\">It's</div>", "html"),
        ["flex"]
    );
    assert_eq!(
        classes(
            "const a = <p>Don't</p>\nconst b = <i className=\"flex\">it's</i>\nclsx('block')",
            "javascriptreact"
        ),
        ["flex", "block"]
    );
    assert_eq!(
        classes(
            "// don't\nclsx('block') /* \" */\nclsx(\"flex\")",
            "typescript"
        ),
        ["block", "flex"]
    );
}

#[test]
fn comments_and_regular_expressions_hold_no_classes() {
    assert_eq!(
        classes("<!-- <a class=\"block\"> --><a class=\"flex\">", "html"),
        ["flex"]
    );
    assert_eq!(
        classes(
            "// clsx('block')\n/* clsx('block') */ const a = /clsx('block')/g; clsx('flex')",
            "javascript"
        ),
        ["flex"]
    );
    assert_eq!(
        classes("const a = 4 / 2; clsx('flex') / 2", "javascript"),
        ["flex"]
    );
}

#[test]
fn long_expressions_keep_their_class_context() {
    let padding = "active && ".repeat(200);
    assert_eq!(
        classes(&format!("clsx({padding} 'flex')"), "typescript"),
        ["flex"]
    );
    assert_eq!(
        classes(&format!("<div :class=\"[{padding} 'flex']\"></div>"), "vue"),
        ["flex"]
    );
}

#[test]
fn a_function_name_matches_whole_names() {
    let settings = serde_json::json!({ "classFunctions": ["cv", "class", "tw.*"] });
    let classes = |source| classes_with(source, "typescript", settings.clone());
    assert!(classes("socket.recv('block'); subclass('block'); xclsx('block')").is_empty());
    assert!(classes("myclassnames('block')").is_empty());
    assert_eq!(
        classes("cv('block'); utils.cv('flex'); utils?.cv('grid')"),
        ["block", "flex", "grid"]
    );
    assert_eq!(
        classes("el.classList.add('block'); el?.classList?.toggle('flex', on)"),
        ["block", "flex"]
    );
    assert!(classes("set.add('block'); el.classList.contains('block')").is_empty());
}

#[test]
fn a_string_an_expression_compares_is_no_class_list() {
    assert_eq!(
        classes(
            "clsx(size === 'block' && 'flex', 'hidden' !== size && 'grid')",
            "typescript"
        ),
        ["flex", "grid"]
    );
    assert_eq!(
        classes("clsx(styles['block'], 'flex')", "typescript"),
        ["flex"]
    );
}

#[test]
fn a_recipe_holds_classes_but_not_variant_names() {
    let source = "cva('flex', { variants: { size: { 'block': 'grid', sm: 'hidden' } }, \
                  compoundVariants: [{ size: 'block', class: 'inline' }], \
                  defaultVariants: { size: 'block' } })";
    assert_eq!(
        classes(source, "typescript"),
        ["flex", "grid", "hidden", "inline"]
    );
}

#[test]
fn a_class_that_an_expression_completes_is_left_out() {
    assert_eq!(
        classes("clsx(`flex p-${size} block`)", "typescript"),
        ["flex", "block"]
    );
    assert_eq!(
        classes("clsx(`flex ${on ? 'grid' : 'hidden'}`)", "typescript"),
        ["flex", "grid", "hidden"]
    );
    assert_eq!(classes("clsx('flex p-' + size)", "typescript"), ["flex"]);
    assert_eq!(classes("clsx('flex ' + size)", "typescript"), ["flex"]);
    assert_eq!(
        classes("<div class=\"flex p-{{ size }} block\"></div>", "html"),
        ["flex", "block"]
    );
    assert_eq!(
        classes(
            "<div class=\"flex p-{size} {on ? 'grid' : ''}\"></div>",
            "svelte"
        ),
        ["flex", "grid"]
    );
}

#[test]
fn character_references_decode_to_the_class_they_write() {
    assert_eq!(
        classes("<div class=\"hidden@&lt;md block\"></div>", "html"),
        ["hidden@<md <- hidden@&lt;md", "block"]
    );
}

#[test]
fn server_and_other_languages_keep_their_markup() {
    assert_eq!(
        classes(
            "<?php $a = 'don'; // it's\n?>\n<div class=\"flex <?= $on ? 'grid' : '' ?>\"></div>",
            "php"
        ),
        ["flex", "grid"]
    );
    assert_eq!(
        classes(
            "fn view<'a>() { rsx! { div { class: \"flex\", \"it's\" } } let c = '\"'; html! { <p class=\"grid\"></p> } }",
            "rust"
        ),
        ["flex", "grid"]
    );
    assert_eq!(
        classes(
            "export const A = () => html`<p class=\"flex ${on}\"></p>`",
            "typescript"
        ),
        ["flex"]
    );
}

#[test]
fn typescript_generics_are_not_elements() {
    let source = "const a = <T,>(v: T) => v\nconst b = <T extends object>(v: T) => v\n\
                  function c(x: Array<string>) { return clsx('flex') }\n<i className=\"grid\" />";
    assert_eq!(classes(source, "typescriptreact"), ["flex", "grid"]);
}

#[test]
fn settings_change_bindings_and_unknown_calls() {
    let source = "<div :class=\"'flex'\" class=\"block\"></div>";
    assert_eq!(classes(source, "vue"), ["flex", "block"]);
    assert_eq!(
        classes_with(
            source,
            "vue",
            serde_json::json!({ "classAttributeBindings": { ":class": false } })
        ),
        ["block"]
    );
    let source = "clsx('flex', t('block'))";
    assert_eq!(classes(source, "typescript"), ["flex", "block"]);
    assert_eq!(
        classes_with(
            source,
            "typescript",
            serde_json::json!({ "knownCallsOnly": true })
        ),
        ["flex"]
    );
    // Omitted settings keep their defaults.
    assert_eq!(
        settings(serde_json::json!({})),
        LanguageDocumentSettingsIr::default()
    );
}

#[test]
fn unfinished_source_keeps_the_rest_of_the_document() {
    assert_eq!(classes("const a = `\nclsx('flex')", "typescript"), ["flex"]);
    assert_eq!(
        classes("<div class=\"flex\"\n<p class=\"block\"></p>", "html"),
        ["flex", "block"]
    );
}

#[test]
fn hostile_nesting_stays_linear() {
    let session = LanguageSession::create(r#"{"version":6,"languageVersion":18}"#).unwrap();
    for (language, part) in [
        ("php", "<?"),
        ("php", "<?php '<b class=\"a\">"),
        ("html", "{{"),
        ("html", "<a b=\"`${"),
        ("html", "<%"),
        ("vue", "<a :class=\"['"),
        ("svelte", "<a class=\"{`${"),
        ("svelte", "{#if `"),
        ("astro", "{<a>`${"),
        ("mdx", "`{<a b={"),
        ("typescriptreact", "<a b={`${"),
        ("typescriptreact", "clsx([{("),
        ("typescriptreact", "clsx("),
        ("typescriptreact", "}])"),
        ("typescriptreact", "a.b."),
        ("typescriptreact", "a.b("),
        ("typescriptreact", "/"),
        ("rust", "r#\"'"),
        ("javascript", "'<a b='"),
        ("javascript", "`<a b=\"${`"),
    ] {
        let request: AnalyzeDocumentRequestIr = serde_json::from_value(serde_json::json!({
            "source": part.repeat(20_000),
            "languageId": language,
        }))
        .unwrap();
        let start = Instant::now();
        let _ = session.analyze_document(&request);
        assert!(
            start.elapsed().as_secs() < 5,
            "{language} {part:?} took {:?}",
            start.elapsed()
        );
    }
}

#[test]
fn colors_are_found_only_where_the_property_takes_one() {
    let session = LanguageSession::create(r#"{"version":6,"languageVersion":18}"#).unwrap();
    let colors = |class_name: &str| {
        session
            .color_tokens(&[LanguageColorCandidateInputIr {
                class_name: class_name.into(),
                start: 0,
            }])
            .unwrap()
            .tokens
            .into_iter()
            .map(|token| {
                class_name[token.range.start as usize..token.range.end as usize].to_owned()
            })
            .collect::<Vec<_>>()
    };
    for class_name in [
        "(background:url(red.png))",
        "(background-image:URL(#fff))",
        "(grid-area:tan)",
        "(animation-name:gold)!",
        "(opacity:red)",
        "(border-radius:tan)",
    ] {
        assert!(colors(class_name).is_empty(), "{class_name}");
    }
    for (class_name, expected) in [
        ("(color:red)!", vec!["red"]),
        ("(stop-color:red)", vec!["red"]),
        ("(--brand:red)", vec!["red"]),
        ("(future-paint:red)", vec!["red"]),
        ("(border:1px_solid_red):hover", vec!["solid", "red"]),
        (
            "(background-image:linear-gradient(red,#fff))",
            vec!["red", "#fff"],
        ),
        (
            "(color:color-mix(in_srgb,30%_red,blue))",
            vec!["color-mix(in_srgb,30%_red,blue)"],
        ),
    ] {
        assert_eq!(colors(class_name), expected, "{class_name}");
    }
}
