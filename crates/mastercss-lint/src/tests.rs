use std::collections::HashSet;

use super::{
    CanonicalClassGroupSuggestionIr, CanonicalClassNameOptions, EngineSession, LintClassListPolicy,
    LintSession, RawValueCandidateIr, RawValuePolicy, RemoteStylingPolicy, SourceRange,
    ValidatorBatchIr, classify_host_rule_validation,
};

const DEFAULT_MANIFEST: &str = include_str!("../../../packages/preset/src/default-manifest.json");

const MANIFEST: &str = r#"{"version":6,"languageVersion":18,"variables":{"spacing":[{"key":"md","type":"number","values":[{"path":[":root,:host"],"value":"1rem"}]}]},"theme":[{"type":"rule","prelude":":root,:host","children":[{"type":"declaration","name":"spacing-md","value":"1rem"}]}],"mixins":[{"name":"--m","parameters":[{"name":"--spacing"}],"body":[{"type":"declaration","property":"margin","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--spacing"}]}]}]},{"name":"--block","body":[{"type":"declaration","property":"display","value":[{"type":"text","value":"block"}]}]},{"name":"--physical-mx","parameters":[{"name":"--value"}],"body":[{"type":"declaration","property":"margin-right","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--value"}]}]},{"type":"declaration","property":"margin-left","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--value"}]}]}]}],"utilities":[{"kind":"function","name":"m","parameters":[{"name":"--spacing"}],"body":[{"type":"declaration","property":"margin","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--spacing"}]}]}]},{"kind":"token","name":"m","parameters":[{"name":"--spacing"}],"body":[{"type":"declaration","property":"margin","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--spacing"}]}]}]},{"kind":"static","name":"block","body":[{"type":"declaration","property":"display","value":[{"type":"text","value":"block"}]}]},{"kind":"function","name":"physical-mx","parameters":[{"name":"--value"}],"body":[{"type":"declaration","property":"margin-right","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--value"}]}]},{"type":"declaration","property":"margin-left","value":[{"type":"function","name":"var","value":[{"type":"text","value":"--value"}]}]}]}]}"#;

#[test]
fn wrapper_conflicts_compare_expanded_selectors_and_keep_branch_order() {
    let manifest = serde_json::json!({"version":6,"languageVersion":18,"mixins":[{"name":"--a","body":[{"type":"rule","selector":"&:hover","body":[{"type":"contents","fallback":[]}]}]},{"name":"--b","body":[{"type":"rule","selector":"&:hover","body":[{"type":"contents","fallback":[]}]}]},{"name":"--c","body":[{"type":"rule","selector":"&:focus","body":[{"type":"contents","fallback":[]}]}]},{"name":"--multiple","body":[{"type":"contents","fallback":[]},{"type":"rule","selector":"&:hover","body":[{"type":"contents","fallback":[]}]}]}],"utilities":[{"kind":"static","name":"a","body":[{"type":"rule","selector":"&:hover","body":[{"type":"contents","fallback":[]}]}]},{"kind":"static","name":"b","body":[{"type":"rule","selector":"&:hover","body":[{"type":"contents","fallback":[]}]}]},{"kind":"static","name":"c","body":[{"type":"rule","selector":"&:focus","body":[{"type":"contents","fallback":[]}]}]},{"kind":"static","name":"multiple","body":[{"type":"contents","fallback":[]},{"type":"rule","selector":"&:hover","body":[{"type":"contents","fallback":[]}]}]}]});
    let mut session = LintSession::create(&manifest.to_string()).unwrap();
    let equivalent = session
        .analyze(
            ["(color:red)@apply(--a)", "(color:blue)@apply(--b)"],
            None,
            &HashSet::new(),
        )
        .unwrap();
    assert_eq!(equivalent.conflicts.len(), 1);
    for classes in [
        ["(color:red)@apply(--a)", "(color:blue)@apply(--c)"],
        ["(color:red)@apply(--multiple)", "(color:blue)@apply(--a)"],
        [
            "(color:red)@apply(--a)@apply(--c)",
            "(color:blue)@apply(--c)@apply(--a)",
        ],
    ] {
        let result = session.analyze(classes, None, &HashSet::new()).unwrap();
        assert!(result.conflicts.is_empty(), "{classes:?}");
        assert!(result.partial_conflicts.is_empty(), "{classes:?}");
    }
}

