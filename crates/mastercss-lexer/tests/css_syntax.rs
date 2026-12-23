use mastercss_lexer::{
    CssSyntaxKind as Kind, collect_css_syntax_statements, extract_top_level_at_rule_blocks,
    find_css_directive_ranges, find_css_import_statements, parse_css_import_source,
    remove_standalone_css_directives, tokenize_css_syntax,
};

#[test]
fn numeric_components_keep_signs_exponents_units_and_identifier_boundaries() {
    let source = r"+.5 -1 1e2 1E-2ms -.5s 2% 1\73  \31 fade - @1fade 1/**/s";
    let tokens = tokenize_css_syntax(source);
    assert_eq!(
        tokenize_css_syntax(r"1\73 \31 fade")[0].kind,
        Kind::Dimension("1", "s1fade".into())
    );
    assert_eq!(tokens[0].kind, Kind::Number("+.5"));
    assert_eq!(tokens[1].kind, Kind::Number("-1"));
    assert_eq!(tokens[2].kind, Kind::Number("1e2"));
    assert_eq!(tokens[3].kind, Kind::Dimension("1E-2", "ms".into()));
    assert_eq!(tokens[4].kind, Kind::Dimension("-.5", "s".into()));
    assert_eq!(tokens[5].kind, Kind::Percentage("2"));
    assert_eq!(tokens[6].kind, Kind::Dimension("1", "s".into()));
    assert_eq!(tokens[7].kind, Kind::Ident("1fade".into()));
    assert_eq!(tokens[8].kind, Kind::Delim('-'));
    assert_eq!(tokens[9].kind, Kind::Delim('@'));
    assert_eq!(tokens[10].kind, Kind::Dimension("1", "fade".into()));
    assert_eq!(tokens[11].kind, Kind::Number("1"));
    assert_eq!(tokens[12].kind, Kind::Ident("s".into()));
    for token in tokens {
        assert!(source.get(token.bytes).is_some());
    }
}

