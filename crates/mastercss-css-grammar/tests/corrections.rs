//! Where these checks follow the CSS specifications rather than css-tree.

use mastercss_css_grammar::{
    Status, parse_declarations, rule_declarations, syntax_status, validate_css, value_status,
};

#[track_caller]
fn assert_status(expected: Status, cases: &[(&str, &str)]) {
    let wrong: Vec<String> = cases
        .iter()
        .map(|(property, value)| (property, value, value_status(property, value, None)))
        .filter(|(.., actual)| *actual != expected)
        .map(|(property, value, actual)| format!("{property}: {value} is {actual:?}"))
        .collect();
    assert!(
        wrong.is_empty(),
        "expected {expected:?}:\n{}",
        wrong.join("\n")
    );
}

#[track_caller]
fn assert_no_errors(stylesheets: &[&str]) {
    for css in stylesheets {
        let errors = validate_css(css);
        assert!(errors.is_empty(), "{css}: {errors:?}");
    }
}

fn first_status(css: &str) -> Status {
    rule_declarations(css)[0].status
}

#[test]
fn percentages_mix_with_lengths_in_grid_tracks() {
    assert_status(
        Status::Valid,
        &[
            ("grid-template-columns", "calc(100% - 2rem)"),
            (
                "grid-template-columns",
                "minmax(calc(50% - 1px), 1fr) min(10px, 5%)",
            ),
            ("grid-auto-rows", "clamp(1px, 2%, 3em)"),
            ("grid-template-columns", "calc(1fr * 2)"),
            ("offset", "ray(45deg) calc(50% + 1px)"),
        ],
    );
    assert_status(
        Status::Invalid,
        &[
            ("grid-template-columns", "calc(1fr + 10px)"),
            ("rotate", "calc(1deg + 10%)"),
            ("border-width", "calc(1px + 10%)"),
        ],
    );
}

#[test]
fn circle_takes_a_percentage_radius() {
    assert_status(
        Status::Valid,
        &[
            ("clip-path", "circle(50%)"),
            ("shape-outside", "circle(calc(50% - 1px) at 50% 50%)"),
            ("offset-path", "circle(closest-side)"),
        ],
    );
    assert_status(
        Status::Invalid,
        &[("background-image", "radial-gradient(circle 50%, red, blue)")],
    );
}

#[test]
fn channel_keywords_are_numbers_in_relative_colors() {
    assert_status(
        Status::Valid,
        &[
            ("color", "oklch(from red calc(l * 0.5) c calc(h + 10))"),
            (
                "color",
                "rgb(from #fff calc(255 - r) g b / calc(alpha / 2))",
            ),
            ("color", "rgb(from hsl(from red h s l) calc(R / 2) g b)"),
            ("color", "color(from red display-p3 calc(r * .5) g b)"),
        ],
    );
    assert_status(
        Status::Invalid,
        &[
            ("color", "rgb(from red calc(r + 1px) g b)"),
            ("color", "rgb(from red calc(l * 2) g b)"),
            ("color", "rgb(calc(r) 0 0)"),
            ("width", "calc(r * 1px)"),
        ],
    );
}

#[test]
fn syntax_the_parser_cannot_read_inside_functions_is_unknown() {
    assert_status(
        Status::Unknown,
        &[
            ("width", "if(media(width > 1px): 10px; else: 20px)"),
            ("width", "attr(data-w type(<length>))"),
            ("width", "min(1px, future(a:b))"),
            ("width", "var(--x, {a;b})"),
        ],
    );
    assert_status(
        Status::Invalid,
        &[
            ("margin", "1px; color: red"),
            ("margin", "{1px}"),
            ("width", "calc(a:b)"),
            ("width", "min(1px;2px)"),
            ("width", "if(a {)"),
        ],
    );
    assert_status(
        Status::Valid,
        &[
            ("content", "attr(data-x type(<length>), 10px)"),
            ("background", "url(\"a.png\" crossorigin(anonymous))"),
        ],
    );
    assert_no_errors(&[
        ".a{width:if(style(--x:1):1px;else:2px)}",
        ".a{width:attr(data-w type(<length>),1px)}",
    ]);
}

#[test]
fn calc_size_takes_sizing_keywords_and_size() {
    assert_status(
        Status::Valid,
        &[
            ("height", "calc-size(auto, size)"),
            ("height", "calc-size(max-content, size * 0.5 + 10px)"),
            ("max-height", "calc-size(fit-content, min(size, 300px))"),
        ],
    );
    assert_status(
        Status::Invalid,
        &[
            ("height", "calc-size(auto, calc(size + 1s))"),
            ("height", "calc(size + 1px)"),
        ],
    );
}