#[test]
fn classifies_host_rule_validation_results_in_rust() {
    let mut engine = EngineSession::create(MANIFEST).unwrap();
    engine.ensure_class_rules(["block"]).unwrap();
    let batch = ValidatorBatchIr {
        version: 1,
        classes: vec![
            mastercss_schema::ValidatorClassIr {
                diagnostics: Vec::new(),
                class_name: "block".into(),
                match_status: mastercss_schema::MatchStatus::Matched,
                css_syntax_status: mastercss_schema::CssSyntaxStatus::NotChecked,
                css_value_status: mastercss_schema::CssValueStatus::NotChecked,
                browser_support: mastercss_schema::BrowserSupport::NotChecked,
                rules: engine.inspect("block").unwrap().rules,
            },
            mastercss_schema::ValidatorClassIr {
                diagnostics: Vec::new(),
                class_name: "unknown".into(),
                match_status: mastercss_schema::MatchStatus::Unmatched,
                css_syntax_status: mastercss_schema::CssSyntaxStatus::NotChecked,
                css_value_status: mastercss_schema::CssValueStatus::NotChecked,
                browser_support: mastercss_schema::BrowserSupport::NotChecked,
                rules: Vec::new(),
            },
        ],
    };

    let classified = classify_host_rule_validation(
        &batch,
        &[vec![vec!["Unsupported CSS declaration.".into()]], vec![]],
    );
    assert_eq!(classified.invalid_generated_classes, ["block"]);
    assert_eq!(
        classified.validation_errors,
        [vec!["Unsupported CSS declaration.".to_owned()], vec![]]
    );

    let missing = classify_host_rule_validation(&batch, &[vec![], vec![]]);
    assert_eq!(missing.invalid_generated_classes, ["block"]);
    assert_eq!(
        missing.validation_errors[0],
        ["Host CSS validation result is missing."]
    );
}

#[test]
fn sorts_and_finds_full_conflicts_without_retaining_rules() {
    let mut session = LintSession::create(MANIFEST).unwrap();
    let batch = session
        .analyze(
            ["(color:white)", "(margin:2px)", "(margin:3px)", "unknown"],
            None,
            &HashSet::new(),
        )
        .unwrap();
    assert_eq!(batch.version, 4);
    assert_eq!(
        batch.sorted_class_names,
        ["(margin:2px)", "(margin:3px)", "(color:white)", "unknown"]
    );
    assert_eq!(batch.conflicts[0].class_name, "(margin:2px)");
    assert_eq!(batch.conflicts[0].conflicts, ["(margin:3px)"]);

    let mut default_session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let conditional = default_session
        .analyze(
            ["(margin:2.5rem)@sm", "(margin:3.125rem)@sm"],
            None,
            &HashSet::new(),
        )
        .unwrap();
    assert_eq!(
        conditional.sorted_class_names,
        ["(margin:2.5rem)@sm", "(margin:3.125rem)@sm"]
    );

    let partial = session
        .analyze(
            ["physical-mx(2px)", "(margin-left:3px)"],
            None,
            &HashSet::new(),
        )
        .unwrap();
    assert!(
        partial.partial_conflicts.is_empty(),
        "A replacement must preserve the source priority tier"
    );
}

