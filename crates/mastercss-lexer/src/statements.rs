use super::{
    CssImportStatement, CssReferenceStatement, CssStatementEndReason,
    StandaloneCssDirectiveStatement, byte_to_utf16_offset, find_css_statement_end,
    scan_top_level_at_rules, utf16_to_byte_offset,
};

/// The end of the statement at-rule at `start`: past its semicolon or, as CSS ends
/// the last statement of a file, past its last token. `None` for a block at-rule.
fn css_statement_at_rule_end(source: &str, start: usize) -> Option<usize> {
    let statement_end = find_css_statement_end(source, start);
    match statement_end.reason {
        CssStatementEndReason::Semicolon => Some(statement_end.end),
        CssStatementEndReason::Block => None,
        CssStatementEndReason::Eof => super::tokenize_css_syntax(&source[start..])
            .last()
            .map(|token| start + token.bytes.end),
    }
}

pub fn find_css_import_statements(source: &str) -> Vec<CssImportStatement> {
    let mut imports = Vec::new();
    scan_top_level_at_rules(source, |start, name| {
        if name != "import" {
            return None;
        }
        let end = css_statement_at_rule_end(source, start)?;
        imports.push(CssImportStatement {
            start: byte_to_utf16_offset(source, start).unwrap_or_default(),
            end: byte_to_utf16_offset(source, end).unwrap_or_default(),
            statement: source[start..end].to_owned(),
        });
        Some(end)
    });
    imports
}

/// The URL an `@import` names, with its CSS escapes decoded.
pub fn parse_css_import_source(statement: &str) -> Option<String> {
    use super::{CssSyntaxKind as Kind, tokenize_css_syntax};
    let tokens = tokenize_css_syntax(statement);
    if !matches!(&tokens.first()?.kind, Kind::AtKeyword(name) if name.eq_ignore_ascii_case("import"))
    {
        return None;
    }
    match &tokens.get(1)?.kind {
        Kind::String(value) => Some(value.to_string()),
        Kind::Function(name) if name.eq_ignore_ascii_case("url") => {
            let close = tokens[1].close?;
            if close == 3
                && let Kind::String(value) = &tokens[2].kind
            {
                return Some(value.to_string());
            }
            let value = statement[tokens[1].bytes.end..tokens[close].bytes.start].trim();
            // Only the space that ends a hex escape can be inside an unquoted URL,
            // whose escapes read as those of a string.
            if value.is_empty() || !value.contains('\\') && value.chars().any(char::is_whitespace) {
                return None;
            }
            match tokenize_css_syntax(&format!("\"{value}\"")).as_slice() {
                [token] => match &token.kind {
                    Kind::String(value) => Some(value.to_string()),
                    _ => None,
                },
                _ => None,
            }
        }
        _ => None,
    }
}

/// Top-level `@reference "…"` statements. Each `source` is its decoded string.
pub fn find_css_reference_statements(source: &str) -> Vec<CssReferenceStatement> {
    let mut references = Vec::new();
    scan_top_level_at_rules(source, |start, name| {
        if name != "reference" {
            return None;
        }
        let end = css_statement_at_rule_end(source, start)?;
        let statement = &source[start..end];
        let tokens = super::tokenize_css_syntax(statement);
        let (_, prelude) = tokens.split_first()?;
        let prelude = match prelude {
            [prelude @ .., last] if last.kind == super::CssSyntaxKind::Delim(';') => prelude,
            _ => prelude,
        };
        if let [value] = prelude
            && let super::CssSyntaxKind::String(value) = &value.kind
        {
            references.push(CssReferenceStatement {
                start: byte_to_utf16_offset(source, start).unwrap_or_default(),
                end: byte_to_utf16_offset(source, end).unwrap_or_default(),
                statement: statement.to_owned(),
                source: value.to_string(),
            });
        }
        Some(end)
    });
    references
}

pub fn remove_css_reference_statements(source: &str) -> (String, Vec<CssReferenceStatement>) {
    let references = find_css_reference_statements(source);
    if references.is_empty() {
        return (source.to_owned(), references);
    }
    let mut output = String::with_capacity(source.len());
    let mut byte_index = 0;
    for reference in &references {
        let Some(start) = utf16_to_byte_offset(source, reference.start) else {
            continue;
        };
        let Some(end) = utf16_to_byte_offset(source, reference.end) else {
            continue;
        };
        output.push_str(&source[byte_index..start]);
        byte_index = end;
    }
    output.push_str(&source[byte_index..]);
    (output, references)
}

/// The quoted strings of a directive prelude, decoded as CSS strings (`"\\61 .html"`
/// is `a.html`). A string inside a comment is not one.
pub(crate) fn parse_quoted_strings(source: &str) -> Vec<String> {
    crate::tokenize_css_syntax(source)
        .into_iter()
        .filter_map(|token| match token.kind {
            crate::CssSyntaxKind::String(value) => Some(value.into_owned()),
            _ => None,
        })
        .collect()
}

pub(crate) fn parse_unquoted_words(source: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word = String::new();
    let mut index = 0;
    while index < source.len() {
        let character = source[index..].chars().next().unwrap_or_default();
        if matches!(character, '\'' | '"') {
            if !word.is_empty() {
                words.push(std::mem::take(&mut word));
            }
            let quote = character;
            index += quote.len_utf8();
            while index < source.len() {
                let character = source[index..].chars().next().unwrap_or_default();
                index += character.len_utf8();
                if character == '\\' {
                    index += source[index..]
                        .chars()
                        .next()
                        .map(char::len_utf8)
                        .unwrap_or_default();
                } else if character == quote {
                    break;
                }
            }
            continue;
        }
        if source[index..].starts_with("/*") {
            if !word.is_empty() {
                words.push(std::mem::take(&mut word));
            }
            index = source[index + 2..]
                .find("*/")
                .map(|offset| index + 2 + offset + 2)
                .unwrap_or(source.len());
            continue;
        }
        if character.is_ascii_alphanumeric() || matches!(character, '-' | '_') {
            word.push(character);
        } else if !word.is_empty() {
            words.push(std::mem::take(&mut word));
        }
        index += character.len_utf8();
    }
    if !word.is_empty() {
        words.push(word);
    }
    words
}

