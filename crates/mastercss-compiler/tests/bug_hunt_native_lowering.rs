//! Lowering native rules that apply mixins: selector lists, nesting, group
//! rules, keyframe positions and directive spelling.
use mastercss_compiler::{
    CompileCssDirectivesResult, CompileNativeCssOptions, LowerCssDirectivesOptions,
    LowerCssDirectivesRequest, analyze_standalone_directives, compile_css_directives,
    lower_css_directives_request,
};

fn compile(source: &str) -> Result<String, mastercss_compiler::CompilerError> {
    let parsed = compile_css_directives(source, &CompileNativeCssOptions::default())?;
    let result = lower_css_directives_request(
        &LowerCssDirectivesRequest {
            definition_sources: parsed.definition_sources,
            native_output: parsed.native_output,
            manifest_input: parsed.manifest_input,
            style_definitions: parsed.style_definitions.unwrap_or_default(),
            warnings: parsed.warnings,
        },
        &LowerCssDirectivesOptions::default(),
    )?;
    Ok(result.css.unwrap_or(result.generated_css))
}

fn css(source: &str) -> String {
    compile(source).unwrap_or_else(|error| panic!("{source}: {error}"))
}

const SHEET: &str = "@mixin --sheet{background:red;} ";

#[test]
fn a_mixin_applied_to_a_selector_list_keeps_the_list() {
    // A pseudo-element cannot sit in `:is()`, which would drop the whole rule.
    let output = css(&format!(
        "{SHEET}.a::before,.b::before{{content:'';@apply --sheet;color:blue}}"
    ));
    assert_eq!(
        output,
        ".a:before,.b:before{content:\"\";background:red;color:#00f}"
    );
    // `:is()` would also give `.a` the id's specificity.
    assert_eq!(
        css(&format!("{SHEET}.a,#b{{@apply --sheet}}")),
        ".a,#b{background:red}"
    );
    let nested = css("@mixin --m{&:hover{color:red}} .a::before,.b::before{@apply --m}");
    assert_eq!(nested, ".a:before:hover,.b:before:hover{color:red}");
}

#[test]
fn nesting_flattens_as_css_nesting_reads_it() {
    for (source, expected) in [
        // Every `&` takes every branch.
        (
            ".a,.b{@apply --sheet;& + &{color:blue}}",
            ".a+.a,.a+.b,.b+.a,.b+.b{color:#00f}",
        ),
        // `:not()` does not distribute: the list stays in it.
        (
            ".a,.b{@apply --sheet;:not(&)>p{color:blue}}",
            ":not(:is(.a,.b))>p{color:#00f}",
        ),
        // A type selector after `&` leads its compound.
        (
            ".foo{@apply --sheet;&div{color:blue}}",
            "div.foo{color:#00f}",
        ),
        // A type selector parent after a compound part stays in `:is()`.
        (
            "div{@apply --sheet;.x&{color:blue}}",
            ".x:is(div){color:#00f}",
        ),
        // A complex parent away from the start keeps its meaning.
        (
            ".list .item{@apply --sheet;& + &{color:blue}}",
            ".list .item+:is(.list .item){color:#00f}",
        ),
        (
            ".list .item{@apply --sheet;.x &{color:blue}}",
            ".x :is(.list .item){color:#00f}",
        ),
        (
            ".list .item{@apply --sheet;&:hover{color:blue}}",
            ".list .item:hover{color:#00f}",
        ),
    ] {
        let output = css(&format!("{SHEET}{source}"));
        assert!(output.ends_with(expected), "{source}\n{output}");
    }
    assert_eq!(
        css("@mixin --n{&div{color:red}} .foo{@apply --n}"),
        "div.foo{color:red}"
    );
}

#[test]
fn scoped_and_nested_group_rules_lower() {
    assert_eq!(
        css(&format!(
            "{SHEET}@scope (.card) to (.x){{.a,.b::before{{@apply --sheet}}}}"
        )),
        "@scope (.card) to (.x) {\n  .a,.b:before{background:red}\n}"
    );
    assert_eq!(
        css(&format!(
            "{SHEET}.card,.panel{{@scope (.x){{@apply --sheet;.z{{color:blue}}}}}}"
        )),
        "@scope (.card .x,.panel .x){:where(:scope){background:red}}@scope (.card .x,.panel .x){:where(:scope) .z{color:#00f}}"
    );
    assert_eq!(
        css(&format!("{SHEET}.a{{@nest .b &{{@apply --sheet}}}}")),
        ".b .a{background:red}"
    );
    assert!(
        mastercss_compiler::has_local_style_directives("@scope (.a){.b{@apply --x}}", "/a.css")
            .unwrap()
    );
}