#[test]
fn discovers_raw_value_segments_and_creates_policy_diagnostics() {
    let mut session = LintSession::create(MANIFEST).unwrap();
    let class_names = vec![
        "m-md".into(),
        "(margin:var(--spacing-md)|17px)".into(),
        "block".into(),
    ];
    let candidates = session
        .raw_value_candidates(&class_names, None, &HashSet::new())
        .unwrap();
    assert_eq!(
        candidates.candidates,
        [RawValueCandidateIr {
            class_name: "(margin:var(--spacing-md)|17px)".into(),
            key: "margin".into(),
            segments: vec!["17px".into()],
            properties: vec!["margin".into()],
        }]
    );

    let ir = session
        .analyze_class_list(
            "😀 (margin:var(--spacing-md)|17px)",
            &["😀".into(), "(margin:var(--spacing-md)|17px)".into()],
            None,
            &HashSet::new(),
            LintClassListPolicy {
                raw_value_policy: Some(&RawValuePolicy {
                    allowed_patterns: Vec::new(),
                    ..RawValuePolicy::default()
                }),
                ..LintClassListPolicy::default()
            },
        )
        .unwrap();
    let diagnostic = ir
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.code == "unapproved-raw-value")
        .unwrap();
    assert_eq!(diagnostic.range, SourceRange { start: 3, end: 34 });
    assert_eq!(
        diagnostic.message,
        "Raw value \"17px\" is not approved for class \"(margin:var(--spacing-md)|17px)\". Use a token or allow the value explicitly."
    );
    assert_eq!(diagnostic.data["properties"], serde_json::json!(["margin"]));
    assert_eq!(
        diagnostic.data["policy"]["rule"],
        "no-unapproved-raw-values"
    );
    assert_eq!(diagnostic.data["tokenFamilies"][0]["prefix"], "m");
    assert!(diagnostic.fix.is_none());

    let approved = session
        .analyze_class_list(
            "(margin:var(--spacing-md)|17px)",
            &["(margin:var(--spacing-md)|17px)".into()],
            None,
            &HashSet::new(),
            LintClassListPolicy {
                raw_value_policy: Some(
                    &RawValuePolicy::new(false, Vec::new(), vec![r"^\d+px$".into()]).unwrap(),
                ),
                ..LintClassListPolicy::default()
            },
        )
        .unwrap();
    assert!(
        approved
            .diagnostics
            .iter()
            .all(|diagnostic| diagnostic.code != "unapproved-raw-value")
    );
    assert!(RawValuePolicy::new(false, Vec::new(), vec!["[".into()]).is_err());
}

#[test]
fn suggests_canonical_classes_from_engine_facts() {
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let class_names = [
        "text-align:center:hover@sm",
        "(font-size:16px)",
        "margin-md",
        "position:relative",
        "margin:1rem|1.5rem",
        "margin:var(--spacing-md)",
        "block@dark@sm",
    ]
    .map(str::to_owned);
    let native_support = vec![
        true;
        session
            .native_declaration_candidates(&class_names)
            .unwrap()
            .len()
    ];
    let result = session
        .canonical_class_names(
            &class_names,
            Some(&native_support),
            &CanonicalClassNameOptions::default(),
        )
        .unwrap();
    assert!(result.suggestions.is_empty());
    assert_eq!(session.engine.css_text(), "");
}

#[test]
fn respells_deprecated_pipe_spaces_with_underscores() {
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let class_names = [
        "(margin:0|auto)",
        "(grid-template-columns:1fr|auto)@container(card|width>=28rem)",
        "(background:url(a|b.png)|no-repeat)",
        "(content:'a|b')",
        "underline:is(.a|.b)",
        "(margin:0_auto)",
        "(margin:0_|auto)",
    ]
    .map(str::to_owned);
    let result = session
        .canonical_class_names(&class_names, None, &CanonicalClassNameOptions::default())
        .unwrap();
    let suggestions = result
        .suggestions
        .iter()
        .map(|suggestion| {
            (
                suggestion.class_name.as_str(),
                suggestion.recommended.as_str(),
            )
        })
        .collect::<Vec<_>>();
    assert_eq!(
        suggestions,
        [
            ("(margin:0|auto)", "(margin:0_auto)"),
            (
                "(grid-template-columns:1fr|auto)@container(card|width>=28rem)",
                "(grid-template-columns:1fr_auto)@container(card_width>=28rem)"
            ),
            (
                "(background:url(a|b.png)|no-repeat)",
                "(background:url(a|b.png)_no-repeat)"
            ),
        ]
    );
}

