use mastercss_engine::EngineSession;
use mastercss_schema::{LANGUAGE_VERSION, MatchStatus};
use serde_json::json;
use std::collections::HashSet;

fn baseline() -> Vec<serde_json::Value> {
    serde_json::from_str(include_str!("fixtures/token-family-baseline.json")).unwrap()
}

fn engine() -> EngineSession {
    engine_namespace(None)
}

fn engine_namespace(namespace: Option<&str>) -> EngineSession {
    let variables = baseline().into_iter().filter(|family| namespace.is_none_or(|namespace| family["namespace"] == namespace)).map(|family| (
        family["namespace"].as_str().unwrap().to_owned(),
        json!([{ "key":"proof", "type":"string", "values":[{"path":[":root"],"value":"1rem"}] }]),
    )).collect::<serde_json::Map<_, _>>();
    let preset: serde_json::Value = serde_json::from_str(include_str!(
        "../../../packages/preset/src/default-manifest.json"
    ))
    .unwrap();
    EngineSession::create(&json!({"version":6,"languageVersion":LANGUAGE_VERSION,"variables":variables,"utilities":preset["utilities"]}).to_string()).unwrap()
}

#[test]
fn every_preset_value_family_keeps_its_builtin_contract() {
    let engine = engine();
    let mut prefixes = HashSet::new();
    let mut properties = HashSet::new();
    let labels = engine
        .class_completion_candidates()
        .unwrap()
        .into_iter()
        .map(|entry| entry.label)
        .collect::<HashSet<_>>();
    assert_eq!(baseline().len(), 117);
    for family in baseline() {
        let prefix = family["prefix"].as_str().unwrap();
        let property = family["property"].as_str().unwrap();
        let original_prefix = prefix;
        let prefix = match prefix {
            "font-family" | "font-size" | "font-weight" => "font",
            "animation-duration" | "animation-timing-function" => "animation",
            "transition-duration" | "transition-timing-function" => "transition",
            prefix => prefix,
        };
        let engine = engine_namespace(family["namespace"].as_str());
        let labels = engine
            .class_completion_candidates()
            .unwrap()
            .into_iter()
            .map(|entry| entry.label)
            .collect::<HashSet<_>>();
        assert!(
            prefixes.insert((
                prefix.to_owned(),
                family["namespace"].as_str().unwrap().to_owned()
            )),
            "{prefix}"
        );
        assert!(properties.insert(property.to_owned()), "{property}");
        let canonical = format!("{prefix}-proof");
        let result = engine.inspect(&canonical).unwrap();
        assert_eq!(
            result.match_status,
            MatchStatus::Matched,
            "{canonical}: {:?}",
            result.diagnostics
        );
        assert_eq!(
            result.rules[0].text,
            family["css"].as_str().unwrap().replacen(
                &format!(".{original_prefix}-proof"),
                &format!(".{prefix}-proof"),
                1
            )
        );
        let call = format!(
            "{prefix}(var(--{}-proof))",
            family["namespace"].as_str().unwrap()
        );
        let expanded = engine.inspect(&call).unwrap();
        assert_ne!(
            expanded.match_status,
            MatchStatus::Matched,
            "token patterns do not register function calls: {call}"
        );
        assert!(expanded.rules.is_empty(), "{call}");
        assert!(labels.contains(&canonical), "{canonical}");
        assert_eq!(
            engine
                .inspect(&format!("({property}:initial)"))
                .unwrap()
                .match_status,
            MatchStatus::Matched
        );
    }
    assert_eq!(prefixes.len(), 117);
    for class in [
        "font-proof",
        "filter-proof",
        "backdrop-filter-proof",
        "text-shadow-proof",
    ] {
        assert_ne!(
            engine.inspect(class).unwrap().match_status,
            MatchStatus::Matched,
            "{class}"
        );
        assert!(!labels.contains(class));
    }
    assert!(!labels.contains(":of"));
    assert!(!labels.contains(":first"));
}

