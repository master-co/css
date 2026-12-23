use super::normalize_dynamic_value;
use mastercss_lexer::concat_text;
use mastercss_lexer::{CssSyntaxKind as Kind, tokenize_css_syntax};

/// Whether a class has a complete head and a structurally balanced suffix. Native
/// declaration heads follow CSS component-value rules, including URL tokens.
pub(crate) fn valid_class_structure(class_name: &str) -> bool {
    let source = class_name.strip_suffix('!').unwrap_or(class_name);
    match mastercss_lexer::parse_native_declaration(source) {
        Some(Ok(head)) => {
            mastercss_lexer::decode_native_content(&source[head.suffix_start..]).is_some()
        }
        Some(Err(_)) => false,
        None => mastercss_lexer::decode_native_content(class_name).is_some(),
    }
}

/// A function argument with Master spaces decoded and each word normalized.
pub(crate) fn normalize_unmanaged_value(value: &str) -> String {
    let value = mastercss_lexer::decode_native_value(value);
    let mut output = String::with_capacity(value.len());
    let mut token = String::new();
    let mut quote = None;
    let mut escaped = false;
    let flush = |token: &mut String, output: &mut String| {
        if token.is_empty() {
            return;
        }
        output.push_str(&normalize_dynamic_value(token));
        token.clear();
    };
    for character in value.chars() {
        if escaped {
            if quote.is_some() {
                output.push(character);
            } else {
                token.push(character);
            }
            escaped = false;
            continue;
        }
        if character == '\\' {
            if quote.is_some() {
                output.push(character);
            } else {
                token.push(character);
            }
            escaped = true;
            continue;
        }
        if let Some(current_quote) = quote {
            output.push(character);
            if character == current_quote {
                quote = None;
            }
            continue;
        }
        if matches!(character, '\'' | '"') {
            flush(&mut token, &mut output);
            quote = Some(character);
            output.push(character);
        } else if character.is_ascii_whitespace() || matches!(character, '(' | ')' | ',' | '/') {
            flush(&mut token, &mut output);
            output.push(character);
        } else {
            token.push(character);
        }
    }
    flush(&mut token, &mut output);
    output
}

/// The math functions of CSS Values 4; every argument of one is a calculation.
const MATH_FUNCTIONS: &[&str] = &[
    "calc", "min", "max", "clamp", "round", "mod", "rem", "abs", "sign", "sin", "cos", "tan",
    "asin", "acos", "atan", "atan2", "pow", "sqrt", "hypot", "log", "exp",
];

/// Functions whose payload is a math expression, also vendor-prefixed (`-webkit-calc`)
/// and with a compact subtraction's minus glued to the name (`100%-calc(`).
pub(crate) fn is_math_function(name: &str) -> bool {
    let name = ["-webkit-", "-moz-", "-"]
        .iter()
        .find_map(|prefix| {
            name.get(..prefix.len())
                .filter(|head| head.eq_ignore_ascii_case(prefix))
                .map(|_| &name[prefix.len()..])
        })
        .unwrap_or(name);
    MATH_FUNCTIONS
        .iter()
        .any(|math| name.eq_ignore_ascii_case(math))
}

/// Functions that stand for a value in a math expression, so a minus glued to their
/// name after an operand (`100%-var(--x)`, `1px-calc(…)`) is a compact subtraction.
fn is_operand_function(name: &str) -> bool {
    [
        "var",
        "env",
        "attr",
        "anchor",
        "anchor-size",
        "sibling-index",
        "sibling-count",
    ]
    .iter()
    .chain(MATH_FUNCTIONS)
    .any(|function| name.eq_ignore_ascii_case(function))
}

/// Normalize actual math component values, leaving strings, comments and URLs opaque.
pub(crate) fn normalize_css_math_functions(source: &str) -> String {
    let tokens = tokenize_css_syntax(source);
    let mut output = String::with_capacity(source.len());
    let mut copied = 0;
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        if let Kind::Function(name) = &token.kind
            && let Some(close) = token.close
        {
            if name.eq_ignore_ascii_case("url") {
                index = close + 1;
                continue;
            }
            let start = token.bytes.end;
            let end = tokens[close].bytes.start;
            let inner = normalize_css_math_functions(&source[start..end]);
            let inner = if is_math_function(name) {
                normalize_math_expression(&inner, 0, false)
            } else {
                inner
            };
            output.push_str(&source[copied..start]);
            output.push_str(&inner);
            copied = end;
            index = close + 1;
        } else {
            index += 1;
        }
    }
    output.push_str(&source[copied..]);
    output
}

