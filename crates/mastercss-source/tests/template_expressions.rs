use mastercss_source::{
    SourceExtractionInputIr, SourceExtractorKind, extract_class_candidates, extract_source_result,
};

fn extract(source: &str, content: &str) -> mastercss_source::SourceExtractionIr {
    extract_source_result(&SourceExtractionInputIr {
        source: source.into(),
        content: content.into(),
        kind: SourceExtractorKind::Auto,
        owner: None,
    })
}

#[test]
fn template_placeholders_are_not_class_candidates() {
    let candidates = extract_class_candidates("<div class={`grid ${size} ${a}｜${b}`}></div>");
    assert!(candidates.contains(&"grid".to_owned()), "{candidates:?}");
    assert!(
        candidates.iter().all(|candidate| !candidate.contains("${")),
        "{candidates:?}"
    );
    // Nested braces inside a placeholder belong to it.
    let nested = extract_class_candidates("`flex ${ok ? { a: 1 }.a : 'p:2px'} block`");
    assert!(nested.contains(&"flex".to_owned()) && nested.contains(&"block".to_owned()));
    assert!(
        nested.iter().all(|candidate| !candidate.contains("${")),
        "{nested:?}"
    );
}

#[test]
fn astro_class_expressions_are_javascript_not_class_lists() {
    let result = extract(
        "page.astro",
        "---\nconst size = 'p:2px'\n---\n<Base {...props} title={`${a}｜${b} > c`}><div class={`block ${size}`} class:list={['flex', { 'm:1px': on }]}>x</div></Base>\n",
    );
    assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
    for expected in ["p:2px", "block", "flex", "m:1px"] {
        assert!(
            result.candidates.contains(&expected.to_owned()),
            "{expected} missing from {:?}",
            result.candidates
        );
    }
    for candidate in &result.candidates {
        assert!(
            !candidate.contains("${") && !candidate.contains('{') && !candidate.contains('`'),
            "{candidate} in {:?}",
            result.candidates
        );
    }
    // The class expression is read as JavaScript, not as an HTML class list.
    assert!(
        result
            .occurrences
            .iter()
            .any(|occurrence| occurrence.candidate == "block" && occurrence.extractor == "oxc")
    );
    assert!(
        !result
            .occurrences
            .iter()
            .any(|occurrence| occurrence.content_kind == "class-attribute")
    );
}

fn candidates(source: &str, content: &str) -> Vec<String> {
    let result = extract(source, content);
    assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
    result.candidates
}

fn assert_has(candidates: &[String], expected: &[&str]) {
    for name in expected {
        assert!(
            candidates.iter().any(|candidate| candidate == name),
            "{name} missing from {candidates:?}"
        );
    }
}

#[test]
fn strings_inside_placeholders_stay_candidates() {
    let found =
        extract_class_candidates("<Island className={`p:1px ${a ? \"p:2px\" : \"p:3px\"}`} />");
    assert_has(&found, &["p:1px", "p:2px", "p:3px"]);
}

#[test]
fn astro_class_list_objects_are_expressions() {
    let found = candidates(
        "page.astro",
        "<div class:list={{ \"p:1px\": a, open: b }} class=\"p:2px\"></div>\n",
    );
    assert_has(&found, &["p:1px", "p:2px"]);
}

#[test]
fn data_scripts_are_not_parsed_as_code() {
    for source in ["page.html", "page.astro"] {
        let found = candidates(
            source,
            "<div class=\"p:1px\"></div><script type=\"application/ld+json\">{\"@context\": \"https://schema.org\"}</script><script type=\"importmap\">{\"imports\": {}}</script>\n",
        );
        assert_has(&found, &["p:1px"]);
    }
}

#[test]
fn astro_scripts_are_typescript() {
    let found = candidates(
        "page.astro",
        "<div class=\"p:1px\"></div><script>const input = <HTMLInputElement>document.querySelector('#q'); input.className = 'p:2px'</script>\n",
    );
    assert_has(&found, &["p:1px", "p:2px"]);
}

#[test]
fn javascript_files_may_hold_jsx() {
    let found = candidates("page.js", "export const a = <div className=\"p:1px\" />\n");
    assert_has(&found, &["p:1px"]);
}

#[test]
fn astro_frontmatter_fences_follow_the_astro_compiler() {
    for content in [
        "---\nconst a = 'p:1px'\n---",
        "--- \nconst a = 'p:1px'\n--- \n<div class=\"p:2px\"/>",
        "\u{feff}---\nconst a = 'p:1px'\n---\r\n<div class=\"p:2px\"/>",
        "---\nconst a = 'p:1px'\n---<div class=\"p:2px\"/>",
        "---\nconst md = `\n---\ntitle: x\n---\n`\nconst a = 'p:1px'\n---\n<div class=\"p:2px\"/>",
    ] {
        let found = candidates("page.astro", content);
        assert_has(&found, &["p:1px"]);
        assert!(
            !found.iter().any(|candidate| candidate == "const"),
            "{content:?}: {found:?}"
        );
    }
    assert!(candidates("empty.astro", "---\n---").is_empty());
}

#[test]
fn svelte_class_directives_toggle_their_class() {
    let found = candidates(
        "toggle.svelte",
        "<div class:hidden={!open} class:p:1px={a} class:block></div>\n",
    );
    assert_has(&found, &["hidden", "p:1px", "block"]);
}