#[test]
fn accepts_specified_syntax_missing_from_the_grammar_data() {
    assert_status(
        Status::Valid,
        &[
            ("color", "rgb(from red none g b / none)"),
            ("color", "hwb(from red h w b / alpha)"),
            ("color", "color(from red srgb r g b / 50%)"),
            ("color", "color(from red xyz x y z)"),
            ("color", "color-mix(red, blue)"),
            ("color", "color-mix(in oklab, red, blue 20%, green)"),
            ("background-image", "light-dark(url(a.png), none)"),
            ("cursor", "image-set(\"a.cur\" 1x) 1 1, auto"),
            ("display", "math"),
            ("font-variant", "small-caps emoji"),
            ("word-wrap", "anywhere"),
            ("word-spacing", "10%"),
            ("margin-trim", "block inline"),
            ("margin-trim", "block-start inline-end"),
            ("column-rule", "1px solid red, 2px dashed blue"),
            ("column-rule-width", "1px, repeat(2, 3px)"),
            ("text-underline-position", "from-font left"),
            ("timeline-scope", "all"),
            ("user-select", "contain"),
            ("vertical-align", "last baseline"),
            ("width", "contain"),
            ("fill-opacity", "2"),
            ("list-style-type", "symbols(cyclic \"*\" \"†\")"),
        ],
    );
    assert_status(
        Status::Invalid,
        &[
            ("color", "light-dark(url(a.png), red)"),
            ("color", "color(from red srgb x y z)"),
            ("margin-trim", "block block-start"),
            ("text-underline-position", "left right"),
            ("list-style-type", "symbols()"),
        ],
    );
    // The grammar has no syntax for the commands of `shape()`.
    assert_status(
        Status::Unknown,
        &[("clip-path", "shape(from 0 0, line to 10px 10px, close)")],
    );
}

#[test]
fn an_abandoned_match_is_unknown() {
    let shadows = |count| vec!["1px 1px red"; count].join(", ");
    assert_eq!(
        value_status("box-shadow", &shadows(10), None),
        Status::Valid
    );
    assert_eq!(
        value_status("box-shadow", &shadows(3000), None),
        Status::Unknown
    );
    assert_no_errors(&[&format!(".a{{box-shadow:{}}}", shadows(3000))]);
}

#[test]
fn nested_selectors_starting_with_an_element_are_rules() {
    for selector in [
        "button:hover:not(:disabled):not([aria-busy=\"true\"])",
        "tr:nth-child(odd) td, tr:hover td, tr:focus-within td",
        "p::before",
        "&div:hover",
        "*|a:hover",
        "|a",
    ] {
        let css = format!(".a{{{selector}{{color:red}}}}");
        let declarations = rule_declarations(&css);
        assert_eq!(syntax_status(&css), Status::Valid, "{css}");
        assert_eq!(declarations.len(), 1, "{css}");
        assert_eq!(declarations[0].property, "color", "{css}");
        assert_no_errors(&[&css]);
    }
    for (css, property) in [
        (".a{*zoom:1}", "*zoom"),
        (".a{--x:hover {a:b};color:red}", "--x"),
        (".a{color:var(--x,{a});b{color:red}}", "color"),
    ] {
        assert_eq!(rule_declarations(css)[0].property, property, "{css}");
    }
}

#[test]
fn filter_takes_filter_functions_only() {
    assert_status(Status::Unknown, &[("filter", "bluur(10px)")]);
    assert_status(
        Status::Invalid,
        &[
            ("filter", "red"),
            ("filter", "blur(10%)"),
            ("filter", "none blur(1px)"),
        ],
    );
    assert_no_errors(&[
        ".a{filter:progid:DXImageTransform.Microsoft.gradient(startColorstr='#1e5799')}",
    ]);
}

#[test]
fn clamp_bounds_can_be_none() {
    assert_status(
        Status::Valid,
        &[
            ("width", "clamp(none, 10px, 20px)"),
            ("width", "clamp(1px, 50%, NONE)"),
        ],
    );
    assert_status(
        Status::Unknown,
        &[
            ("width", "clamp(none, var(--x), 10px)"),
            ("width", "round(up, var(--x), 2px)"),
        ],
    );
    assert_status(
        Status::Invalid,
        &[
            ("width", "clamp(1px, none, 2px)"),
            ("width", "clamp(1px, 2px)"),
        ],
    );
}

