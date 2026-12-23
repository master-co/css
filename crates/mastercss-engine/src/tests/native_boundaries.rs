#[test]
fn simple_query_diagnostics_and_selectors_are_shared_by_generation() {
    let engine = EngineSession::create(MANIFEST).unwrap();
    for class in [
        "block@media(screen|and|(width>=50rem))",
        "block@supports(selector([lang|=en]))",
        // Native container lists compile in CSS; a class suffix stays one query.
        "block@container(card_width>30em,style(--large:true))",
    ] {
        let inspection = engine.inspect(class).unwrap();
        assert!(inspection.rules.is_empty());
        assert_eq!(inspection.diagnostics[0].code, super::ErrorCode::MasterQueryRequiresCss);
        assert!(inspection.diagnostics[0].notes[0].contains("@mixin"));
        assert!(engine.generate_composition_rules(class).is_empty());
    }
    for class in ["(padding:1px).<br", "(padding:1px).foo()"] {
        let inspection = engine.inspect(class).unwrap();
        assert!(inspection.rules.is_empty(), "{class}");
        assert_eq!(inspection.diagnostics[0].code, super::ErrorCode::ClassSyntaxError);
    }
    assert!(!engine.inspect("(padding:1px):future-pseudo(foo)").unwrap().rules.is_empty());
}

#[test]
fn equivalent_conditions_sort_tokens_before_direct_values() {
    let classes = ["p-md@media(width>=50rem)", "(padding:8px)@media(min-width:50rem)"];
    for ordered in [classes.to_vec(), classes.into_iter().rev().collect()] {
        let mut engine = EngineSession::create(MANIFEST).unwrap();
        engine.ensure_class_rules(&ordered).unwrap();
        let rules = engine.snapshot().unwrap().rules;
        assert_eq!(rules.len(), 2);
        assert_eq!(rules[0].class_name, classes[0]);
        assert_eq!(rules[1].class_name, classes[1]);
        assert_eq!(rules[0].priority.features, rules[1].priority.features);
        assert_eq!(rules[0].priority.conditions, rules[1].priority.conditions);
    }
}

#[test]
fn priority_intersects_media_but_preserves_container_domains_and_exclusive_bounds() {
    let engine = EngineSession::create(MANIFEST).unwrap();
    let priority = |class: &str| engine.inspect(class).unwrap().rules[0].priority.clone();
    let a = priority("block@media(width>=800px)@media(width>=400px)");
    let b = priority("block@media(width>=400px)@media(width>=800px)");
    assert_eq!(a, b);
    assert_eq!(a.features[0].lower.as_ref().unwrap().value, 800.0);
    assert!(a.features[0].upper.is_none());
    let exclusive = priority("block@media(width>800px)");
    assert!(!exclusive.features[0].lower.as_ref().unwrap().inclusive);
    assert_ne!(exclusive.features, a.features);
    let container = priority("block@container(card|width>=800px)@container(card|width>=400px)");
    assert_eq!(container.features.len(), 2);
    assert_ne!(container.features[0].domain, container.features[1].domain);
    assert_ne!(container.features, a.features);
    assert_ne!(priority("block@media(width>=50rem)").features, a.features);
}

#[test]
fn mixin_selector_lists_cover_every_authored_branch() {
    let mut manifest: serde_json::Value = serde_json::from_str(MANIFEST).unwrap();
    manifest["mixins"].as_array_mut().unwrap().push(serde_json::json!({"name":"--night","parameters":[],"body":[{"type":"rule","selector":"&:where(.a,.a *)","body":[{"type":"contents","fallback":[]}]},{"type":"rule","selector":"&:where(.b,.b *)","body":[{"type":"contents","fallback":[]}]}]}));
    let engine = EngineSession::create(&manifest.to_string()).unwrap();
    let inspection = engine.inspect("block@apply(--night)").unwrap();
    assert_eq!(inspection.rules.len(), 1);
    assert!(inspection.rules[0].text.contains(":where(.a,.a *)"));
    assert!(inspection.rules[0].text.contains(":where(.b,.b *)"));
}

#[test]
fn selectors_replace_only_nesting_tokens_through_mixin_composition() {
    let mut manifest: serde_json::Value = serde_json::from_str(MANIFEST).unwrap();
    manifest["mixins"].as_array_mut().unwrap().push(serde_json::json!({
        "name":"--literal", "parameters":[], "body":[{"type":"rule","selector": "&[data-x='&']/*&*/ .escaped\\&name", "body":[{"type":"contents","fallback":[]}]}]
    }));
    let engine = EngineSession::create(&manifest.to_string()).unwrap();
    let inspection = engine.inspect("block@apply(--literal)@apply(--scope)").unwrap();
    assert!(inspection.rules[0].text.contains("[data-x='&']/*&*/ .escaped\\&name"));
    let composed = engine.generate_composition_rules("block@apply(--literal)@apply(--scope)");
    assert!(composed[0].selector.contains("[data-x='&']/*&*/ .escaped\\&name"));
}

#[test]
fn apply_classes_add_compatibility_declarations_once() {
    let mut manifest: serde_json::Value = serde_json::from_str(MANIFEST).unwrap();
    manifest["mixins"].as_array_mut().unwrap().push(serde_json::json!({
        "name":"--locked", "parameters":[], "body":[{"type":"declaration","property":"user-select","value":[{"type":"text","value":"none"}]},{"type":"contents","fallback":[]}]
    }));
    let engine = EngineSession::create(&manifest.to_string()).unwrap();
    for (class, declarations) in [
        ("(color:red)@apply(--locked)", "-webkit-user-select:none;user-select:none;color:red"),
        (
            "(color:red)@apply(--locked)!",
            "-webkit-user-select:none!important;user-select:none!important;color:red!important",
        ),
        // The class body already brings its own.
        (
            "(user-select:all)@apply(--locked)",
            "-webkit-user-select:none;user-select:none;-webkit-user-select:all;user-select:all",
        ),
        (r"(--a\:b:red)@apply(--locked)!", r"-webkit-user-select:none!important;user-select:none!important;--a\:b:red!important"),
    ] {
        let rules = engine.inspect(class).unwrap().rules;
        assert_eq!(rules.len(), 1, "{class}");
        assert!(rules[0].text.ends_with(&format!("{{{declarations}}}")), "{}", rules[0].text);
        let composed = engine.generate_composition_rules(class);
        assert_eq!(composed[0].declarations.len(), declarations.split(';').count(), "{class}");
    }
}

#[test]
fn token_streams_keep_native_dollars() {
    let engine = EngineSession::create(MANIFEST).unwrap();
    for class in [
        "(--money:$100)",
        "(--identifier:$name)",
        "(content:'$100')",
        "(width:$size)",
    ] {
        let result = engine.inspect(class).unwrap();
        assert_eq!(result.rules.len(), 1, "{class}");
        assert!(result.rules[0].text.contains('$'));
    }
}