#[test]
fn suggests_canonical_composition_groups_from_engine_facts() {
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let cases = [
        (vec!["w-md", "h-md"], None::<&str>),
        (vec!["min-w-md", "min-h-md"], None::<&str>),
        (vec!["max-w-md", "max-h-md"], None::<&str>),
        (vec!["mt-md", "mb-md"], None::<&str>),
        (vec!["ml-md", "mr-md"], None::<&str>),
        (vec!["pt-md", "pb-md"], None::<&str>),
        (vec!["pl-md", "pr-md"], None::<&str>),
        (vec!["margin-top-md", "margin-bottom-md"], None::<&str>),
        (vec!["mt-md@dark@sm", "mb-md@dark@sm"], None::<&str>),
        (vec!["w-md", "h-lg"], None),
        (vec!["mt-md", "mb-md@sm"], None),
    ];
    for (class_names, expected) in cases {
        let class_names = class_names
            .into_iter()
            .map(str::to_owned)
            .collect::<Vec<_>>();
        let native_support = vec![
            true;
            session
                .native_declaration_candidates(&class_names)
                .unwrap()
                .len()
        ];
        let result = session
            .canonical_class_groups(
                &class_names,
                Some(&native_support),
                &CanonicalClassNameOptions::default(),
            )
            .unwrap();
        assert_eq!(
            result.suggestions,
            expected
                .map(|recommended| vec![CanonicalClassGroupSuggestionIr {
                    class_names: class_names.clone(),
                    recommended: recommended.into(),
                }])
                .unwrap_or_default(),
            "{class_names:?}"
        );
        assert_eq!(session.engine.css_text(), "");
    }
}

#[test]
fn unknown_tokens_are_not_autofixed_and_conflicts_follow_engine_order() {
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let names = [
        "margin-md",
        "-margin-md",
        "(margin:16px)",
        "(padding:1rem)",
        "(padding:16px)",
        "(font-size:16px)",
    ]
    .map(str::to_owned);
    let support = vec![true; session.native_declaration_candidates(&names).unwrap().len()];
    let result = session
        .canonical_class_names(
            &names,
            Some(&support),
            &CanonicalClassNameOptions::default(),
        )
        .unwrap();
    assert!(result.suggestions.is_empty());
    for names in [["p-md", "(padding:8px)"], ["(padding:8px)", "p-md"]] {
        let support = vec![true; session.native_declaration_candidates(names).unwrap().len()];
        let result = session
            .analyze(names, Some(&support), &HashSet::new())
            .unwrap();
        assert_eq!(result.conflicts.len(), 1);
        assert_eq!(result.conflicts[0].class_name, "p-md");
        assert_eq!(result.conflicts[0].conflicts, ["(padding:8px)"]);
    }
}

#[test]
fn conflict_sorting_is_total_with_unknown_classes_and_ignores_html_order() {
    let classes = (0..80)
        .flat_map(|i| [format!("(padding:{i}px)"), format!("unknown-{i}")])
        .collect::<Vec<_>>();
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    for input in [classes.clone(), classes.into_iter().rev().collect()] {
        let result = session
            .analyze(input.iter().map(String::as_str), None, &HashSet::new())
            .unwrap();
        assert_eq!(result.conflicts.len(), 79);
        assert!(
            result
                .conflicts
                .iter()
                .all(|conflict| conflict.conflicts == ["(padding:79px)"])
        );
    }
}

#[test]
fn canonical_partial_fixes_preserve_static_cascade_positions() {
    // A side style partially overrides the whole style in either class order; it is a
    // read-only overlap, never a full conflict that would remove `b-solid`.
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    for classes in [["b-solid", "bt-dashed"], ["bt-dashed", "b-solid"]] {
        let result = session.analyze(classes, None, &HashSet::new()).unwrap();
        assert!(result.conflicts.is_empty());
        assert_eq!(result.partial_conflicts.len(), 1);
        assert_eq!(result.partial_conflicts[0].class_name, "b-solid");
        assert_eq!(result.partial_conflicts[0].conflict, "bt-dashed");
    }
    for classes in [["m-md", "mt(0)"], ["mt(0)", "m-md"]] {
        let result = session.analyze(classes, None, &HashSet::new()).unwrap();
        assert!(result.conflicts.is_empty());
        assert_eq!(result.partial_conflicts[0].class_name, "m-md");
        assert_eq!(result.partial_conflicts[0].conflict, "mt(0)");
    }
    for classes in [["m-md", "m(4)"], ["m(4)", "m-md"]] {
        let result = session.analyze(classes, None, &HashSet::new()).unwrap();
        assert_eq!(result.conflicts.len(), 1);
        assert_eq!(result.conflicts[0].class_name, "m-md");
        assert_eq!(result.conflicts[0].conflicts, ["m(4)"]);
    }
}

