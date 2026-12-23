use super::css_syntax::skip_name_or_url;
use super::{
    CssDirectiveRange, CssQuotedStringRange, SourceRange, byte_to_utf16_offset,
    utf16_to_byte_offset,
};

pub fn is_keyframe_safelist(source: &str) -> bool {
    let tokens = super::tokenize_css_syntax(source);
    matches!(tokens.first().map(|token| &token.kind), Some(super::CssSyntaxKind::AtKeyword(name)) if name.eq_ignore_ascii_case("safelist"))
        && matches!(tokens.get(1).map(|token| &token.kind), Some(super::CssSyntaxKind::Ident(name)) if name.eq_ignore_ascii_case("keyframes"))
}

/// The at-rules Master CSS reads in a stylesheet, lowercase.
pub const MASTER_CSS_DIRECTIVE_NAMES: &[&str] = &[
    "source",
    "safelist",
    "blocklist",
    "preserve",
    "prune",
    "reference",
    "theme",
    "mixin",
    "utility",
    "apply",
    "custom-media",
    "custom-container",
    "contents",
];

pub fn find_css_directive_ranges(source: &str) -> Vec<CssDirectiveRange> {
    use super::{CssSyntaxKind as Kind, collect_css_syntax_statements, tokenize_css_syntax};
    const NAMES: &[&str] = MASTER_CSS_DIRECTIVE_NAMES;
    let tokens = tokenize_css_syntax(source);
    let units = |byte| byte_to_utf16_offset(source, byte).unwrap_or_default();
    let mut ranges: Vec<_> = collect_css_syntax_statements(&tokens)
        .into_iter()
        .filter_map(|statement| {
            let first = tokens.get(statement.tokens.start)?;
            let Kind::AtKeyword(name) = &first.kind else {
                return None;
            };
            let name = name.to_ascii_lowercase();
            if !NAMES.contains(&name.as_str()) {
                return None;
            }
            let delimiter = tokens.get(statement.tokens.end);
            let prelude_end = delimiter.map_or(source.len(), |token| token.bytes.start);
            let end = delimiter.map_or(source.len(), |token| {
                token
                    .close
                    .map_or(token.bytes.end, |close| tokens[close].bytes.end)
            });
            Some(CssDirectiveRange {
                name,
                range: SourceRange {
                    start: units(first.bytes.start),
                    end: units(end),
                },
                prelude_range: SourceRange {
                    start: units(first.bytes.end),
                    end: units(prelude_end),
                },
                block_range: statement.has_block.then(|| SourceRange {
                    start: units(prelude_end),
                    end: units(end),
                }),
                quoted_string_ranges: find_css_quoted_string_ranges(
                    source,
                    first.bytes.end,
                    prelude_end,
                ),
            })
        })
        .collect();
    ranges.sort_by_key(|range| range.range.start);
    ranges
}

/// A Sass or Less source without its `//` comments, which CSS does not have.
pub struct CssWithoutLineComments<'a> {
    pub text: std::borrow::Cow<'a, str>,
    comments: Vec<LineComment>,
}

/// Where a comment was in the text, and the length of the comments up to it, both in
/// bytes and in UTF-16 units.
struct LineComment {
    start: (usize, u32),
    removed: (usize, u32),
}

impl<'a> From<&'a str> for CssWithoutLineComments<'a> {
    /// A style sheet that has no such comments.
    fn from(source: &'a str) -> Self {
        Self {
            text: source.into(),
            comments: Vec::new(),
        }
    }
}

impl CssWithoutLineComments<'_> {
    /// The source offset of a byte offset in the text. Where a comment was, the end of
    /// a range is before it and the start of one after it.
    #[must_use]
    pub fn byte_offset(&self, offset: usize, end: bool) -> usize {
        offset
            + self
                .last_before(|comment| comment.start.0 < offset + usize::from(!end))
                .map_or(0, |comment| comment.removed.0)
    }

    /// The source range of a UTF-16 range in the text.
    #[must_use]
    pub fn utf16_range(&self, range: &SourceRange) -> SourceRange {
        let offset = |offset: u32, end: bool| {
            offset
                + self
                    .last_before(|comment| comment.start.1 < offset + u32::from(!end))
                    .map_or(0, |comment| comment.removed.1)
        };
        SourceRange {
            start: offset(range.start, false),
            end: offset(range.end, true),
        }
    }

    fn last_before(&self, before: impl Fn(&LineComment) -> bool) -> Option<&LineComment> {
        self.comments[..self.comments.partition_point(before)].last()
    }
}

pub fn remove_css_line_comments(source: &str) -> CssWithoutLineComments<'_> {
    let mut text = String::new();
    let mut comments: Vec<LineComment> = Vec::new();
    let mut utf16_length = 0;
    let mut copied = 0;
    let mut index = 0;
    while let Some(character) = source[index..].chars().next() {
        let rest = &source[index..];
        if let Some(end) = skip_name_or_url(source, index) {
            index = end;
        } else if let Some(comment) = rest.strip_prefix("/*") {
            index = comment
                .find("*/")
                .map_or(source.len(), |end| index + end + 4);
        } else if rest.starts_with("//") {
            let end = rest
                .find(['\n', '\r', '\u{c}'])
                .map_or(source.len(), |end| index + end);
            text.push_str(&source[copied..index]);
            utf16_length += super::utf16_len(&source[copied..index]);
            let removed = comments.last().map_or((0, 0), |comment| comment.removed);
            comments.push(LineComment {
                start: (text.len(), utf16_length),
                removed: (
                    removed.0 + end - index,
                    removed.1 + super::utf16_len(&source[index..end]),
                ),
            });
            copied = end;
            index = end;
        } else if matches!(character, '\'' | '"') {
            index += 1;
            while let Some(next) = source[index..].chars().next() {
                index += next.len_utf8();
                if next == '\\' {
                    index += source[index..].chars().next().map_or(0, char::len_utf8);
                } else if next == character || matches!(next, '\n' | '\r') {
                    break;
                }
            }
        } else {
            index += character.len_utf8();
        }
    }
    if comments.is_empty() {
        return source.into();
    }
    text.push_str(&source[copied..]);
    CssWithoutLineComments {
        text: text.into(),
        comments,
    }
}

