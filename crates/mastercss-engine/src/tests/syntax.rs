#[test]
fn renders_selector_condition_layer_and_important_state() {
    for (class_name, expected) in [
        (
            "block:hover",
            "@layer utilities{.block\\:hover:hover{display:block}}",
        ),
        (
            "block:first-child",
            "@layer utilities{.block\\:first-child:first-child{display:block}}",
        ),
        (
            "block_button",
            "@layer utilities{.block_button button{display:block}}",
        ),
        (
            "block_button@layer(base)",
            "@layer base{.block_button\\@layer\\(base\\) button{display:block}}",
        ),
        (
            "block_button@media(screen)",
            "@layer utilities{@media screen{.block_button\\@media\\(screen\\) button{display:block}}}",
        ),
        (
            "block_button@apply(--scope)",
            "@layer utilities{.scope .block_button\\@apply\\(--scope\\) button{display:block}}",
        ),
        (
            "block_:is(h4,.app-nav)@layer(defaults)",
            "@layer defaults{.block_\\:is\\(h4\\,\\.app-nav\\)\\@layer\\(defaults\\) :is(h4,.app-nav){display:block}}",
        ),
        (
            "block@sm",
            "@layer utilities{@media (width>=52.125rem){.block\\@sm{display:block}}}",
        ),
        (
            "block@media(print)",
            "@layer utilities{@media print{.block\\@media\\(print\\){display:block}}}",
        ),
        (
            "block@supports(display:grid)",
            "@layer utilities{@supports (display:grid){.block\\@supports\\(display\\:grid\\){display:block}}}",
        ),
        (
            "block@container(height>160px)",
            "@layer utilities{@container (height>160px){.block\\@container\\(height\\>160px\\){display:block}}}",
        ),
        (
            "(width:10px):hover@sm",
            "@layer utilities{@media (width>=52.125rem){.\\(width\\:10px\\)\\:hover\\@sm:hover{width:10px}}}",
        ),
        (
            "(width:10px)[open]",
            "@layer utilities{.\\(width\\:10px\\)\\[open\\][open]{width:10px}}",
        ),
        (
            "block@layer(base)",
            "@layer base{.block\\@layer\\(base\\){display:block}}",
        ),
        (
            "block!",
            "@layer utilities{.block\\!{display:block!important}}",
        ),
        (
            "(width:0.25rem)",
            "@layer utilities{.\\(width\\:0\\.25rem\\){width:0.25rem}}",
        ),
        (
            "(margin:-0.25rem)",
            "@layer utilities{.\\(margin\\:-0\\.25rem\\){margin:-0.25rem}}",
        ),
        (
            "block:before",
            "@layer utilities{.block\\:before:before{display:block}}",
        ),
        (
            "block::before",
            "@layer utilities{.block\\:\\:before::before{display:block}}",
        ),
        (
            "block:after",
            "@layer utilities{.block\\:after:after{display:block}}",
        ),
        (
            "block:first-letter",
            "@layer utilities{.block\\:first-letter:first-letter{display:block}}",
        ),
        (
            "block:first-line",
            "@layer utilities{.block\\:first-line:first-line{display:block}}",
        ),
    ] {
        let mut engine = EngineSession::create(MANIFEST).unwrap();
        engine.ensure_class_rules([class_name]).unwrap();
        assert_eq!(engine.css_text(), expected, "{class_name}");
    }
}

#[test]
fn preserves_selector_templates_across_selectorless_variants() {
    assert_eq!(
        compose_selector_templates(Some("& button"), None).as_deref(),
        Some("& button")
    );
    assert_eq!(
        compose_selector_templates(Some("& button"), Some("&")).as_deref(),
        Some("& button")
    );
    assert_eq!(
        compose_selector_templates(Some("& button"), Some(".scope &")).as_deref(),
        Some(".scope & button")
    );
    assert_eq!(compose_selector_templates(None, None), None);
}