#[test]
fn unknown_named_prefixes_follow_the_unknown_class_policy() {
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    for strict in [false, true] {
        let result = session
            .analyze_class_list(
                "bg-custom-card",
                &["bg-custom-card".into()],
                None,
                &HashSet::new(),
                LintClassListPolicy {
                    disallow_unknown_class: strict,
                    ..Default::default()
                },
            )
            .unwrap();
        let unknown = result
            .diagnostics
            .iter()
            .filter(|diagnostic| diagnostic.rule_id == "no-invalid-classes")
            .collect::<Vec<_>>();
        assert_eq!(unknown.len(), usize::from(strict));
        if strict {
            assert_eq!(unknown[0].code, "UNKNOWN_TOKEN");
        }
    }
}

#[test]
fn reports_class_lists_that_style_other_elements_past_the_limit() {
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let analyze = |session: &mut LintSession, class_list: &str, max: u32| {
        let class_names = class_list
            .split_whitespace()
            .map(str::to_owned)
            .collect::<Vec<_>>();
        session
            .analyze_class_list(
                class_list,
                &class_names,
                None,
                &HashSet::new(),
                LintClassListPolicy {
                    remote_styling_policy: Some(&RemoteStylingPolicy { max }),
                    ..LintClassListPolicy::default()
                },
            )
            .unwrap()
            .diagnostics
            .into_iter()
            .filter(|diagnostic| diagnostic.rule_id == "prefer-component-classes")
            .collect::<Vec<_>>()
    };
    let class_list =
        "flex block_h4 hidden_h4 grid_svg flex>li font-bold:hover fg-red:has(>img) block@sm";
    let diagnostics = analyze(&mut session, class_list, 3);
    assert_eq!(diagnostics.len(), 1);
    let diagnostic = &diagnostics[0];
    assert_eq!(diagnostic.code, "remote-styling-limit");
    assert_eq!(diagnostic.range, SourceRange { start: 5, end: 13 });
    assert_eq!(
        diagnostic.data["classNames"],
        serde_json::json!(["block_h4", "hidden_h4", "grid_svg", "flex>li"])
    );
    assert_eq!(
        diagnostic.data["targets"],
        serde_json::json!(["_h4", "_svg", ">li"])
    );
    assert_eq!(
        diagnostic.message,
        "4 classes style other elements through combinators (\"_h4\", \"_svg\", \">li\"); the limit is 3. Move them into a component class in @layer components."
    );
    assert!(analyze(&mut session, class_list, 4).is_empty());
    // Own-element states, nested relative selectors and conditions never count.
    assert!(
        analyze(
            &mut session,
            "font-bold:hover fg-red:has(>img) block@sm (color:red)[data-x~=\"a_b\"]",
            0
        )
        .is_empty()
    );
}

