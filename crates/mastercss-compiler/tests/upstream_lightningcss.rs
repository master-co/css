//! Lightning CSS behavior this compiler works around, pinned at the version in
//! `Cargo.lock` (1.0.0-alpha.72, the latest release when written). Each test is a
//! minimal reproduction that needs nothing but Lightning CSS and names its upstream
//! issue or fix. A failure after an upgrade means Lightning CSS changed that behavior:
//! run the tests each one names, then remove the workaround it names, or update
//! this file if the new behavior still needs it.
use lightningcss::stylesheet::{ParserOptions, PrinterOptions, StyleSheet};

/// Parses with the compiler's default options and prints minified.
fn print(source: &str) -> Result<String, String> {
    StyleSheet::parse(source, ParserOptions::default())
        .map_err(|error| error.to_string())?
        .to_css(PrinterOptions {
            minify: true,
            ..PrinterOptions::default()
        })
        .map(|result| result.code)
        .map_err(|error| error.to_string())
}

/// Ratio math folds into a bare number. `calc(-1)` is a valid ratio that clamps to
/// 0, while a literal `-1` is outside `<ratio>`, so engines drop the whole query.
/// Workaround: the ratio prelude protection in `src/protected_syntax.rs`, covered
/// by `native_query_preludes` and the runtime e2e `native-ratio-queries`.
/// Upstream `master` already clamps the math to `0` (parcel-bundler/lightningcss#1329,
/// unreleased as of 1.33.0), but Chromium 156 and WebKit 27.2 do not match
/// `(aspect-ratio > calc(-1))` the way they match `(aspect-ratio > 0)`, so keep the
/// protection after upgrading. That release also rejects a literal `(aspect-ratio > -1)`,
/// which engines evaluate as false, so check the runtime e2e control too.
#[test]
fn ratio_math_folds_into_a_number_outside_ratio_range() {
    assert_eq!(
        print("@media (aspect-ratio > calc(-1)) { a { color: red } }").unwrap(),
        "@media (aspect-ratio>-1){a{color:red}}"
    );
    assert_eq!(
        print("@media (min-aspect-ratio: calc(-1)/2) { a { color: red } }").unwrap(),
        "@media (aspect-ratio>=-1/2){a{color:red}}"
    );
    // Positive math folds without changing meaning, so it is not protected.
    assert_eq!(
        print("@media (aspect-ratio > calc(1)) { a { color: red } }").unwrap(),
        "@media (aspect-ratio>1){a{color:red}}"
    );
}

/// `@container` accepts a comma-separated list of queries; Lightning CSS parses one
/// (parcel-bundler/lightningcss#1210).
/// Workaround: the container list protection in `src/protected_syntax.rs` and the
/// per-item expansion in `src/custom_container.rs`, covered by
/// `native_query_preludes` and the runtime e2e `native-container-lists`.
#[test]
fn container_query_lists_do_not_parse() {
    for (source, column) in [
        (
            "@container (width >= 40rem), (width >= 60rem) { a { color: red } }",
            28,
        ),
        (
            "@container card (width >= 40rem), style(--large: true) { a { color: red } }",
            33,
        ),
    ] {
        assert_eq!(
            print(source),
            Err(format!("Unexpected token Comma at :0:{column}")),
            "{source}"
        );
    }
}

/// `var()` and `env()` take a function that computes the name; Lightning CSS
/// requires the name itself (parcel-bundler/lightningcss#1442). Workaround: the name protection in
/// `src/protected_syntax.rs`, covered by `native_dynamic_names` and the runtime e2e
/// `native-dynamic-names`.
#[test]
fn computed_variable_names_do_not_parse() {
    for (source, function, column) in [
        (
            r#"a { color: var(ident("--color-" var(--mode))) }"#,
            "ident",
            16,
        ),
        ("a { color: var(var(--key), red) }", "var", 16),
        (
            "a { color: var(attr(data-x type(<custom-ident>))) }",
            "attr",
            16,
        ),
        ("a { padding-top: env(var(--safe)) }", "var", 22),
        (r#"a { --x: var(ident("--a")) }"#, "ident", 14),
    ] {
        assert_eq!(
            print(source),
            Err(format!(
                "Unexpected token Function(\"{function}\") at :0:{column}"
            )),
            "{source}"
        );
    }
}

/// A lone `left` prints as the length `0`, in both printers, so the computed
/// value becomes `0px` where `left` computes to `0%`. Both place the image at the same offset; only
/// the serialized computed value differs, and `top` and `object-position` keep
/// their keywords. Not worked around: `native_color_values` expects the printed
/// `0`, and the runtime e2e `color-values` compares positions with zero units
/// removed. Upstream, `HorizontalPositionKeyword::Left` converts to
/// `LengthPercentage::zero()` instead of `0%`; `top` after another side and zero
/// percentages such as `0% 0%` print as `0` too (parcel-bundler/lightningcss#1443).
#[test]
fn left_position_prints_as_a_zero_length() {
    for (source, printed) in [
        (
            "a { background-position: left }",
            "a{background-position:0}",
        ),
        (
            "a { background-position: left, center, right }",
            "a{background-position:0,50%,100%}",
        ),
        ("a { mask-position: left }", "a{mask-position:0}"),
        (
            "a { background-position: top }",
            "a{background-position:top}",
        ),
        ("a { object-position: left }", "a{object-position:left}"),
    ] {
        assert_eq!(print(source).unwrap(), printed, "{source}");
    }
}