#[test]
fn resolves_single_colon_pseudo_elements_without_rewriting_explicit_double_colons() {
    let engine = EngineSession::create(MANIFEST).unwrap();
    assert_eq!(
        engine
            .resolve_style_selector(".card:before,.card:first-line,.card::after")
            .unwrap(),
        ".card:before,.card:first-line,.card::after"
    );
}

#[test]
fn animation_declarations_do_not_register_native_keyframes() {
    let manifest = include_str!("../../../../packages/preset/src/default-manifest.json");
    let mut engine = EngineSession::create(manifest).unwrap();
    engine
        .ensure_class_rules(["(float:left)", "(animation:external|1s)"])
        .unwrap();
    assert!(!engine.css_text().contains("@keyframes"));
    engine.ensure_class_rules(["(animation:float|1s)"]).unwrap();
    assert!(engine.css_text().contains("@keyframes float"));
    assert!(engine.css_text().contains("animation:float 1s"));
    assert!(
        serde_json::to_value(engine.snapshot().unwrap()).unwrap()["resources"]
            .get("animations")
            .is_none()
    );
}

#[test]
fn a_class_that_assigns_an_animation_token_uses_the_keyframes_it_names() {
    let manifest = include_str!("../../../../packages/preset/src/default-manifest.json");
    for class_name in [
        "(--animate-fade:pulse_1s)",
        "(--animate-fade:pulse_1s)!",
        "(--animate-fade:pulse_1s):hover@sm",
        "(--animate-fade:var(--animate-pulse))",
    ] {
        let mut engine = EngineSession::create(manifest).unwrap();
        engine
            .ensure_class_rules(["animate-fade", class_name])
            .unwrap();
        let css = engine.css_text();
        assert!(css.contains("@keyframes fade"), "{class_name}");
        assert!(css.contains("@keyframes pulse"), "{class_name}");
        assert!(!css.contains("@keyframes float"), "{class_name}");
        engine.delete_class_rules([class_name]).unwrap();
        assert!(
            !engine.css_text().contains("@keyframes pulse"),
            "{class_name}"
        );
    }
    let keyframes = |engine: &EngineSession| engine.css_text().matches("@keyframes").count();
    // A math function is a time or a count, never a name.
    let mut engine = EngineSession::create(manifest).unwrap();
    engine
        .ensure_class_rules(["(animation:fade_hypot(3s,4s)_pow(2,2))"])
        .unwrap();
    assert_eq!(keyframes(&engine), 1);
    // An unknown value may name any definition; other tokens name none.
    let mut engine = EngineSession::create(manifest).unwrap();
    let definitions = engine.keyframe_definitions().unwrap().len();
    engine
        .ensure_class_rules(["(--animate-fade:var(--external))"])
        .unwrap();
    assert_eq!(keyframes(&engine), definitions);
    let mut engine = EngineSession::create(manifest).unwrap();
    engine
        .ensure_class_rules(["(--color-red:rgb(1,2,3))", "(--name:pulse)"])
        .unwrap();
    assert_eq!(keyframes(&engine), 0);
    // A property a stylesheet assigns names its keyframes, but an unknown value is no animation.
    engine
        .ensure_stylesheet_resources(".card{--motion:fade 1s;--tint:red}")
        .unwrap();
    engine
        .ensure_class_rules(["(--motion:pulse_1s)", "(--tint:rgb(1,2,3))"])
        .unwrap();
    assert!(engine.css_text().contains("@keyframes pulse"));
    assert_eq!(keyframes(&engine), 1);
}

#[test]
fn native_keyframe_values_retain_theme_dependencies_as_stylesheet_usage() {
    let manifest = r##"{"version":6,"languageVersion":18,"variables":{"color":[{"key":"primary","values":[{"path":[":root,:host"],"value":"#ff0"}]}]},"theme":[{"type":"rule","prelude":":root,:host","children":[{"type":"declaration","name":"color-primary","value":"#ff0"}]}]}"##;
    let mut engine = EngineSession::create(manifest).unwrap();
    engine
        .ensure_stylesheet_resources("@keyframes fade{to{background:var(--color-primary)}}")
        .unwrap();
    assert!(engine.css_text().contains("--color-primary:#ff0"));
    assert!(!engine.css_text().contains("@keyframes"));
    assert_eq!(
        engine
            .emitted_globals_snapshot()
            .unwrap()
            .variable_count("color-primary"),
        1
    );
}