#[test]
fn reports_element_classes_that_always_override_a_class_list() {
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let mut analyze = |class_list: &str, element: &[&str], conditional: bool| {
        let class_names = class_list
            .split_whitespace()
            .map(str::to_owned)
            .collect::<Vec<_>>();
        let element = element
            .iter()
            .map(|name| (*name).to_owned())
            .collect::<Vec<_>>();
        session
            .analyze_class_list(
                class_list,
                &class_names,
                None,
                &HashSet::new(),
                LintClassListPolicy {
                    element_class_names: &element,
                    conditional,
                    ..LintClassListPolicy::default()
                },
            )
            .unwrap()
            .diagnostics
            .into_iter()
            .filter(|diagnostic| diagnostic.code == "element-conflicting-class")
            .collect::<Vec<_>>()
    };
    let diagnostics = analyze("block (cursor:not-allowed)", &["(cursor:pointer)"], true);
    assert_eq!(diagnostics.len(), 1);
    assert_eq!(diagnostics[0].range, SourceRange { start: 6, end: 26 });
    assert_eq!(
        diagnostics[0].message,
        "Class \"(cursor:not-allowed)\" never applies, even when its condition is met; class \"(cursor:pointer)\" on the same element always overrides it in generated CSS. Make the base class conditional too, or scope the state class with a selector."
    );
    assert_eq!(
        diagnostics[0].data["conflicts"],
        serde_json::json!(["(cursor:pointer)"])
    );
    assert!(diagnostics[0].fix.is_none());
    assert!(
        analyze("(cursor:not-allowed)", &["(cursor:pointer)"], false)[0]
            .message
            .starts_with("Remove class \"(cursor:not-allowed)\"; it is overridden")
    );
    // A state class that wins, an unrelated property and a scoped state are fine.
    assert!(analyze("(cursor:pointer)", &["(cursor:not-allowed)"], true).is_empty());
    assert!(analyze("(cursor:not-allowed)", &["(color:red)"], true).is_empty());
    assert!(analyze("(cursor:not-allowed):disabled", &["(cursor:pointer)"], true).is_empty());
    // Conflicts within the list itself stay with the regular conflict diagnostic.
    assert!(analyze("(cursor:pointer) (cursor:not-allowed)", &["block"], true).is_empty());
}

#[test]
fn points_pre_v2_property_value_classes_to_their_2_0_spelling() {
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let mut analyze = |class_list: &str, invalid: &[&str]| {
        let class_names = class_list
            .split_whitespace()
            .map(str::to_owned)
            .collect::<Vec<_>>();
        session
            .analyze_class_list(
                class_list,
                &class_names,
                None,
                &invalid.iter().map(|name| (*name).to_owned()).collect(),
                LintClassListPolicy {
                    legacy_classes: true,
                    ..LintClassListPolicy::default()
                },
            )
            .unwrap()
            .diagnostics
            .into_iter()
            .filter(|diagnostic| diagnostic.rule_id == "no-legacy-classes")
            .collect::<Vec<_>>()
    };
    let class_list = "flex align-items:center p:8px font-size:12px flex:1 w:full";
    let diagnostics = analyze(class_list, &[]);
    let replacements = diagnostics
        .iter()
        .map(|diagnostic| {
            (
                diagnostic.data["className"].as_str().unwrap(),
                diagnostic.data["replacement"].as_str().unwrap_or_default(),
            )
        })
        .collect::<Vec<_>>();
    assert_eq!(
        replacements,
        [
            ("align-items:center", "items-center"),
            ("p:8px", "p(8)"),
            ("font-size:12px", "(font-size:12px)"),
            ("flex:1", "(flex:1)"),
            ("w:full", "w-full"),
        ]
    );
    assert_eq!(
        diagnostics[1].message,
        "Class \"p:8px\" uses pre-2.0 property:value syntax; use \"p(8)\"."
    );
    assert_eq!(diagnostics[1].range, SourceRange { start: 24, end: 29 });
    let fix = diagnostics[0].fix.as_ref().unwrap();
    assert_eq!(
        fix.text,
        "flex items-center p(8) (font-size:12px) (flex:1) w-full"
    );
    // Suffixes and importance carry over; host-invalid replacements are not offered.
    let diagnostics = analyze("p:8px:hover@sm! p:8", &["(padding:8)"]);
    assert_eq!(diagnostics[0].data["replacement"], "p(8):hover@sm!");
    assert!(diagnostics[1].data.get("replacement").is_none());
    assert_eq!(
        diagnostics[1].message,
        "Class \"p:8\" uses pre-2.0 property:value syntax; rewrite it with a 2.0 utility or a \"(padding:<value>)\" native declaration."
    );
    assert!(diagnostics[1].fix.is_none());
    // Color tokens of the `background` shorthand and alpha modifiers have token utilities.
    let diagnostics = analyze("bg:blue-60 fg:blue-60/.5 bg:blue-60:hover", &[]);
    let replacements = diagnostics
        .iter()
        .map(|diagnostic| diagnostic.data["replacement"].as_str().unwrap())
        .collect::<Vec<_>>();
    assert_eq!(
        replacements,
        ["bg-blue-60", "fg-blue-60/.5", "bg-blue-60:hover"]
    );
    // 2.0 classes with selectors are not legacy.
    assert!(analyze("flex:hover block:hover (flex:1) items-center", &[]).is_empty());
}