#[test]
fn apply_outside_a_style_rule_is_a_ranged_error() {
    for (source, message) in [
        (
            "@font-face{@apply --sheet}",
            "@apply cannot be used inside @font-face",
        ),
        (
            "@page{@apply --sheet}",
            "@apply cannot be used inside @page",
        ),
        (
            "@media print{@apply --sheet}",
            "@apply requires a style rule",
        ),
    ] {
        let source = format!("{SHEET}{source}");
        let error = compile(&source).unwrap_err();
        assert_eq!(error.to_string(), message, "{source}");
        let range = error.diagnostic().range.unwrap();
        assert_eq!(
            &source[range.start as usize..range.end as usize],
            "@apply",
            "{source}"
        );
    }
    // A container that is not lowered reports it instead of printing an opaque error.
    let error = compile(&format!(
        "{SHEET}@-moz-document url-prefix(){{.a{{@apply --sheet}}}}"
    ))
    .unwrap_err();
    assert!(
        error
            .to_string()
            .starts_with("@apply is only lowered inside"),
        "{error}"
    );
}

#[test]
fn parse_errors_count_lines_from_one_and_carry_a_range() {
    let error = compile(".a{color:red}\n.b{{}").unwrap_err();
    assert!(error.to_string().contains("master.css:2:"), "{error}");
    assert!(error.diagnostic().range.is_some());
}

#[test]
fn anonymous_layers_stay_one_layer_each() {
    assert_eq!(
        css(&format!(
            "{SHEET}.card{{@apply --sheet;@layer{{&:hover{{color:blue}} color:green}}}}"
        )),
        ".card{background:red}@layer{.card:hover{color:#00f}.card{color:green}}"
    );
    assert_eq!(
        css(&format!(
            "{SHEET}.card{{@apply --sheet;@layer{{color:red!important}}@layer{{color:blue!important}}}}"
        )),
        ".card{background:red}@layer{.card{color:red !important}}@layer{.card{color:#00f !important}}"
    );
}

#[test]
fn keyframes_keep_their_text_after_blanked_directives_and_any_line_break() {
    for source in [
        "@reference \"./😀.css\";@keyframes spin{to{opacity:0}} .a{color:red}",
        "@source \"./😀😀/**\";@keyframes spin{to{opacity:0}}",
        ".a{color:red}\r@keyframes spin{to{opacity:0}}",
        ".a{color:red}\u{c}@keyframes spin{to{opacity:0}}",
        ".a{color:red}\r\n@keyframes spin{to{opacity:0}}",
    ] {
        let output = css(source);
        assert!(
            output.contains("@keyframes spin{to{opacity:0}}"),
            "{source:?}\n{output}"
        );
        assert_eq!(
            output.matches(".a").count(),
            usize::from(source.contains(".a")),
            "{output}"
        );
    }
}

#[test]
fn mixin_bodies_read_css_spelling() {
    // At-rule names are case-insensitive; the condition is written in lowercase.
    assert_eq!(
        css("@mixin --n{@MEDIA (width>1px){color:red}} .a{@apply --n}"),
        "@media (width>1px){.a{color:red}}"
    );
    assert_eq!(
        css("@mixin --m{color:blue} @mixin --n{@APPLY --m;} .a{@apply --n}"),
        ".a{color:blue}"
    );
    // Custom properties keep their escapes.
    assert_eq!(
        css(r"@mixin --n{--gap-1\.5:6px} .a{@apply --n}"),
        r".a{--gap-1\.5:6px}"
    );
    // Only a parameter cannot be substituted into a prelude; native var() stays.
    assert_eq!(
        css("@mixin --n{@supports (color: var(--probe)){color:red}} .a{@apply --n}"),
        "@supports (color: var(--probe)){.a{color:red}}"
    );
    assert!(
        compile("@mixin --n(--x){@supports (color: var(--x)){color:red}} .a{@apply --n(red)}")
            .is_err()
    );
    // A query right after the at-rule name still resolves custom media.
    assert_eq!(
        css(
            "@custom-media --wide (width>=40rem); @mixin --n{@media(--wide){color:red}} .a{@apply --n}"
        ),
        "@media (width>=40rem){.a{color:red}}"
    );
}