#[test]
fn literal_values_and_math_are_separate() {
    let engine = engine();
    for (input, output) in [
        ("calc(1px+2px)", "calc(1px + 2px)"),
        ("min(1px+2px,4px)", "min(1px + 2px, 4px)"),
        ("max(100%-1rem,2px)", "max(100% - 1rem, 2px)"),
        ("clamp(1px,2px+3px,4px)", "clamp(1px, 2px + 3px, 4px)"),
        ("calc(1.5625rem-.625rem)", "calc(1.5625rem - .625rem)"),
        ("calc(1px-2px)", "calc(1px - 2px)"),
        ("calc(1px-2e-3px)", "calc(1px - 2e-3px)"),
        ("calc(1e-3*2)", "calc(1e-3 * 2)"),
        ("calc(-1px+-2px)", "calc(-1px + -2px)"),
        (
            "calc(var(--a-b)+env(safe-area-inset-top))",
            "calc(var(--a-b) + env(safe-area-inset-top))",
        ),
        ("'calc(1+2)'", "'calc(1+2)'"),
        ("url(/calc-1+2.svg)", "url(/calc-1+2.svg)"),
        ("var(--x,calc(1px+2px))", "var(--x,calc(1px + 2px))"),
        ("'clamp(1+2,3,4)'", "'clamp(1+2,3,4)'"),
        ("calc(1px/*+*/+2px)", "calc(1px/*+*/ + 2px)"),
        // Subtractions whose second operand is a function, a group or a negative number.
        ("calc(100vh-64px-var(--h))", "calc(100vh - 64px - var(--h))"),
        (
            "calc(1px-2px-min(2px,1em))",
            "calc(1px - 2px - min(2px, 1em))",
        ),
        ("calc(100vh-(64px+2rem))", "calc(100vh - (64px + 2rem))"),
        ("calc(9px-1px-(2px))", "calc(9px - 1px - (2px))"),
        ("calc(10px--5px)", "calc(10px - -5px)"),
        ("calc(10px--.5px)", "calc(10px - -.5px)"),
        ("calc(10px-+5px)", "calc(10px - +5px)"),
        ("calc(10%--5%+1px)", "calc(10% - -5% + 1px)"),
        ("calc(var(--a)--5px)", "calc(var(--a) - -5px)"),
        // Every math function of CSS Values 4 takes calculations.
        ("round(down,100%-10px,1px)", "round(down, 100% - 10px, 1px)"),
        ("hypot(1px+2px,3px)", "hypot(1px + 2px, 3px)"),
        ("calc(300px-sqrt(4)*1px)", "calc(300px - sqrt(4) * 1px)"),
        (
            "calc(1px-pow(1+1,3)*1px)",
            "calc(1px - pow(1 + 1, 3) * 1px)",
        ),
        (
            "calc(50%-anchor-size(width))",
            "calc(50% - anchor-size(width))",
        ),
        // A name may hold hyphens; only an operand makes one a subtraction.
        ("calc(1px-pi*1px)", "calc(1px-pi * 1px)"),
        ("var(--a--5px)", "var(--a--5px)"),
    ] {
        let class = format!("(--example:{input})");
        let rules = engine.composition_rules(&class).unwrap();
        assert_eq!(rules[0].declarations[0].value, output, "{class}");
        let normalized = format!("(--example:{})", output.replace(' ', "|"));
        if !output.starts_with('\'') {
            assert_eq!(
                engine.composition_rules(&normalized).unwrap()[0].declarations[0].value,
                output,
                "idempotence: {class}"
            );
        }
    }
}

#[test]
fn native_selectors_keep_literal_spelling() {
    let engine = engine();
    for (suffix, expected) in [
        ("_span", " span"),
        ("[data-id='a_b']", "[data-id='a_b']"),
        (r".foo\_bar", r".foo\_bar"),
        (":lang(en_US)", ":lang(en_US)"),
        (":future(a_b)", ":future(a_b)"),
        (".foo__bar", ".foo__bar"),
        (".foo_", ".foo_"),
        (":is(.foo_)", ":is(.foo_)"),
        (":is(_foo)", ":is(_foo)"),
        (":is(.foo_span)", ":is(.foo span)"),
        (".foo/*a_b*/_span", ".foo/*a_b*/ span"),
        (":before", ":before"),
        ("::slider-thumb", "::slider-thumb"),
        ("::-webkit-slider-thumb", "::-webkit-slider-thumb"),
        (
            ":is(:first-child,[data-id=':first'])",
            ":is(:first-child,[data-id=':first'])",
        ),
    ] {
        let result = engine.inspect(&format!("(display:block){suffix}")).unwrap();
        assert_eq!(result.match_status, MatchStatus::Matched, "{suffix}");
        assert!(
            result.rules[0]
                .selector_text
                .as_ref()
                .unwrap()
                .ends_with(expected)
        );
        assert_eq!(engine.resolve_style_selector(suffix).unwrap(), suffix);
    }
}