/// CSS token boundaries protect exponent signs and escaped/quoted identifiers.
/// Signed adjacent numbers and numeric subtraction within compact dimensions
/// are the two deliberate extensions to native CSS tokenization.
///
/// Each nested parenthesis and each compact subtraction such as `1px-1px-…`
/// recurses once, so deeper expressions are left as written instead of
/// exhausting the stack.
///
/// `before_parenthesis` tells whether a `(` follows `source`, which is then the text of
/// a dimension such as `2px-var` in `1px-2px-var(--x)`.
fn normalize_math_expression(source: &str, depth: usize, before_parenthesis: bool) -> String {
    if depth > mastercss_lexer::MAX_CLASS_NESTING {
        return source.to_owned();
    }
    let tokens = tokenize_css_syntax(source);
    let mut edits: Vec<(std::ops::Range<usize>, String)> = Vec::new();
    let mut operand = false;
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        let raw = &source[token.bytes.clone()];
        if let Some(close) = token.close {
            // Nested parentheses are math; function payloads were handled by
            // the component-value walker (var names/fallbacks are not math).
            if token.kind == Kind::Delim('(') {
                let range = token.bytes.end..tokens[close].bytes.start;
                edits.push((
                    range.clone(),
                    normalize_math_expression(&source[range], depth + 1, false),
                ));
            } else if let Kind::Function(name) = &token.kind
                && operand
                && name
                    .strip_prefix('-')
                    .is_some_and(|name| !name.starts_with('-') && is_operand_function(name))
            {
                edits.push((token.bytes.start..token.bytes.start + 1, " - ".into()));
            }
            operand = true;
            index = close + 1;
            continue;
        }
        match &token.kind {
            Kind::Number(number) | Kind::Dimension(number, _) | Kind::Percentage(number) => {
                if operand && raw.starts_with(['+', '-']) {
                    edits.push((
                        token.bytes.start..token.bytes.start + 1,
                        concat_text!(" ", &raw[..1], " "),
                    ));
                }
                operand = true;
                // `1px-2px` lexes as one dimension in native CSS. Only a minus
                // followed by an operand is Master subtraction.
                if matches!(token.kind, Kind::Dimension(_, _)) && !raw.contains('\\') {
                    let next = tokens
                        .get(index + 1)
                        .filter(|next| next.bytes.start == token.bytes.end)
                        .map(|next| &next.kind);
                    // `1px-var(` lexes as the dimension `1px-var` before a parenthesis.
                    let before_parenthesis = next == Some(&Kind::Delim('('))
                        || before_parenthesis && token.bytes.end == source.len();
                    let split = raw[number.len()..]
                        .match_indices('-')
                        .map(|(offset, _)| number.len() + offset + 1)
                        .find(|&start| match &raw[start..] {
                            "" | "-" => {
                                before_parenthesis
                                    || matches!(
                                        next,
                                        Some(
                                            Kind::Number(_)
                                                | Kind::Dimension(_, _)
                                                | Kind::Percentage(_)
                                        )
                                    )
                            }
                            rest => {
                                starts_number(rest)
                                    || before_parenthesis && is_operand_function(rest)
                            }
                        });
                    if let Some(start) = split {
                        // Re-tokenize the remaining expression so a later exponent
                        // sign never becomes another subtraction operator.
                        edits.push((
                            token.bytes.start + start - 1..token.bytes.end,
                            concat_text!(
                                " - ",
                                normalize_math_expression(
                                    &raw[start..],
                                    depth + 1,
                                    before_parenthesis
                                )
                            ),
                        ));
                        // The subtrahend may be the next token, whose sign is its own.
                        operand = start < raw.len();
                    }
                }
            }
            // `var(--a)--5px` and `10%--5%` lex the negative operand as an identifier.
            Kind::Ident(_)
                if operand
                    && (raw == "--" || raw.starts_with("--") && starts_number(&raw[1..])) =>
            {
                edits.push((
                    token.bytes.clone(),
                    concat_text!(
                        " - ",
                        normalize_math_expression(&raw[1..], depth + 1, false)
                    ),
                ));
            }
            // The unit that such an identifier leaves behind.
            Kind::Delim('%') => {}
            Kind::Delim(op @ ('+' | '-' | '*' | '/')) if operand => {
                edits.push((token.bytes.clone(), concat_text!(" ", op.to_string(), " ")));
                operand = false;
            }
            Kind::Delim(',') => {
                edits.push((token.bytes.clone(), ", ".into()));
                operand = false;
            }
            Kind::Ident(_) => operand = true,
            _ => operand = false,
        }
        index += 1;
    }
    // Expand operator edits across adjacent whitespace, never across comments.
    // Disjoint byte ranges make normalization idempotent without reserializing literals.
    for (range, replacement) in &mut edits {
        if replacement.starts_with(' ') || replacement.starts_with(',') {
            if replacement.starts_with(' ') {
                while range.start > 0 && source.as_bytes()[range.start - 1].is_ascii_whitespace() {
                    range.start -= 1;
                }
            }
            while range.end < source.len() && source.as_bytes()[range.end].is_ascii_whitespace() {
                range.end += 1;
            }
        }
    }
    let mut output = String::with_capacity(source.len() + edits.len() * 2);
    let mut copied = 0;
    for (range, replacement) in edits {
        if range.start < copied {
            continue;
        }
        output.push_str(&source[copied..range.start]);
        output.push_str(&replacement);
        copied = range.end;
    }
    output.push_str(&source[copied..]);
    output
}

/// Whether `source` starts with a number, whose minus may be its own: `2px`, `.5`, `-2px`.
fn starts_number(source: &str) -> bool {
    let source = source.strip_prefix('-').unwrap_or(source);
    source
        .strip_prefix('.')
        .unwrap_or(source)
        .starts_with(|character: char| character.is_ascii_digit())
}

pub(crate) fn find_matching_parenthesis(source: &str, open: usize) -> Option<usize> {
    let tail = &source[open..];
    let tokens = tokenize_css_syntax(tail);
    let first = tokens.first()?;
    (first.bytes.start == 0 && first.kind == Kind::Delim('(')).then_some(())?;
    Some(open + tokens.get(first.close?)?.bytes.start)
}
