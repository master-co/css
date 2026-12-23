use mastercss_engine::native_query_features;

#[test]
fn equivalent_native_ranges_share_sorting_data_without_converting_units() {
    let range = native_query_features("@media (width>=40rem) and (width<64rem)");
    assert_eq!(range[0].domain, "media");
    assert_eq!(range[0].feature, "width");
    assert_eq!(range[0].unit, "rem");
    assert_eq!(range[0].lower.as_ref().unwrap().value, 40.0);
    assert!(!range[0].upper.as_ref().unwrap().inclusive);
    for query in ["@media (40rem<=width<64rem)", "@media (64rem>width>=40rem)"] {
        assert_eq!(native_query_features(query), range, "{query}");
    }
    assert_ne!(
        native_query_features("@media (min-width:40rem) and (max-width:64rem)"),
        range
    );
    assert_ne!(
        native_query_features("@container card (40rem<=width<64rem)"),
        range
    );
    // Container names are CSS names: any non-ASCII code point qualifies.
    for name in ["card", "卡片", "card☃"] {
        let features = native_query_features(&format!("@container {name} (40rem<=width<64rem)"));
        assert_eq!(features[0].domain, format!("container:{name}"), "{name}");
    }
    assert!(native_query_features("@container card! (40rem<=width<64rem)").is_empty());
    assert_ne!(
        native_query_features("@media (width>=640px)"),
        native_query_features("@media (width>=40rem)")
    );
    assert_eq!(
        native_query_features("@media (width>=64rem) and (width>=40rem)"),
        native_query_features("@media (width>=64rem)")
    );
    assert_eq!(
        native_query_features("@media (2x<=resolution)"),
        native_query_features("@media (resolution>=2x)")
    );
}

#[test]
fn a_negated_one_sided_range_sorts_as_its_complement() {
    for (negated, complement) in [
        ("@media not (width >= 64rem)", "@media (width < 64rem)"),
        ("@media not (width < 64rem)", "@media (width >= 64rem)"),
        ("@media NOT (min-width: 40rem)", "@media (width < 40rem)"),
        ("@media not (max-width: 40rem)", "@media (width > 40rem)"),
        ("@media not (2x <= resolution)", "@media (resolution < 2x)"),
        (
            "@container not (width >= 36rem)",
            "@container (width < 36rem)",
        ),
        (
            "@container card not (width >= 36rem)",
            "@container card (width < 36rem)",
        ),
    ] {
        let features = native_query_features(negated);
        assert!(!features.is_empty(), "{negated}");
        assert_eq!(features, native_query_features(complement), "{negated}");
    }
    // `not` negates a container query; it never names the container.
    assert_eq!(
        native_query_features("@container not (width >= 36rem)")[0].domain,
        "container:"
    );
    for query in [
        "@media not (40rem<=width<64rem)",
        "@media not (width=40rem)",
        "@media not print",
        "@media not (width>=40rem) and (width>=64rem)",
        "@media not ((width>=40rem))",
        "@container not style(--density:compact)",
    ] {
        assert!(native_query_features(query).is_empty(), "{query}");
    }
}

