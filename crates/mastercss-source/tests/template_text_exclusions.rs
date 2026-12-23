use mastercss_source::{
    SourceExtractionInputIr, SourceExtractorKind, extract_class_candidates, extract_source_result,
};

fn has(candidates: &[String], class: &str) -> bool {
    candidates.iter().any(|candidate| candidate == class)
}

#[test]
fn an_unclosed_block_comment_opener_is_template_text() {
    let candidates = extract_class_candidates(
        r#"<input accept="image/*" class="hidden"><div class="flex"></div>"#,
    );
    assert!(
        has(&candidates, "hidden") && has(&candidates, "flex"),
        "{candidates:?}"
    );
    // A closed comment is still removed.
    let closed = extract_class_candidates("<div class=\"flex\">/* p:2px */</div>");
    assert!(has(&closed, "flex") && !has(&closed, "p:2px"), "{closed:?}");
}

#[test]
fn only_style_elements_are_removed() {
    for template in [
        r#"<StyleProvider><div class="flex"/></StyleProvider>"#,
        r#"<styled-box><div class="flex"></div></styled-box>"#,
    ] {
        let candidates = extract_class_candidates(template);
        assert!(has(&candidates, "flex"), "{template}: {candidates:?}");
    }
    let styled =
        extract_class_candidates("<style scoped>.p\\:2px{}</style><div class=\"flex\"></div>");
    assert!(
        has(&styled, "flex") && !styled.iter().any(|c| c.contains("2px")),
        "{styled:?}"
    );
}