#[test]
fn parses_each_compound_condition_as_a_condition() {
    for (class_name, expected) in [
        (
            "block@apply(--dark)@sm",
            "@layer utilities{@media (prefers-color-scheme:dark){@media (width>=52.125rem){.block\\@apply\\(--dark\\)\\@sm:where(:root,:root *){display:block}}}}",
        ),
        (
            "block@sm@apply(--dark)",
            "@layer utilities{@media (width>=52.125rem){@media (prefers-color-scheme:dark){.block\\@sm\\@apply\\(--dark\\):where(:root,:root *){display:block}}}}",
        ),
    ] {
        let mut engine = EngineSession::create(MANIFEST).unwrap();
        engine.ensure_class_rules([class_name]).unwrap();
        assert_eq!(engine.css_text(), expected, "{class_name}");
    }

    // The outer `@sm` orders both; the mixin's inner dark condition stays in the output.
    let engine = EngineSession::create(MANIFEST).unwrap();
    let original = engine.inspect("block@apply(--dark)@sm").unwrap();
    let canonical = engine.inspect("block@sm@apply(--dark)").unwrap();
    assert_eq!(original.rules[0].priority, canonical.rules[0].priority);
    assert_eq!(original.rules[0].sort_tier, 3);
    assert_eq!(original.rules[0].priority.features.len(), 1);
    assert!(
        original.rules[0]
            .priority
            .conditions
            .iter()
            .all(|condition| !condition.contains("prefers-color-scheme"))
    );
    // A recipe's inner selector never lifts an unconditional class into a later tier.
    let plain = engine.inspect("block@apply(--dark)").unwrap();
    assert_eq!(plain.rules[0].sort_tier, 0);
    assert_eq!(plain.rules[0].priority.category, 0);
}

#[test]
fn renders_the_compiled_condition_grammar() {
    for (class_name, expected_condition) in [
        (
            "(display:block)@media(pointer:coarse)",
            "@media (pointer:coarse)",
        ),
        (
            "(display:block)@media(height<52.125rem)",
            "@media (height<52.125rem)",
        ),
        (
            "(display:block)@media(52.125rem<=height<80rem)",
            "@media (52.125rem<=height<80rem)",
        ),
        ("(display:block)@starting-style", "@starting-style"),
    ] {
        let mut engine = EngineSession::create(include_str!(
            "../../../../packages/preset/src/default-manifest.json"
        ))
        .unwrap();
        engine.ensure_class_rules([class_name]).unwrap();
        assert_eq!(
            engine.css_text(),
            format!(
                "@layer utilities{{{expected_condition}{{.{}{{display:block}}}}}}",
                css_escape(class_name)
            ),
            "{class_name}"
        );
    }
}