#[test]
fn keywords_ignore_case() {
    assert_status(
        Status::Valid,
        &[
            ("width", "ROUND(UP, 10px, 3px)"),
            ("grid-template-columns", "REPEAT(AUTO-FILL, 10px)"),
        ],
    );
}

#[test]
fn a_lone_sign_is_not_a_number() {
    assert_status(
        Status::Invalid,
        &[
            ("opacity", "+"),
            ("color", "rgb(+ + +)"),
            ("transform", "scale(-)"),
        ],
    );
    assert_status(Status::Valid, &[("opacity", "+1"), ("margin", "-1px")]);
}

#[test]
fn only_important_follows_an_exclamation_mark() {
    assert_eq!(first_status(".a{color:red!foo}"), Status::Invalid);
    assert_eq!(first_status(".a{--x:1!foo}"), Status::Invalid);
    assert_eq!(first_status(".a{color:red ! IMPORTANT}"), Status::Valid);
    assert_eq!(
        parse_declarations(".a{color:red!foo;width:1px!important}"),
        [
            ("color".to_owned(), "red!foo".to_owned()),
            ("width".to_owned(), "1px!important".to_owned()),
        ]
    );
}

#[test]
fn sums_need_white_space_on_both_sides() {
    assert_status(
        Status::Invalid,
        &[
            ("width", "calc(1px+ 2px)"),
            ("width", "calc(100%- 2px)"),
            ("width", "calc((1px)-(2px))"),
            ("width", "calc(1px + min(1px+ 2px, 3px))"),
        ],
    );
    assert_status(
        Status::Valid,
        &[
            ("width", "calc(1px + -2px)"),
            ("width", "calc(1px\n-\n2px)"),
            ("width", "calc(2*1px/3)"),
        ],
    );
    // The substitution can end with an operator.
    assert_status(Status::Unknown, &[("width", "calc(var(--x)+1px)")]);
}

#[test]
fn knows_standard_at_rules() {
    assert_no_errors(&[
        "@page{margin:1cm;color:red;@bottom-right{content:\"a\"}}",
        "@function --f(--a <length>: 1px) returns <length>{--b:2;@media (width>1px){result:1px}result:var(--a)}",
        "@custom-media --narrow (width < 30em);",
        "@custom-selector :--heading h1, h2;",
        "@container card{a{color:red}}",
        "@container card (width>1px), style(--x:1){a{color:red}}",
        "@font-face{src:url(a) format(\"woff2\") tech(variations);font-width:75% 125%;font-weight:auto}",
        "@font-feature-values Font One{@styleset{nice-style:12}font-display:swap}",
        "@position-try --a{position-area:top;margin:1px}",
    ]);
    for css in [
        "@bottom-right{content:\"a\"}",
        "@page{foo:bar}",
        "@page{@bottom-right{foo:bar}}",
        "@function --f(){color:red}",
        "@custom-media narrow true;",
        "@container 1px{a{color:red}}",
        "@styleset{nice-style:12}",
    ] {
        assert_eq!(validate_css(css).len(), 1, "{css}");
    }
}

#[test]
fn deep_nesting_is_reported() {
    let nest = |open: &str, content: &str, close: &str, depth: usize| {
        format!("{}{content}{}", open.repeat(depth), close.repeat(depth))
    };
    assert_eq!(
        value_status("width", &nest("calc(", "1px", ")", 200), None),
        Status::Valid
    );
    for depth in [300, 50_000] {
        assert_eq!(
            value_status("width", &nest("min(1px,", "1px", ")", depth), None),
            Status::Unknown
        );
        let css = nest(".a{", "color:red", "}", depth);
        assert_eq!(syntax_status(&css), Status::Unknown);
        assert_eq!(validate_css(&css)[0].message, "Nesting is too deep");
    }
}

#[test]
fn computed_custom_property_names_are_not_invalid() {
    for (property, value) in [
        ("color", "var(var(--key), var(--color-fallback))"),
        (
            "color",
            "var(ident(\"--color-\" var(--mode)), var(--color-fallback))",
        ),
        ("color", "var(attr(data-theme-prop type(<custom-ident>)))"),
        ("padding-top", "env(var(--safe-area-block-start))"),
        ("width", "calc(var(var(--key)) * 2)"),
    ] {
        assert_eq!(
            value_status(property, value, None),
            Status::Unknown,
            "{value}"
        );
    }
}