#[test]
fn selector_underscores_are_spaces_after_commas_and_around_combinators() {
    let engine = engine();
    for (suffix, expected) in [
        ("_a,_b", "X a,X b"),
        (">div,_.x", "X>div,X .x"),
        (":hover,_[open]", "X:hover,X [open]"),
        (">div,_*", "X>div,X *"),
        (":is(.a,_.b)", "X:is(.a, .b)"),
        ("_>img", "X >img"),
        (":hover_>_img", "X:hover > img"),
        ("_~_.a", "X ~ .a"),
        (":is(.a_>_.b)", "X:is(.a > .b)"),
        (":nth-child(2n_+_1)", "X:nth-child(2n + 1)"),
        (":nth-of-type(2n_+_1)", "X:nth-of-type(2n + 1)"),
        (
            ":nth-child(2n_+_1_of_.a_.b)",
            "X:nth-child(2n + 1 of .a .b)",
        ),
        // Names, other arguments and escapes keep theirs.
        (":is(.foo_,.a)", "X:is(.foo_,.a)"),
        (":future()", "X:future()"),
        (r">.a\_>.b", r"X>.a\_>.b"),
    ] {
        let class = format!("(display:block){suffix}");
        let result = engine.inspect(&class).unwrap();
        assert_eq!(result.match_status, MatchStatus::Matched, "{suffix}");
        assert_eq!(
            result.rules[0]
                .selector_text
                .as_ref()
                .unwrap()
                .replace(&format!(".{}", mastercss_lexer::css_escape(&class)), "X"),
            expected,
            "{suffix}"
        );
    }
}

/// `&div` selects a `div` that has the class. Written after the class name, the type
/// selector would name another class.
#[test]
fn a_type_selector_after_the_nesting_selector_keeps_the_class() {
    let rule = |selector: &str, body: serde_json::Value| json!({"type":"rule","selector":selector,"body":body});
    let color =
        json!([{"type":"declaration","property":"color","value":[{"type":"text","value":"red"}]}]);
    let session = |body: serde_json::Value| {
        EngineSession::create(
            &json!({"version":6,"languageVersion":LANGUAGE_VERSION,"utilities":[
                {"kind":"static","name":"foo","parameters":[],"body":[body]}
            ]})
            .to_string(),
        )
        .unwrap()
    };
    for (selector, class, expected) in [
        ("&div", "foo", "div.foo"),
        ("&*", "foo", "*.foo"),
        ("&h1, &h2", "foo", "h1.foo, h2.foo"),
        (".x &div", "foo", ".x div.foo"),
        ("&div", "foo:hover", r"div.foo\:hover:hover"),
        ("&div", "foo>b", r"div:is(.foo\>b>b)"),
        (
            "&div",
            "foo:hover,:focus",
            r"div:is(.foo\:hover\,\:focus:hover,.foo\:hover\,\:focus:focus)",
        ),
        (
            "&div",
            "foo:hover,::before",
            r"div.foo\:hover\,\:\:before:hover,div.foo\:hover\,\:\:before::before",
        ),
        (".x&", "foo_b", r".x:is(.foo_b b)"),
    ] {
        let rules = session(rule(selector, color.clone()))
            .inspect(class)
            .unwrap()
            .rules;
        assert_eq!(
            rules[0].text,
            format!("{expected}{{color:red}}"),
            "{selector} {class}"
        );
    }
    for (outer, inner, class, expected) in [
        ("&div", "&:hover", "foo", "div.foo:hover"),
        ("&:hover", "&div", "foo_b", r"div:is(.foo_b b):hover"),
        ("&div", "&h1", "foo", "h1:is(div.foo)"),
        ("&div", ".x&", "foo", ".x:is(div.foo)"),
    ] {
        let rules = session(rule(outer, json!([rule(inner, color.clone())])))
            .inspect(class)
            .unwrap()
            .rules;
        assert_eq!(
            rules[0].text,
            format!("{expected}{{color:red}}"),
            "{outer} {inner} {class}"
        );
    }
}

#[test]
fn native_properties_accept_unicode_and_escapes() {
    let engine = engine();
    for property in ["--色", r"--\008272", r"--a\:b", r"c\00006flor"] {
        let rules = engine
            .composition_rules(&format!("({property}:red):hover"))
            .unwrap();
        assert_eq!(rules.len(), 1, "{property}");
        assert_eq!(rules[0].declarations[0].property, property);
        assert_eq!(rules[0].declarations[0].value, "red");
    }
}

#[test]
fn language_nine_manifests_must_be_recompiled() {
    assert!(EngineSession::create(r#"{"version":4,"languageVersion":9}"#).is_err());
}