pub fn find_standalone_css_directive_statements(
    source: &str,
) -> Vec<StandaloneCssDirectiveStatement> {
    let mut statements = Vec::new();
    scan_top_level_at_rules(source, |start, name| {
        if !matches!(
            name,
            "source" | "safelist" | "blocklist" | "preserve" | "prune"
        ) {
            return None;
        }
        let end = css_statement_at_rule_end(source, start)?;
        let statement = &source[start..end];
        let tokens = super::tokenize_css_syntax(statement);
        let prelude = &statement[tokens[0].bytes.end..];
        let prelude = prelude.strip_suffix(';').unwrap_or(prelude);
        statements.push(StandaloneCssDirectiveStatement {
            start: byte_to_utf16_offset(source, start).unwrap_or_default(),
            end: byte_to_utf16_offset(source, end).unwrap_or_default(),
            at_rule_name: name.to_owned(),
            name: name.to_owned(),
            statement: statement.to_owned(),
            args: parse_quoted_strings(prelude),
            // Keywords such as `not`, `native` and `keyframes` are ASCII case-insensitive.
            modifiers: parse_unquoted_words(prelude)
                .into_iter()
                .map(|word| word.to_ascii_lowercase())
                .collect(),
        });
        Some(end)
    });
    statements
}

pub fn remove_standalone_css_directives(
    source: &str,
) -> (String, Vec<StandaloneCssDirectiveStatement>) {
    let statements = find_standalone_css_directive_statements(source);
    if statements.is_empty() {
        return (source.to_owned(), statements);
    }
    let mut output = String::with_capacity(source.len());
    let mut byte_index = 0;
    for statement in &statements {
        let Some(start) = utf16_to_byte_offset(source, statement.start) else {
            continue;
        };
        let Some(end) = utf16_to_byte_offset(source, statement.end) else {
            continue;
        };
        output.push_str(&source[byte_index..start]);
        byte_index = end;
    }
    output.push_str(&source[byte_index..]);
    (output, statements)
}

pub fn has_master_css_manifest_entrypoint(source: &str) -> bool {
    find_css_import_statements(source).iter().any(|statement| {
        parse_css_import_source(&statement.statement).as_deref() == Some("@master/css")
    })
}

#[cfg(test)]
mod statement_tests {
    use super::{
        find_css_reference_statements, find_standalone_css_directive_statements,
        has_master_css_manifest_entrypoint, parse_css_import_source, parse_quoted_strings,
        remove_standalone_css_directives,
    };

    #[test]
    fn statements_end_at_the_end_of_the_file() {
        assert!(has_master_css_manifest_entrypoint(
            "@import \"@master/css\"\n"
        ));
        let source = "/*é*/@reference \"./a.css\" /* end */ ";
        let references = find_css_reference_statements(source);
        assert_eq!(references.len(), 1);
        assert_eq!((references[0].start, references[0].end), (5, 25));
        assert_eq!(references[0].source, "./a.css");
        for (source, args, modifiers) in [
            ("@source not \"é\"", vec!["é"], vec!["not"]),
            ("@safelist 'block' ", vec!["block"], vec![]),
            ("@prune native", vec![], vec!["native"]),
            // CSS closes a string the file ends in.
            ("@source \"é", vec!["é"], vec![]),
        ] {
            let statements = find_standalone_css_directive_statements(source);
            assert_eq!(statements.len(), 1, "{source}");
            assert_eq!(statements[0].args, args, "{source}");
            assert_eq!(statements[0].modifiers, modifiers, "{source}");
            assert_eq!(remove_standalone_css_directives(source).0.trim(), "");
        }
        // A block is not a statement, wherever the file ends.
        assert!(find_standalone_css_directive_statements("@source \"a\"{").is_empty());
    }

    #[test]
    fn import_and_reference_sources_decode_escapes() {
        for (statement, expected) in [
            (r#"@import "@master\/css";"#, Some("@master/css")),
            (r#"@import "\66oo.css";"#, Some("foo.css")),
            (r#"@import url(\66 oo.css);"#, Some("foo.css")),
            (r#"@import url("a\)b.css");"#, Some("a)b.css")),
            ("@import url(a b.css);", None),
            ("@import url();", None),
            // The file ends inside the string, after a multi-byte character.
            ("@import \"é", Some("é")),
        ] {
            assert_eq!(
                parse_css_import_source(statement).as_deref(),
                expected,
                "{statement}"
            );
        }
        assert_eq!(
            find_css_reference_statements(r#"@reference "./a\20 b.css";"#)[0].source,
            "./a b.css"
        );
    }

    #[test]
    fn quoted_strings_skip_comments_and_decode_escapes() {
        assert_eq!(
            parse_quoted_strings(r#" "./src" /* "./legacy" */"#),
            ["./src"]
        );
        assert_eq!(
            parse_quoted_strings(r#" "\61 .html" 'it\'s'"#),
            ["a.html", "it's"]
        );
        assert_eq!(parse_quoted_strings(r#" "a", "b""#), ["a", "b"]);
    }
}