#[test]
fn below_breakpoint_rules_follow_wider_ones() {
    let manifest = include_str!("../../../packages/preset/src/default-manifest.json");
    let order = |classes: &[&'static str]| -> Vec<&'static str> {
        let mut engine = mastercss_engine::EngineSession::create(manifest).unwrap();
        engine.ensure_class_rules(classes).unwrap();
        let text = engine.css_text();
        let mut classes = classes.to_vec();
        classes.sort_by_key(|class| {
            let selector = mastercss_lexer::css_escape(class);
            text.find(&format!(".{selector}{{"))
                .unwrap_or_else(|| panic!("{class} in {text}"))
        });
        classes
    };
    for classes in [
        // Below a container width: the narrower query comes later and wins.
        [
            "pt(1)@container(--max-xs)",
            "pt(2)@container(--max-md)",
            "pt(3)@container(--max-xl)",
            "pt(4)@container(--max-3xl)",
            "pt(5)@container(--max-7xl)",
        ],
        [
            "pt(1)@container(card|--max-xs)",
            "pt(2)@container(card|--max-md)",
            "pt(3)@container(card|--max-xl)",
            "pt(4)@container(card|--max-3xl)",
            "pt(5)@container(card|--max-7xl)",
        ],
        [
            "pt(1)@max-4xs",
            "pt(2)@max-sm",
            "pt(3)@max-md",
            "pt(4)@max-xl",
            "pt(5)@max-3xl",
        ],
    ] {
        let mut expected = classes.to_vec();
        expected.reverse();
        assert_eq!(order(&classes), expected);
        assert_eq!(order(&expected), expected);
    }
    // From a width, the wider query comes later; below-width queries follow them,
    // as `(width < …)` ranges do.
    assert_eq!(
        order(&[
            "pt(4)@container(--max-md)",
            "pt(3)@container(--max-xl)",
            "pt(2)@container(--xl)",
            "pt(1)@container(--md)",
        ]),
        [
            "pt(1)@container(--md)",
            "pt(2)@container(--xl)",
            "pt(3)@container(--max-xl)",
            "pt(4)@container(--max-md)",
        ]
    );
    assert_eq!(
        order(&[
            "pt(3)@max-md",
            "pt(2)@max-xl",
            "pt(1)@md",
            "pt(4)@media(width<40rem)"
        ]),
        [
            "pt(1)@md",
            "pt(2)@max-xl",
            "pt(3)@max-md",
            "pt(4)@media(width<40rem)"
        ]
    );
}

#[test]
fn a_class_with_an_added_condition_follows_the_class_without_it() {
    let manifest = include_str!("../../../packages/preset/src/default-manifest.json");
    // Each class adds a condition to the one before it, so it is the more specific choice
    // wherever both apply, wherever the condition is written and however it is spelled.
    for classes in [
        ["bg-white@sm", "bg-black@sm@dark"],
        ["bg-white@sm", "bg-black@dark@sm"],
        ["bg-white@max-sm", "bg-black@max-sm@dark"],
        ["bg-white@dark", "bg-black@sm@dark"],
        ["flex@sm", "hidden@sm@media(print)"],
        ["grid@sm", "flex@sm@supports(display:grid)"],
        ["(opacity:1)@sm", "(opacity:0)@sm@starting-style"],
        ["flex@sm", "hidden@sm@media(height>=500px)"],
        [
            "flex@media(height>=500px)",
            "hidden@sm@media(height>=500px)",
        ],
        ["flex@sm", "hidden@sm@media(resolution>=2x)"],
        ["flex@sm", "hidden@sm@container(--sm)"],
        ["flex@container(--sm)", "hidden@container(--sm)@sm"],
        ["flex@container(--sm)", "hidden@container(--sm)@dark"],
        ["flex@media(print)", "hidden@dark@media(print)"],
        [
            "flex@supports(display:grid)",
            "hidden@dark@supports(display:grid)",
        ],
    ] {
        for order in [classes, [classes[1], classes[0]]] {
            let mut engine = mastercss_engine::EngineSession::create(manifest).unwrap();
            engine.ensure_class_rules(order).unwrap();
            let rules = engine.snapshot().unwrap().rules;
            assert_eq!(
                rules
                    .iter()
                    .map(|rule| &rule.class_name)
                    .collect::<Vec<_>>(),
                classes
            );
        }
    }
    // The added condition does not lift a class over a wider range.
    let mut engine = mastercss_engine::EngineSession::create(manifest).unwrap();
    engine
        .ensure_class_rules(["p(3)@md", "p(2)@sm@dark", "p(1)@sm"])
        .unwrap();
    let rules = engine.snapshot().unwrap().rules;
    assert_eq!(
        rules
            .iter()
            .map(|rule| rule.class_name.as_str())
            .collect::<Vec<_>>(),
        ["p(1)@sm", "p(2)@sm@dark", "p(3)@md"]
    );
}

#[test]
fn expressions_and_non_ranges_keep_syntax_sorting() {
    for query in [
        "@media (width>=40rem) or (width>=64rem)",
        "@media (width>=calc(40rem + 1px))",
        "@media (40rem<=width>64rem)",
        "@media (width>>40rem)",
        "@container style(--density:compact)",
    ] {
        assert!(native_query_features(query).is_empty(), "{query}");
    }
}