#[test]
fn an_important_class_wins_over_the_normal_classes_it_conflicts_with() {
    let mut session = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let mut analyze = |class_list: &str| {
        session
            .analyze(
                class_list.split_whitespace().collect::<Vec<_>>(),
                None,
                &HashSet::new(),
            )
            .unwrap()
    };
    for (class_list, loser, winner) in [
        ("block! hidden", "hidden", "block!"),
        ("hidden block!", "hidden", "block!"),
        ("block hidden!", "block", "hidden!"),
        ("p(1)! p(2)", "p(2)", "p(1)!"),
        // Among important classes the style sheet order decides, as without them.
        ("block! hidden!", "block!", "hidden!"),
    ] {
        let conflicts = analyze(class_list).conflicts;
        assert_eq!(conflicts.len(), 1, "{class_list}");
        assert_eq!(conflicts[0].class_name, loser, "{class_list}");
        assert_eq!(conflicts[0].conflicts, [winner], "{class_list}");
    }
    let partial = analyze("p(2)! pt(1)").partial_conflicts;
    assert_eq!(partial.len(), 1);
    assert_eq!(partial[0].class_name, "pt(1)");
    assert_eq!(partial[0].conflict, "p(2)!");
}

#[test]
fn class_lists_report_dropped_rules_with_verified_suggestions() {
    let mut lint = LintSession::create(DEFAULT_MANIFEST).unwrap();
    let mut analyze = |class_list: &str, disallow_unknown_class| {
        lint.analyze_class_list(
            class_list,
            &class_list.split(' ').map(str::to_owned).collect::<Vec<_>>(),
            None,
            &HashSet::new(),
            LintClassListPolicy {
                disallow_unknown_class,
                ..LintClassListPolicy::default()
            },
        )
        .unwrap()
        .diagnostics
        .into_iter()
        .filter(|diagnostic| diagnostic.rule_id == "no-invalid-classes")
        .map(|diagnostic| {
            (
                diagnostic.code,
                diagnostic.data["className"].as_str().unwrap().to_owned(),
                diagnostic.data.get("suggestions").cloned(),
            )
        })
        .collect::<Vec<_>>()
    };
    let suggested = |code: &str, class_name: &str, suggestions: serde_json::Value| {
        (code.to_owned(), class_name.to_owned(), Some(suggestions))
    };
    // Rules a browser drops and syntax errors are reported by default.
    assert_eq!(
        analyze(
            "flex:col (widht:50%) w(50%) hover:p-4 card flex:hover",
            false
        ),
        [
            suggested(
                "CSS_DIRECTIVE_ERROR",
                "w(50%)",
                serde_json::json!(["(width:50%)"])
            ),
            suggested(
                "unknown-pseudo",
                "flex:col",
                serde_json::json!(["flex-col"])
            ),
            suggested(
                "unknown-property",
                "(widht:50%)",
                serde_json::json!(["(width:50%)"])
            ),
        ]
    );
    // Names that can belong to author CSS are reported on request.
    assert_eq!(
        analyze("hover:p-4 bg-foo card", true),
        [
            suggested(
                "unknown-class",
                "hover:p-4",
                serde_json::json!(["p-md:hover", "p(16):hover"])
            ),
            ("unknown-class".into(), "card".into(), None),
            ("UNKNOWN_TOKEN".into(), "bg-foo".into(), None),
        ]
    );
}
