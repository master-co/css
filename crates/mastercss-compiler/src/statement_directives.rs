use mastercss_lexer::{CssSyntaxKind as Kind, collect_css_syntax_statements, tokenize_css_syntax};
use mastercss_schema::{CssDirectiveNotice, ErrorCode};

use crate::source_index::SourceIndex;

/// Warnings for the statement directives compilation ignores: nested in a rule, with
/// a block, or with a prelude that is not the directive's.
pub(crate) fn ignored_notices(source: &str, filename: &str) -> Vec<CssDirectiveNotice> {
    let tokens = tokenize_css_syntax(source);
    let form = |token: &Kind<'_>| {
        let Kind::AtKeyword(name) = token else {
            return None;
        };
        let name = name.to_ascii_lowercase();
        let form = match name.as_str() {
            "source" => "one or more quoted globs, all after one `not` to exclude them",
            "safelist" => "one or more quoted class lists",
            "blocklist" => "one or more quoted classes or patterns",
            "prune" | "preserve" => "`native`",
            "reference" => "one quoted stylesheet path",
            _ => return None,
        };
        Some((name, form))
    };
    if !tokens.iter().any(|token| form(&token.kind).is_some()) {
        return Vec::new();
    }
    let index = SourceIndex::new(source);
    let mut notices = Vec::new();
    for statement in collect_css_syntax_statements(&tokens) {
        let Some(([first, prelude @ ..], (name, form))) = tokens
            .get(statement.tokens.clone())
            .and_then(|statement| Some((statement, form(&statement.first()?.kind)?)))
        else {
            continue;
        };
        let word = |token: &Kind<'_>, word: &str| matches!(token, Kind::Ident(name) if name.eq_ignore_ascii_case(word));
        let strings = match (name.as_str(), prelude) {
            ("source", [modifier, strings @ ..]) if word(&modifier.kind, "not") => strings,
            ("safelist", [modifier, strings @ ..]) if word(&modifier.kind, "keyframes") => strings,
            _ => prelude,
        };
        let valid = match (name.as_str(), prelude) {
            ("prune" | "preserve", [mode]) => word(&mode.kind, "native"),
            ("prune" | "preserve", _) => false,
            ("reference", [path]) => matches!(path.kind, Kind::String(_)),
            ("reference", _) => false,
            _ => {
                !strings.is_empty()
                    && strings
                        .iter()
                        .all(|token| matches!(token.kind, Kind::String(_)))
            }
        };
        let problem = if statement.parent.is_some() {
            "has no effect inside a rule; write it at the top level of the stylesheet".to_owned()
        } else if statement.has_block {
            "has no effect with a block; end it with a semicolon".to_owned()
        } else if !valid {
            format!("takes {form}")
        } else {
            continue;
        };
        let end = prelude.last().unwrap_or(first).bytes.end;
        notices.push(CssDirectiveNotice {
            code: ErrorCode::CssDirectiveError,
            message: format!("@{name} {problem}"),
            source: index.reference(filename, first.bytes.start, end),
        });
    }
    notices.sort_by_key(|notice| notice.source.as_ref().map(|source| source.range.start));
    notices
}