#[test]
fn directive_keywords_are_case_insensitive() {
    assert!(
        analyze_standalone_directives("@prune NATIVE;")
            .extraction_policy
            .prune_native
    );
    assert!(
        analyze_standalone_directives("@preserve Native;")
            .extraction_policy
            .preserve_native
    );
    let keyframes =
        analyze_standalone_directives("@safelist KEYFRAMES \"fade\";").extraction_policy;
    assert_eq!(keyframes.safelist_keyframes, ["fade"]);
    assert!(keyframes.safelist.is_empty());
    // Class lists separate on ASCII whitespace; other spaces belong to a class.
    let spaces = analyze_standalone_directives(
        "@safelist \"(content:'a\u{a0}b')\t.x\u{3000}y\"; @blocklist \"a\u{2003}b\tc\";",
    )
    .extraction_policy;
    assert_eq!(spaces.safelist, ["(content:'a\u{a0}b')", ".x\u{3000}y"]);
    assert_eq!(spaces.blocklist.len(), 2);
    let sources =
        analyze_standalone_directives("@source NOT \"./dist\"; @source \"./src\" /* \"./old\" */;")
            .extraction_policy;
    assert_eq!(sources.exclude, ["./dist"]);
    assert_eq!(sources.include, ["./src"]);
    assert!(compile("@theme INLINE{--color-x:red}").is_ok());
    assert!(mastercss_lexer::is_keyframe_safelist(
        "@SAFELIST keyframes \"fade\";"
    ));
}

fn compile_native(source: &str, classes: Option<&[&str]>) -> CompileCssDirectivesResult {
    compile_css_directives(
        source,
        &CompileNativeCssOptions {
            prune_native_css: classes.is_some(),
            classes: classes.map(|classes| classes.iter().map(|&class| class.into()).collect()),
            ..Default::default()
        },
    )
    .unwrap()
}

/// `:scope` names the scoping root, so it is not looked for inside that root.
#[test]
fn scope_selectors_in_a_nested_scope_select_the_root() {
    for (rule, managed, native) in [
        (":scope", ":scope", ":scope"),
        (":scope .z", ":scope .z", ":scope .z"),
        (":scope,.z", ":scope,:where(:scope) .z", ":scope, & .z"),
        (
            ".z:not(:scope)>.y",
            ".z:not(:scope)>.y",
            ".z:not(:scope) > .y",
        ),
        // An authored `&`, or a selector that names no `:scope`, stays relative.
        ("& :scope", ":where(:scope) :scope", "& :scope"),
        (".z", ":where(:scope) .z", "& .z"),
        (
            "[a=\":scope\"]",
            ":where(:scope) [a=\\:scope]",
            "& [a=\":scope\"]",
        ),
    ] {
        let output = css(&format!(
            "{SHEET}.a{{@scope(.b){{{rule}{{@apply --sheet}}}}}}"
        ));
        assert_eq!(
            output,
            format!("@scope (.a .b){{{managed}{{background:red}}}}"),
            "{rule}"
        );
        for source in [
            format!(".a{{@scope(.b){{{rule}{{color:red}}}}}}"),
            format!(".a{{@scope(.b){{@media print{{{rule}{{color:red}}}}}}}}"),
        ] {
            let result = compile_native(&source, None);
            assert!(
                result.native_css.contains(&format!(" {native} {{")),
                "{rule}\n{}",
                result.native_css
            );
            let again = mastercss_compiler::compile_native_css(&source, &Default::default());
            assert_eq!(again.unwrap().css, result.native_css, "{rule}");
        }
    }
    // Only the rules directly in the block are relative to the root.
    let nested = compile_native(".a{@scope(.b){.c{:scope{color:red}}}}", None);
    assert!(
        nested.native_css.contains("& :scope"),
        "{}",
        nested.native_css
    );
}

/// The first block of a named layer sets its order, whatever pruning leaves in it.
#[test]
fn pruning_keeps_the_order_of_named_layers() {
    let compact = |source: &str| {
        compile_native(source, Some(&["x"]))
            .native_css
            .split_whitespace()
            .collect::<String>()
            .replace(";}", "}")
    };
    for (source, expected) in [
        (
            "@layer a{.y{color:red}}@layer b{.x{color:red}}@layer a{.x{color:red}}",
            "@layera{}@layerb{.x{color:red}}@layera{.x{color:red}}",
        ),
        (
            "@media print{@layer a{.y{color:red}}}.x{color:red}",
            "@mediaprint{@layera{}}.x{color:red}",
        ),
        ("@layer a{@layer b{.y{color:red}}}", "@layera{@layerb{}}"),
        ("@layer a{}", "@layera{}"),
        ("@layer a{@keyframes k{to{color:red}}}", "@layera{}"),
        ("@layer{.y{color:red}}@media print{.y{color:red}}", ""),
    ] {
        assert_eq!(compact(source), expected, "{source}");
    }
}

#[test]
fn native_class_names_include_those_in_selector_arguments() {
    let result = compile_native(
        ":where(.a) :is(.b,p .c),article:not(.d):has(>.e),:nth-child(2 of .f),:host(.g){color:red}::slotted(.h),:-webkit-any(.i,.a){color:red}@scope(:is(.j)){.k{color:red}}",
        None,
    );
    let mut names = result.native_class_names;
    names.sort();
    assert_eq!(
        names,
        ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"]
    );
}
