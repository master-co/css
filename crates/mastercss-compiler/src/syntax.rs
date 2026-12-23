use std::borrow::Cow;

use super::{
    CompilerError, ErrorCode, PrinterError, PrinterOptions, Property, SourceRange, ToCss,
    byte_to_utf16_offset,
};

/// `source` with its byte order mark, which CSS decoding drops, as a space: the
/// tokenizer reads the mark as an identifier, and every UTF-16 position stays.
pub(crate) fn blank_byte_order_mark(source: &str) -> Cow<'_, str> {
    match source.strip_prefix('\u{feff}') {
        Some(rest) => format!(" {rest}").into(),
        None => source.into(),
    }
}

/// What closes the comment, string, blocks and statement `source` ends inside. CSS
/// closes them where a file ends, but not where more CSS follows it.
pub(crate) fn unclosed_syntax(source: &str) -> String {
    use mastercss_lexer::{CssSyntaxKind as Kind, tokenize_css_syntax};
    let tokens = tokenize_css_syntax(source);
    let Some(last) = tokens.last() else {
        return if ends_inside_comment(source) {
            "*/".into()
        } else {
            String::new()
        };
    };
    let mut output = String::new();
    if ends_inside_comment(&source[last.bytes.end..]) {
        output.push_str("*/");
    } else if (source.len() - source.trim_end_matches('\\').len()) % 2 == 1 {
        // The final backslash would escape what follows; a line break ends it.
        output.push('\n');
    }
    if matches!(last.kind, Kind::String(_)) {
        let text = &source[last.bytes.clone()];
        // An open string goes on through text added to it.
        if tokenize_css_syntax(&format!("{text} x")).len() == 1 {
            output.push_str(&text[..1]);
        }
    }
    for token in tokens.iter().rev().filter(|token| token.close.is_none()) {
        match token.kind {
            Kind::Function(_) | Kind::Delim('(') => output.push(')'),
            Kind::Delim('[') => output.push(']'),
            Kind::Delim('{') => output.push('}'),
            _ => {}
        }
    }
    let statements = mastercss_lexer::collect_css_syntax_statements(&tokens);
    if let Some(statement) = statements
        .iter()
        .rfind(|statement| statement.parent.is_none())
        && !statement.has_block
        && statement.tokens.end == tokens.len()
        && matches!(tokens[statement.tokens.start].kind, Kind::AtKeyword(_))
    {
        output.push(';');
    }
    output
}

/// Whether `source`, which holds only whitespace and comments, leaves one open.
fn ends_inside_comment(source: &str) -> bool {
    let mut rest = source;
    while let Some(start) = rest.find("/*") {
        match rest[start + 2..].find("*/") {
            Some(end) => rest = &rest[start + 2 + end + 2..],
            None => return true,
        }
    }
    false
}

pub(crate) fn directive_range(source: &str, byte_offset: usize) -> Option<SourceRange> {
    let token = mastercss_lexer::tokenize_css_syntax(source)
        .into_iter()
        .filter(|token| matches!(token.kind, mastercss_lexer::CssSyntaxKind::AtKeyword(_)))
        .min_by_key(|token| token.bytes.start.abs_diff(byte_offset))?;
    Some(SourceRange {
        start: byte_to_utf16_offset(source, token.bytes.start)?,
        end: byte_to_utf16_offset(source, token.bytes.end)?,
    })
}

pub(crate) fn directive_error(
    source: &str,
    filename: &str,
    start_byte: usize,
    message: impl Into<String>,
) -> CompilerError {
    CompilerError::Directive {
        message: message.into(),
        filename: filename.to_owned(),
        range: directive_range(source, start_byte),
    }
}