#[test]
fn names_and_strings_decode_css_escapes_without_merging_comment_separated_tokens() {
    let tokens = tokenize_css_syntax(r#"f\61 de "f\61 de" \31 fade anima/**/tion"#);
    let values = tokens
        .iter()
        .map(|token| match &token.kind {
            Kind::Ident(name) | Kind::String(name) => name.as_ref(),
            _ => "other",
        })
        .collect::<Vec<_>>();
    assert_eq!(values, ["fade", "fade", "1fade", "anima", "tion"]);
}

#[test]
fn balanced_components_keep_custom_values_and_feature_queries_out_of_declarations() {
    let source = r#"@supports (animation:fade){.x{--recipe:{animation:fade};background:url(";{}");animation:fade 1s}}"#;
    let tokens = tokenize_css_syntax(source);
    let statements = collect_css_syntax_statements(&tokens);
    let properties = statements
        .iter()
        .filter(|statement| statement.declaration)
        .map(|statement| match &tokens[statement.tokens.start].kind {
            Kind::Ident(name) => name.as_ref(),
            _ => unreachable!(),
        })
        .collect::<Vec<_>>();
    assert_eq!(properties, ["--recipe", "background", "animation"]);
    assert_eq!(
        statements
            .iter()
            .filter(|statement| statement.has_block)
            .count(),
        2
    );
}

#[test]
fn unicode_bytes_and_deep_blocks_do_not_recurse_on_the_call_stack() {
    let source = format!(
        "{}😀{{animation:fade}}{}",
        "@media all{".repeat(2000),
        "}".repeat(2000)
    );
    let tokens = tokenize_css_syntax(&source);
    for token in &tokens {
        assert!(source.get(token.bytes.clone()).is_some());
    }
    let statements = collect_css_syntax_statements(&tokens);
    assert_eq!(statements.iter().filter(|s| s.declaration).count(), 1);
}

#[test]
fn unquoted_urls_are_opaque() {
    for url in [
        "url(//x/*y.png)",
        "url(/a{y.png)",
        "url([.png)",
        "url(a;b)",
        "URL( a,b )",
        r"u\72l(a\)b)",
        "url(it's.png)",
        "url()",
    ] {
        let tokens = tokenize_css_syntax(url);
        assert_eq!(tokens.len(), 2, "{url}");
        assert!(
            matches!(&tokens[0].kind, Kind::Function(name) if name.eq_ignore_ascii_case("url")),
            "{url}"
        );
        assert_eq!(tokens[0].close, Some(1), "{url}");
        assert_eq!(tokens[1].bytes, url.len() - 1..url.len(), "{url}");

        let source = format!(".b{{background:{url}}}@safelist \"é\";@utility foo{{color:{url}}}");
        let (output, statements) = remove_standalone_css_directives(&source);
        assert_eq!(statements.len(), 1, "{url}");
        assert!(!output.contains("@safelist"), "{url}");
        let names = find_css_directive_ranges(&source)
            .into_iter()
            .map(|directive| directive.name)
            .collect::<Vec<_>>();
        assert_eq!(names, ["safelist", "utility"], "{url}");
        let (_, blocks) = extract_top_level_at_rule_blocks(&source, &["utility"]);
        assert_eq!(blocks[0].source, format!("@utility foo{{color:{url}}}"));
    }
    // A quoted URL and other functions keep their component tokens.
    for source in ["url( \"a\" )", "src(a)", "xurl(a)"] {
        assert_eq!(tokenize_css_syntax(source).len(), 3, "{source}");
    }
    assert_eq!(tokenize_css_syntax("url(a{}").len(), 1);
}

#[test]
fn import_urls_keep_comment_and_block_characters() {
    let source = r#"@import url(//cdn.x/*b.css);@import url(a{b;c.css) print;@import "./a.css";"#;
    let sources = find_css_import_statements(source)
        .iter()
        .map(|statement| parse_css_import_source(&statement.statement))
        .collect::<Vec<_>>();
    assert_eq!(
        sources,
        [
            Some("//cdn.x/*b.css".into()),
            Some("a{b;c.css".into()),
            Some("./a.css".into())
        ]
    );
}

#[test]
fn sass_line_comments_do_not_hide_directives() {
    let source = "// it's 😀 @theme {\n.a { b: url(//c.d) } /* // ' */\n@theme static { --a: 1px } // \"x\n\
                  @safelist 'a' // 'b'\n  'c';\n@mixin --m { // }\n  color: red;\n}";
    let directives = mastercss_lexer::find_scss_directive_ranges(source);
    let utf16 = source.encode_utf16().collect::<Vec<_>>();
    let text = |range: &mastercss_schema::SourceRange| {
        String::from_utf16(&utf16[range.start as usize..range.end as usize]).unwrap()
    };
    assert_eq!(
        directives
            .iter()
            .map(|directive| (directive.name.as_str(), text(&directive.prelude_range)))
            .collect::<Vec<_>>(),
        [
            ("theme", " static ".to_owned()),
            ("mixin", " --m ".to_owned())
        ]
    );
    assert_eq!(text(&directives[0].range), "@theme static { --a: 1px }");
    assert_eq!(
        text(&directives[1].range),
        "@mixin --m { // }\n  color: red;\n}"
    );
    // An interpolation's brace does not start a block.
    let interpolated = mastercss_lexer::find_scss_directive_ranges(
        ".😀 { @apply  a #{$x}; @apply  b @{y}; @apply  c; }",
    );
    assert_eq!(interpolated.len(), 1);
    assert_eq!(
        interpolated[0].prelude_range.end - interpolated[0].prelude_range.start,
        3
    );
    // CSS has no line comments, and a source without them is read as CSS.
    let css = "@theme { --a: 1px }";
    assert_eq!(
        mastercss_lexer::find_scss_directive_ranges(css),
        mastercss_lexer::find_css_directive_ranges(css)
    );
}