#[test]
fn quoted_astro_class_attributes_stay_class_lists() {
    let result = extract(
        "page.astro",
        "<div class=\"block p:2px\" data-x={1}></div>\n",
    );
    let html = result
        .occurrences
        .iter()
        .filter(|occurrence| occurrence.content_kind == "class-attribute")
        .map(|occurrence| occurrence.candidate.as_str())
        .collect::<Vec<_>>();
    assert_eq!(html, ["block", "p:2px"]);
}

#[test]
fn astro_self_closing_elements_hold_nothing() {
    // A self-closing script in an Astro template is closed: what follows is markup. HTML
    // would read the same tag as the start of a script that runs to the end of the file.
    let content = "---\nconst code = 'window.a = 1'\n---\n<head><script is:inline set:html={code} /><title>A / B</title><style is:global set:html={css} /></head>\n<body class=\"grid gap:8\"><div class=\"flex\">x</div><textarea class=\"p:2\" /><span class=\"m:1\">y</span></body>\n";
    let result = extract("page.astro", content);
    assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
    for expected in ["grid", "gap:8", "flex", "p:2", "m:1"] {
        assert!(
            result.candidates.contains(&expected.to_owned()),
            "{expected} in {:?}",
            result.candidates
        );
    }
    // The same tag in an HTML file still opens a script.
    let html = extract(
        "page.html",
        "<script />// <i class=\"flex\"></i>\n</script><p class=\"block\">y</p>",
    );
    assert!(
        html.candidates.contains(&"block".to_owned()),
        "{:?}",
        html.candidates
    );
    assert!(
        !html.candidates.contains(&"flex".to_owned()),
        "{:?}",
        html.candidates
    );
}

#[test]
fn bound_class_attributes_of_html_templates_are_class_sources() {
    for (content, expected) in [
        (
            "<p [class]=\"on ? 'flex grid' : 'block'\" [ngClass]=\"{'hidden': off, pill: on}\" [class.p-md]=\"on\" [class.w-1/2]=\"on\">",
            vec!["flex", "grid", "block", "hidden", "pill", "p-md", "w-1/2"],
        ),
        (
            "<p :class=\"{flex: on, 'p-md': !on}\" x-bind:class=\"open && 'grid'\" v-bind:class=\"['block', {hidden}]\">",
            vec!["flex", "p-md", "grid", "block", "hidden"],
        ),
        (
            "<p :class=\"{&quot;p-md&quot;: a &amp;&amp; b}\" class=\"flex\">",
            vec!["p-md", "flex"],
        ),
        // Not JavaScript: its strings are still read.
        ("<p :class=\"on then 'p-md'\">", vec!["p-md"]),
    ] {
        assert_has(&candidates("a.component.html", content), &expected);
    }
    // A binding is an expression, whose identifiers are not classes.
    let found = candidates("a.html", "<p :class=\"block ? 'flex' : grid.hidden\">");
    assert_eq!(found, ["flex"]);
    let content = "<p>中文</p><p :class=\"{flex: on}\" [class.p-md]=\"on\">";
    for occurrence in extract("a.html", content).occurrences {
        let start = content.find(&occurrence.candidate).unwrap();
        assert_eq!(
            occurrence.range.start as usize,
            content[..start].encode_utf16().count()
        );
        assert_eq!(occurrence.range_kind, "token");
    }
}

#[test]
fn inline_angular_templates_match_their_html_files() {
    let found = candidates(
        "a.component.ts",
        "@Component({ template: `<p [class.p-md]=\"on\" [ngClass]=\"{flex:on,hidden:!on}\" class=grid>a</p>` }) class A {}",
    );
    assert_has(&found, &["p-md", "flex", "hidden", "grid"]);
}

#[test]
fn object_keys_of_class_bindings_do_not_depend_on_spacing() {
    for binding in [
        "{flex: on, hidden: !on}",
        "{flex:on,hidden:!on}",
        "{ flex:on, hidden:!on }",
        "[{flex: on}, {hidden: !on}]",
        "{flex,hidden}",
    ] {
        for (source, content) in [
            (
                "a.vue",
                format!("<template><p :class=\"{binding}\" /></template>"),
            ),
            ("a.php", format!("<p x-bind:class=\"{binding}\"></p>")),
            ("a.svelte", format!("<p class={{{binding}}}></p>")),
            ("a.astro", format!("<p class:list={{{binding}}}></p>")),
        ] {
            assert_has(&candidates(source, &content), &["flex", "hidden"]);
        }
    }
    // Braces of a declaration or of a rule are not an object.
    let css = extract_class_candidates("<p class=\"(--x:{a:b}) {color:red}\"></p>");
    assert_eq!(css, ["(--x:{a:b})"]);
}

#[test]
fn regular_expressions_do_not_hide_the_astro_fence() {
    for script in [
        "const a = x.replace(/\"/g, '')",
        "const a = x.replace(/`/g, '')",
        "const a = /[\"'/]/g.test(x)",
        "const a = x.split(/\\/*x/)",
        "const a = (x) => /'/.test(x) || x / 2 > 1",
        "const a = b / 2 // it's",
        "const a = (b + 1) / 2, c = '/'",
    ] {
        let found = candidates(
            "a.astro",
            &format!("---\n{script}\n---\n<p class=\"grid\"/>\n<p>it's</p>\n---\n"),
        );
        assert_eq!(found[0], "grid", "{script}: {found:?}");
    }
}

#[test]
fn noscript_markup_is_markup() {
    let found = candidates(
        "a.html",
        "<noscript><style>.a{}</style><div class=\"block\">x</div></noscript><p class=\"flex\">",
    );
    assert_eq!(found, ["block", "flex"]);
}