pub(crate) fn ranged_directive_diagnostic(
    source: &str,
    filename: &str,
    start_byte: usize,
    end_byte: usize,
    code: ErrorCode,
    message: impl Into<String>,
) -> CompilerError {
    CompilerError::DirectiveDiagnostic {
        code,
        message: message.into(),
        filename: filename.to_owned(),
        range: byte_to_utf16_offset(source, start_byte).and_then(|start| {
            byte_to_utf16_offset(source, end_byte).map(|end| SourceRange { start, end })
        }),
    }
}

/// A Lightning CSS parse error of `source`, ranged at its location, its message
/// counting lines from 1 as editors do (the parser counts them from 0).
pub(crate) fn css_parse_error<T: std::fmt::Display>(
    source: &str,
    filename: &str,
    error: lightningcss::error::Error<T>,
) -> CompilerError {
    let Some(location) = error.loc else {
        return CompilerError::Parse {
            message: error.kind.to_string(),
            filename: filename.to_owned(),
            range: None,
        };
    };
    let range = crate::source_index::SourceIndex::new(source)
        .byte_offset_for_location(location.line, location.column)
        .and_then(|start| {
            let end = next_char_end(source, start);
            Some(SourceRange {
                start: byte_to_utf16_offset(source, start)?,
                end: byte_to_utf16_offset(source, end)?,
            })
        });
    CompilerError::Parse {
        message: format!(
            "{} at {}:{}:{}",
            error.kind,
            location.filename,
            location.line + 1,
            location.column
        ),
        filename: filename.to_owned(),
        range,
    }
}

pub(crate) fn next_char_end(value: &str, index: usize) -> usize {
    index
        + value[index..]
            .chars()
            .next()
            .map(char::len_utf8)
            .unwrap_or_default()
}

/// The end of a CSS escape: the backslash and the code point it escapes.
pub(crate) fn css_escape_end(value: &str, start: usize) -> usize {
    let next = next_char_end(value, start);
    if next < value.len() {
        next_char_end(value, next)
    } else {
        next
    }
}

pub(crate) fn css_quote_end(value: &str, start: usize, quote: char) -> usize {
    let mut index = start + quote.len_utf8();
    while index < value.len() {
        let character = value[index..].chars().next().unwrap_or_default();
        if character == '\\' {
            index = css_escape_end(value, index);
            continue;
        }
        let next = next_char_end(value, index);
        index = next;
        if character == quote {
            return index;
        }
    }
    value.len()
}

pub(crate) fn css_comment_end(value: &str, start: usize) -> usize {
    value[start + 2..]
        .find("*/")
        .map(|offset| start + 2 + offset + 2)
        .unwrap_or(value.len())
}

pub(crate) fn declaration_name(declaration: &Property<'_>) -> Result<String, PrinterError> {
    declaration
        .property_id()
        .to_css_string(PrinterOptions::default())
}

pub(crate) fn simple_ratio_literal(value: &str) -> bool {
    let Some((left, right)) = value.split_once('/') else {
        return false;
    };
    !left.trim().is_empty()
        && !right.trim().is_empty()
        && left
            .trim()
            .chars()
            .all(|character| character.is_ascii_digit() || matches!(character, '+' | '-' | '.'))
        && right
            .trim()
            .chars()
            .all(|character| character.is_ascii_digit() || matches!(character, '+' | '-' | '.'))
}

pub(crate) fn scientific_dimension_literal(value: &str) -> bool {
    let value = value.trim();
    let Some(exponent) = value.find(['e', 'E']) else {
        return false;
    };
    let mut unit_start = exponent + 1;
    if value
        .as_bytes()
        .get(unit_start)
        .is_some_and(|byte| matches!(byte, b'+' | b'-'))
    {
        unit_start += 1;
    }
    while value
        .as_bytes()
        .get(unit_start)
        .is_some_and(u8::is_ascii_digit)
    {
        unit_start += 1;
    }
    unit_start > exponent + 1
        && value[..unit_start].parse::<f64>().is_ok()
        && value[unit_start..]
            .chars()
            .all(|character| character.is_ascii_alphabetic() || character == '%')
}