#[test]
fn separates_child_selectors_from_dynamic_values() {
    let mut engine = EngineSession::create(r#"{"version":6,"languageVersion":18}"#).unwrap();
    engine.ensure_class_rules(["(margin-top:0)>div"]).unwrap();
    assert_eq!(
        engine.css_text(),
        "@layer utilities{.\\(margin-top\\:0\\)\\>div>div{margin-top:0}}"
    );

    let mut engine = EngineSession::create(MANIFEST).unwrap();
    let class_name = "(background:transparent)_:is(.monaco-editor,.monaco-editor-background,.monaco-editor_.margin)";
    engine.ensure_class_rules([class_name]).unwrap();
    assert_eq!(
        engine.css_text(),
        "@layer utilities{.\\(background\\:transparent\\)_\\:is\\(\\.monaco-editor\\,\\.monaco-editor-background\\,\\.monaco-editor_\\.margin\\) :is(.monaco-editor,.monaco-editor-background,.monaco-editor .margin){background:transparent}}"
    );
}

#[test]
fn static_names_own_their_colon_suffixes() {
    let manifest = r#"{"version":6,"languageVersion":18,"mixins":[{"name":"--text-wrap","body":[{"type":"declaration","property":"text-wrap","value":[{"type":"text","value":"wrap"}]}]},{"name":"--text-pretty","body":[{"type":"declaration","property":"text-wrap","value":[{"type":"text","value":"pretty"}]}]}],"utilities":[{"kind":"static","name":"text-wrap","body":[{"type":"declaration","property":"text-wrap","value":[{"type":"text","value":"wrap"}]}]},{"kind":"static","name":"text-pretty","body":[{"type":"declaration","property":"text-wrap","value":[{"type":"text","value":"pretty"}]}]}]}"#;
    let mut engine = EngineSession::create(manifest).unwrap();
    // A registered static name and a same-named property never compete: the
    // colon after a name begins a selector, and parentheses mark a declaration.
    engine
        .ensure_class_rules(["text-wrap:hover", "(text-wrap:pretty)"])
        .unwrap();
    assert_eq!(
        engine.css_text(),
        "@layer utilities{.\\(text-wrap\\:pretty\\){text-wrap:pretty}.text-wrap\\:hover:hover{text-wrap:wrap}}"
    );
}

#[test]
fn preserves_math_function_names_that_overlap_inline_variables() {
    let mut engine = EngineSession::create(MANIFEST).unwrap();
    engine
        .ensure_class_rules(["(width:min(1px,max(2px,3px)))"])
        .unwrap();
    assert_eq!(
        engine.css_text(),
        "@layer utilities{.\\(width\\:min\\(1px\\,max\\(2px\\,3px\\)\\)\\){width:min(1px, max(2px, 3px))}}"
    );
}

#[test]
fn prefers_exact_utilities_over_patterns() {
    let manifest = r#"{"version":6,"languageVersion":18,"mixins":[{"name":"--text-left","body":[{"type":"declaration","property":"text-align","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--value"}]}]}]},{"name":"--text-center","body":[{"type":"declaration","property":"text-align","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--value"}]}]}]},{"name":"--text-center","body":[{"type":"declaration","property":"text-align","value":[{"type":"text","value":"start"}]}]}],"utilities":[{"kind":"static","name":"text-left","body":[{"type":"declaration","property":"text-align","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--value"}]}]}]},{"kind":"static","name":"text-center","body":[{"type":"declaration","property":"text-align","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--value"}]}]}]},{"kind":"static","name":"text-center","body":[{"type":"declaration","property":"text-align","value":[{"type":"text","value":"start"}]}]}]}"#;
    let engine = EngineSession::create(manifest).unwrap();
    assert_eq!(
        engine.inspect("text-center").unwrap().rules[0].text,
        ".text-center{text-align:start}"
    );

}

#[test]
fn mixin_variants_keep_the_requested_layer() {
    let manifest = r#"{"version":6,"languageVersion":18,"mixins":[{"name":"--demo","body":[{"type":"declaration","property":"display","value":[{"type":"text","value":"flex"}]}]}],"customMedia":{},"utilities":[{"kind":"static","name":"demo","body":[{"type":"declaration","property":"display","value":[{"type":"text","value":"flex"}]}]}]}"#;
    let mut engine = EngineSession::create(manifest).unwrap();
    engine
        .ensure_class_rules(["demo@layer(defaults)", "demo@layer(components)"])
        .unwrap();
    assert_eq!(
        engine.css_text(),
        "@layer defaults{.demo\\@layer\\(defaults\\){display:flex}}@layer components{.demo\\@layer\\(components\\){display:flex}}"
    );
}

#[test]
fn lets_native_key_aliases_handle_variables_outside_managed_namespaces() {
    let manifest = r#"{"version":6,"languageVersion":18,"variables":{"":[{"name":"stripe","key":"stripe","type":"string","values":[{"path":[":root,:host"],"value":"0 / 7.5px 7.5px linear-gradient(red,blue) transparent"}]}]},"theme":[{"type":"rule","prelude":":root,:host","children":[{"type":"declaration","name":"stripe","value":"0 / 7.5px 7.5px linear-gradient(red,blue) transparent"}]}]}"#;
    let mut engine = EngineSession::create(manifest).unwrap();
    assert_eq!(
        engine
            .native_declaration_candidates(["(background:var(--stripe))"])
            .unwrap(),
        vec![NativeDeclarationCandidateIr {
            class_name: "(background:var(--stripe))".into(),
            property: "background".into(),
            value: "var(--stripe)".into(),
        }]
    );
    engine
        .ensure_class_rules(["(background:var(--stripe))"])
        .unwrap();
    assert_eq!(
        engine.css_text(),
        "@layer theme.tokens{:root,:host{--stripe:0 / 7.5px 7.5px linear-gradient(red,blue) transparent}}@layer utilities{.\\(background\\:var\\(--stripe\\)\\){background:var(--stripe)}}"
    );
}

#[test]
fn repeated_native_declarations_share_one_rule() {
    let manifest = r#"{"version":6,"languageVersion":18,"variables":{"":[{"name":"stripe","key":"stripe","type":"string","values":[{"path":[":root,:host"],"value":"linear-gradient(red,blue)"}]}]},"theme":[{"type":"rule","prelude":":root,:host","children":[{"type":"declaration","name":"stripe","value":"linear-gradient(red,blue)"}]}]}"#;
    let mut engine = EngineSession::create(manifest).unwrap();
    engine
        .ensure_class_rules(["(background:var(--stripe))"])
        .unwrap();
    engine
        .ensure_class_rules(["(background:var(--stripe))"])
        .unwrap();

    assert!(
        engine
            .inspect("(background:var(--stripe))")
            .unwrap()
            .match_status
            == mastercss_schema::MatchStatus::Matched
    );
    assert_eq!(
        engine.css_text(),
        "@layer theme.tokens{:root,:host{--stripe:linear-gradient(red,blue)}}@layer utilities{.\\(background\\:var\\(--stripe\\)\\){background:var(--stripe)}}"
    );
}

#[test]
fn mixin_numbers_are_checked_on_their_digits() {
    let definitions: Vec<mastercss_schema::MixinDefinition> = serde_json::from_value(serde_json::json!([
        {"name": "--clamp", "parameters": [{"name": "--n"}], "body": [{"type": "declaration", "property": "-webkit-line-clamp", "value": [{"type": "function", "name": "var", "value": [{"type": "text", "value": "--n"}]}]}]},
        {"name": "--scale", "parameters": [{"name": "--n", "syntax": "number"}], "body": [{"type": "declaration", "property": "scale", "value": [{"type": "function", "name": "var", "value": [{"type": "text", "value": "--n"}]}]}]}
    ]))
    .unwrap();
    // Positive integers are exact: a fraction beyond f64 precision is still one.
    for (argument, accepted) in [
        ("3", true),
        ("3.0", true),
        ("1.5e1", true),
        ("1.00000000000000000001", false),
        ("0", false),
        ("-2", false),
        ("1e400", false),
    ] {
        assert_eq!(
            crate::expand_mixin(&definitions, "--clamp", &[argument.into()]).is_ok(),
            accepted,
            "{argument}"
        );
    }
    for (argument, accepted) in [
        ("1.5", true),
        ("1.7976931348623157e308", true),
        ("1.8e308", false),
    ] {
        assert_eq!(
            crate::expand_mixin(&definitions, "--scale", &[argument.into()]).is_ok(),
            accepted,
            "{argument}"
        );
    }
}

#[test]
fn rejects_selector_suffixes_that_are_not_selectors() {
    let manifest = r#"{"version":6,"languageVersion":18,"utilities":[{"kind":"static","name":"block","body":[{"type":"declaration","property":"display","value":[{"type":"text","value":"block"}]}]},{"kind":"static","name":"hidden","body":[{"type":"declaration","property":"display","value":[{"type":"text","value":"none"}]}]}]}"#;
    // Code such as `hidden.length,`, `a.block+b` or `x.block*2` reads as a class to a
    // text scanner. A trailing combinator, a universal selector inside a compound
    // or an empty selector-list item is never a selector, so nothing is generated.
    for class_name in [
        "block+",
        "block>",
        "block~",
        "block*",
        "hidden.length,",
        "hidden,.a",
        "block:hover,",
        "(display:block)+",
        "block:hover%",
        "block:hover'a'",
        // A word after `!` or a tag name in a later branch would join the class name.
        "block!important",
        "block!foo:hover",
        "(display:block)!important",
        "block:hover,a",
        "block>a,b",
        "(display:block):hover,b",
        "block:hover,|a",
        // A condition is missing after the last `@`.
        "block@",
        "block:hover@",
        "(display:block)@",
    ] {
        let mut engine = EngineSession::create(manifest).unwrap();
        engine.ensure_class_rules([class_name]).unwrap();
        assert_eq!(engine.css_text(), "", "{class_name}");
        let diagnostics = engine.inspect(class_name).unwrap().diagnostics;
        // `,` starts no suffix, so `hidden,.a` names no utility at all.
        let expected = usize::from(class_name != "hidden,.a");
        assert_eq!(diagnostics.len(), expected, "{class_name}");
    }
    let mut engine = EngineSession::create(manifest).unwrap();
    engine
        .ensure_class_rules(["block!:hover,>a", "block:is(a,b)!"])
        .unwrap();
    assert_eq!(
        engine.css_text(),
        "@layer utilities{.block\\:is\\(a\\,b\\)\\!:is(a,b){display:block!important}.block\\!\\:hover\\,\\>a:hover,.block\\!\\:hover\\,\\>a>a{display:block!important}}"
    );
    let mut engine = EngineSession::create(manifest).unwrap();
    engine
        .ensure_class_rules(["block+div", "block>*", "hidden.a,.b", "block_*"])
        .unwrap();
    assert_eq!(
        engine.css_text(),
        "@layer utilities{.block\\+div+div{display:block}.block\\>\\*>*{display:block}.block_\\* *{display:block}.hidden\\.a\\,\\.b.a,.hidden\\.a\\,\\.b.b{display:none}}"
    );
}

#[test]
fn heading_pseudo_classes_keep_escapes_function_commas_and_one_branch() {
    // `:heading()` (Selectors 5) stays a pseudo-class: it is not expanded into a
    // tag list, its argument commas are not selector-list commas, and each class
    // renders one rule. Specificity comes from the selector text the browser reads.
    let manifest = r#"{"version":6,"languageVersion":18,"utilities":[{"kind":"static","name":"underline","body":[{"type":"declaration","property":"text-decoration-line","value":[{"type":"text","value":"underline"}]}]}]}"#;
    for (class_name, selector) in [
        ("underline:heading", r".underline\:heading:heading"),
        (
            "underline:heading(1,2,3)",
            r".underline\:heading\(1\,2\,3\):heading(1,2,3)",
        ),
        (
            "underline:where(:heading(1,2))",
            r".underline\:where\(\:heading\(1\,2\)\):where(:heading(1,2))",
        ),
        (
            "underline:not(:heading(1,2))",
            r".underline\:not\(\:heading\(1\,2\)\):not(:heading(1,2))",
        ),
    ] {
        let mut engine = EngineSession::create(manifest).unwrap();
        engine.ensure_class_rules([class_name]).unwrap();
        assert_eq!(
            engine.css_text(),
            format!("@layer utilities{{{selector}{{text-decoration-line:underline}}}}"),
            "{class_name}"
        );
    }
}

#[test]
fn system_colors_stay_keywords_in_arbitrary_properties() {
    // A system color is a keyword the browser resolves, never a fixed RGB
    // value. The runtime e2e checks the same classes against the preset tokens.
    let mut engine = EngineSession::create(r#"{"version":6,"languageVersion":18}"#).unwrap();
    engine
        .ensure_class_rules(["(background-color:AccentColor)", "(color:AccentColorText)"])
        .unwrap();
    assert_eq!(
        engine.css_text(),
        r"@layer utilities{.\(background-color\:AccentColor\){background-color:AccentColor}.\(color\:AccentColorText\){color:AccentColorText}}"
    );
}