#[test]
fn urls_and_dynamic_imports_keep_the_rest_of_their_line() {
    let url = extract_class_candidates(r#"<p>see https://x.dev</p><b class="bold">"#);
    assert!(has(&url, "bold"), "{url:?}");
    let import = extract_class_candidates(
        r#"<component :is="defineAsyncComponent(() => import('./A.vue'))" class="w:full">"#,
    );
    assert!(has(&import, "w:full"), "{import:?}");
    assert!(
        !import.iter().any(|candidate| candidate.contains("A.vue")),
        "{import:?}"
    );
    // A line comment still ends class text.
    let comment = extract_class_candidates("const a = 'flex' // 'p:2px'");
    assert!(
        has(&comment, "flex") && !has(&comment, "p:2px"),
        "{comment:?}"
    );
}

#[test]
fn attribute_selectors_keep_their_equals_and_no_break_spaces_stay_in_values() {
    let candidates =
        extract_class_candidates(r#"clsx('block[aria-expanded=true]', 'hidden[data-x^=a]')"#);
    assert!(
        has(&candidates, "block[aria-expanded=true]"),
        "{candidates:?}"
    );
    assert!(has(&candidates, "hidden[data-x^=a]"), "{candidates:?}");
    let nbsp = extract_class_candidates("clsx(\"(content:'a\u{a0}b')\")");
    assert!(has(&nbsp, "(content:'a\u{a0}b')"), "{nbsp:?}");
}

#[test]
fn vue_templates_extract_after_an_unclosed_block_comment_opener() {
    let result = extract_source_result(&SourceExtractionInputIr {
        source: "App.vue".into(),
        content: "<template><input accept=\"image/*\" class=\"hidden\"><div class=\"flex\"></div></template>".into(),
        kind: SourceExtractorKind::Auto,
        owner: None,
    });
    assert!(
        has(&result.candidates, "hidden") && has(&result.candidates, "flex"),
        "{:?}",
        result.candidates
    );
}

fn component(source: &str, content: &str) -> Vec<String> {
    let result = extract_source_result(&SourceExtractionInputIr {
        source: source.into(),
        content: content.into(),
        kind: SourceExtractorKind::Auto,
        owner: None,
    });
    assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
    result.candidates
}

#[test]
fn markup_text_is_not_stripped_as_code() {
    for (markup, expected) in [
        (r#"<p>a // b <a class="flex">a</a></p>"#, vec!["flex"]),
        (
            r#"<input accept="image/*" class="flex"><input accept="*/*" class="grid">"#,
            vec!["flex", "grid"],
        ),
        (
            "<p>\nimport <b class=\"flex\">x</b>\nexport it from <b class=\"grid\">y</b></p>",
            vec!["flex", "grid"],
        ),
        (
            "<p class=\"flex\n  (background:url(//cdn.x/a.png)) grid\"/>",
            vec!["flex", "(background:url(//cdn.x/a.png))", "grid"],
        ),
        (
            "<Async\n  :is=\"load(() => import('./A.vue'))\" class=\"flex\"\n/>",
            vec!["flex"],
        ),
        (
            r#"<p title="<style>" class="flex"/><i title="<!--" class="grid"/>"#,
            vec!["flex", "grid"],
        ),
    ] {
        for source in ["a.vue", "a.svelte", "a.php"] {
            let content = if source == "a.vue" {
                format!("<template>{markup}</template>")
            } else {
                markup.to_owned()
            };
            let candidates = component(source, &content);
            for class in &expected {
                assert!(
                    has(&candidates, class),
                    "{class} in {source} {markup}: {candidates:?}"
                );
            }
        }
    }
}

#[test]
fn code_comments_and_imports_are_still_stripped() {
    let candidates = extract_class_candidates(
        "import a from 'p:1px'\nexport * from 'p:2px'\nconst a = 'flex' // 'p:3px'\n/* 'p:4px'\n'p:5px' */ 'grid'\n<!-- 'p:6px' --> const b = require('p:7px')\n",
    );
    assert!(has(&candidates, "flex") && has(&candidates, "grid"));
    assert!(
        !candidates.iter().any(|candidate| candidate.contains("px")),
        "{candidates:?}"
    );
}

#[test]
fn comments_of_expressions_in_start_tags_are_stripped() {
    for source in ["a.svelte", "a.astro"] {
        let candidates = component(
            source,
            "<p on={() => {\n  // the card's block\n  /* hidden's */ x('flex')\n}} href=//a.test/b class=\"grid\">a</p>",
        );
        assert!(
            has(&candidates, "flex") && has(&candidates, "grid"),
            "{source}: {candidates:?}"
        );
        assert!(
            !has(&candidates, "block") && !has(&candidates, "card") && !has(&candidates, "hidden"),
            "{source}: {candidates:?}"
        );
    }
}

#[test]
fn unquoted_and_encoded_class_attributes_of_templates_are_classes() {
    for (source, content, expected) in [
        (
            "a.vue",
            "<template><p class=flex>a</p></template>",
            vec!["flex"],
        ),
        ("a.php", "<p class=block>a</p>", vec!["block"]),
        ("a.svelte", "<p class=block>a</p>", vec!["block"]),
        (
            "a.vue",
            "<template><p class=\"p-md flex@&gt;sm (content:&quot;a&quot;)\" /></template>",
            vec!["p-md", "flex@>sm", "(content:\"a\")"],
        ),
    ] {
        let candidates = component(source, content);
        for class in expected {
            assert!(has(&candidates, class), "{class}: {candidates:?}");
        }
        assert!(
            !candidates.iter().any(|candidate| candidate.contains('&')),
            "{candidates:?}"
        );
    }
    // Template code in an attribute is not a class list.
    let php = component("a.php", "<p class=<?= $a ?> id=\"{{ b }}&amp;\">a</p>");
    assert!(
        !php.iter()
            .any(|candidate| candidate.contains(['<', '?', '$', '{'])),
        "{php:?}"
    );
}

#[test]
fn self_closing_astro_scripts_and_styles_hide_nothing() {
    for content in [
        "<script src=\"a.js\" />\n{on && <Comp cls=\"flex\" />}\n<script>const a = 'grid'</script>",
        "<style is:global set:html={a > b ? c : d} />\n<Comp cls=\"flex\" /><i class=\"grid\"/>\n<style>.x{}</style>",
        "<script define:vars={{ a: b > c }} />\n<Comp cls=\"flex\" /><p class=\"grid\"/>\n<script>a</script>",
    ] {
        let candidates = component("a.astro", content);
        assert!(
            has(&candidates, "flex") && has(&candidates, "grid"),
            "{content}: {candidates:?}"
        );
    }
    let hidden = component(
        "a.astro",
        "<style define:vars={{ a: b > c }}>.x{color:red}</style><script>const x = y.z</script><p class=\"flex\"/>",
    );
    assert_eq!(hidden, ["flex"]);
}