/// The directives of a Sass or Less source. A directive with a `//` comment or an
/// interpolation, `#{…}` or `@{…}`, in its prelude is left out: its text is not CSS.
pub fn find_scss_directive_ranges(source: &str) -> Vec<CssDirectiveRange> {
    let css = remove_css_line_comments(source);
    let length = |range: &SourceRange| range.end - range.start;
    find_css_directive_ranges(&css.text)
        .into_iter()
        .filter(|directive| {
            // The brace of an interpolation reads as the start of the directive's block.
            directive.block_range.is_none()
                || utf16_to_byte_offset(&css.text, directive.prelude_range.end)
                    .is_none_or(|end| !css.text[..end].ends_with(['#', '@']))
        })
        .filter_map(|directive| {
            let prelude_range = css.utf16_range(&directive.prelude_range);
            (length(&prelude_range) == length(&directive.prelude_range)).then(|| {
                CssDirectiveRange {
                    range: css.utf16_range(&directive.range),
                    name: directive.name,
                    prelude_range,
                    block_range: directive
                        .block_range
                        .as_ref()
                        .map(|range| css.utf16_range(range)),
                    quoted_string_ranges: directive
                        .quoted_string_ranges
                        .iter()
                        .map(|quoted| CssQuotedStringRange {
                            range: css.utf16_range(&quoted.range),
                            content_range: css.utf16_range(&quoted.content_range),
                        })
                        .collect(),
                }
            })
        })
        .collect()
}

pub(crate) fn find_css_quoted_string_ranges(
    source: &str,
    start: usize,
    end: usize,
) -> Vec<CssQuotedStringRange> {
    let mut ranges = Vec::new();
    let mut index = start;
    let mut comment = false;
    while index < end {
        let character = source[index..].chars().next().unwrap_or_default();
        let next_index = index + character.len_utf8();
        let next = source[next_index..].chars().next();
        if comment {
            if character == '*' && next == Some('/') {
                comment = false;
                index = next_index + 1;
            } else {
                index = next_index;
            }
            continue;
        }
        if character == '/' && next == Some('*') {
            comment = true;
            index = next_index + 1;
            continue;
        }
        if let Some(end) = skip_name_or_url(source, index) {
            index = end;
            continue;
        }
        if !matches!(character, '\'' | '"') {
            index = next_index;
            continue;
        }
        let quote = character;
        let content_start = next_index;
        let mut close = content_start;
        while close < end {
            let value = source[close..].chars().next().unwrap_or_default();
            let value_end = close + value.len_utf8();
            if value == '\\' {
                close = source[value_end..]
                    .chars()
                    .next()
                    .map_or(value_end, |escaped| value_end + escaped.len_utf8());
            } else if value == quote {
                break;
            } else {
                close = value_end;
            }
        }
        let range_end = if close < end {
            close + quote.len_utf8()
        } else {
            end
        };
        ranges.push(CssQuotedStringRange {
            range: SourceRange {
                start: byte_to_utf16_offset(source, index).unwrap_or_default(),
                end: byte_to_utf16_offset(source, range_end).unwrap_or_default(),
            },
            content_range: SourceRange {
                start: byte_to_utf16_offset(source, content_start).unwrap_or_default(),
                end: byte_to_utf16_offset(source, close.min(end)).unwrap_or_default(),
            },
        });
        index = range_end;
    }
    ranges
}

/// The typed safelist has name semantics and must never enter a class parser.
pub fn keyframe_safelist_diagnostics(source: &str) -> Vec<mastercss_schema::Diagnostic> {
    use crate::{CssSyntaxKind as Kind, collect_css_syntax_statements, tokenize_css_syntax};
    let tokens = tokenize_css_syntax(source);
    let mut diagnostics = Vec::new();
    for statement in collect_css_syntax_statements(&tokens) {
        let slice = &tokens[statement.tokens.clone()];
        if !matches!(slice.first().map(|token| &token.kind), Some(Kind::AtKeyword(name)) if name.eq_ignore_ascii_case("safelist"))
            || !matches!(slice.get(1).map(|token| &token.kind), Some(Kind::Ident(_)))
        {
            continue;
        }
        let valid = statement.parent.is_none()
            && !statement.has_block
            && matches!(&slice[1].kind, Kind::Ident(name) if name.eq_ignore_ascii_case("keyframes"))
            && slice.len() > 2
            && slice[2..]
                .iter()
                .all(|token| matches!(&token.kind, Kind::String(value) if !value.is_empty()))
            && tokens
                .get(statement.tokens.end)
                .is_some_and(|token| token.kind == Kind::Delim(';'));
        if !valid {
            diagnostics.push(mastercss_schema::Diagnostic {
                code: mastercss_schema::ErrorCode::CssDirectiveError,
                phase: mastercss_schema::DiagnosticPhase::Compiler,
                severity: mastercss_schema::DiagnosticSeverity::Error,
                message: "Use a top-level @safelist keyframes followed by one or more quoted complete names and a semicolon".into(),
                source: None,
                range: Some(SourceRange { start: byte_to_utf16_offset(source, slice[0].bytes.start).unwrap(), end: byte_to_utf16_offset(source, slice.last().unwrap().bytes.end).unwrap() }),
                notes: Vec::new(),
            });
        }
    }
    diagnostics
}
