use super::{
    Program, StateBranch, add_condition_wrapper, render_condition_token, resolve_layer_condition,
};
use mastercss_lexer::concat_text;
use mastercss_lexer::text::decimal;

/// The most branches one class may expand to. Every custom media path multiplies
/// the branches of the conditions before it, so repeated conditions grow exponentially.
pub(crate) const MAX_STATE_BRANCHES: usize = 4096;

pub(crate) fn resolve_state_branches(
    state_token: &str,
    inherited_important: bool,
    manifest: &Program,
) -> Vec<StateBranch> {
    let mut state_token = state_token;
    let mut important = inherited_important;
    if let Some(rest) = state_token.strip_prefix('!') {
        important = true;
        state_token = rest;
    }

    let (selector_token, condition_tokens) = split_state_token(state_token);
    let mut branches = vec![StateBranch {
        important,
        ..StateBranch::default()
    }];

    if !selector_token.is_empty() {
        let Some(template) = selector_token_to_template(&selector_token, manifest) else {
            return Vec::new();
        };
        if !mastercss_lexer::valid_selector_structure(&template) {
            return Vec::new();
        }
        for branch in &mut branches {
            branch.key.push_str(&selector_token);
            branch.selector_template = Some(template.clone());
        }
    }

    for condition_token in condition_tokens {
        let paths = if let Some(paths) = manifest
            .custom_media_paths
            .get(&concat_text!("--", condition_token))
        {
            Some(Ok(std::borrow::Cow::Borrowed(paths)))
        } else {
            mastercss_lexer::parse_native_query(&condition_token)
                .filter(|query| query.kind == "media" && query.prelude.contains("--"))
                .map(|query| {
                    crate::parse_custom_media_query(&query.prelude, &mut |name| {
                        manifest
                            .custom_media
                            .get(name)
                            .cloned()
                            .ok_or_else(|| format!("Undefined custom media {name}"))
                    })
                    .and_then(|media| crate::custom_media_branches(&media))
                    .map(std::borrow::Cow::Owned)
                })
        };
        if let Some(paths) = paths {
            let Ok(paths) = paths else { return Vec::new() };
            if branches.len().saturating_mul(paths.len()) > MAX_STATE_BRANCHES {
                return Vec::new();
            }
            branches = branches
                .into_iter()
                .flat_map(|branch| {
                    paths
                        .iter()
                        .enumerate()
                        .map(|(index, path)| {
                            let mut branch = branch.clone();
                            branch.key.push_str(&concat_text!(
                                "@",
                                condition_token,
                                "#",
                                decimal(index)
                            ));
                            for query in path {
                                branch
                                    .condition_wrappers
                                    .push(("media".into(), concat_text!("@media ", query)));
                            }
                            branch
                        })
                        .collect::<Vec<_>>()
                })
                .collect();
            continue;
        }

        if let Some(layer) = resolve_layer_condition(&condition_token, manifest) {
            branches.retain_mut(|branch| {
                if branch.layer.is_some_and(|current| current != layer) {
                    return false;
                }
                branch.key.push('@');
                branch.key.push_str(&condition_token);
                branch.layer = Some(layer);
                true
            });
            continue;
        }

        if let Some((id, wrapper)) = render_condition_token(&condition_token, manifest) {
            for branch in &mut branches {
                branch.key.push('@');
                branch.key.push_str(&condition_token);
                add_condition_wrapper(&mut branch.condition_wrappers, &id, wrapper.clone());
            }
        } else {
            return Vec::new();
        }
    }
    branches
}

pub(crate) fn split_state_token(state_token: &str) -> (String, Vec<String>) {
    let mut selector = String::new();
    let mut conditions = Vec::new();
    let mut start = 0;
    let mut depth = 0_u32;
    let mut quote = None;
    let mut escaped = false;
    for (index, character) in state_token.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        if character == '\\' {
            escaped = true;
            continue;
        }
        if let Some(current_quote) = quote {
            if character == current_quote {
                quote = None;
            }
            continue;
        }
        if character == '\'' || character == '"' {
            quote = Some(character);
        } else if matches!(character, '(' | '[' | '{') {
            depth += 1;
        } else if matches!(character, ')' | ']' | '}') {
            depth = depth.saturating_sub(1);
        } else if character == '@' && depth == 0 {
            if start == 0 {
                selector = state_token[..index].to_owned();
            } else {
                conditions.push(state_token[start..index].to_owned());
            }
            start = index + character.len_utf8();
        }
    }
    if start == 0 {
        selector = state_token.to_owned();
    } else {
        // A trailing `@` leaves an empty condition, which is as unknown as one between two.
        conditions.push(state_token[start..].to_owned());
    }
    (selector, conditions)
}

/// The part of a class's selector that targets another element: everything from its first
/// top-level combinator (`_` descendant, `>` child, `+` and `~` siblings). `None` when the class
/// styles its own element. Combinators nested in `:is()`, `:has()` or attribute values do not count.
pub fn remote_selector(state_token: &str) -> Option<String> {
    let (selector, _) = split_state_token(state_token);
    let mut depth = 0_u32;
    let mut quote = None;
    let mut escaped = false;
    for (index, character) in selector.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        if character == '\\' {
            escaped = true;
            continue;
        }
        if let Some(current_quote) = quote {
            if character == current_quote {
                quote = None;
            }
            continue;
        }
        match character {
            '\'' | '"' => quote = Some(character),
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth = depth.saturating_sub(1),
            '_' | '>' | '+' | '~' if depth == 0 => return Some(selector[index..].to_owned()),
            _ => {}
        }
    }
    None
}

#[cfg(test)]
pub(crate) fn compose_selector_templates(
    current: Option<&str>,
    next: Option<&str>,
) -> Option<String> {
    let Some(next) = next else {
        return current.map(str::to_owned);
    };
    if next == "&" {
        return current.map(str::to_owned);
    }
    Some(
        mastercss_lexer::replace_nesting_selector(next, current.unwrap_or("&"))
            .unwrap_or_else(|| next.to_owned()),
    )
}

pub(crate) fn selector_token_to_template(
    selector_token: &str,
    _manifest: &Program,
) -> Option<String> {
    if selector_token.is_empty() {
        return None;
    }
    suffix_to_template(&replace_selector_underscores(selector_token))
}

/// Writes each single `_` between two parts of a selector as the space it stands for, also
/// after a comma and around a combinator. One that ends a name or starts a list stays
/// literal, as in `.foo_` and `:is(_foo)`.
pub(crate) fn replace_selector_underscores(source: &str) -> String {
    use mastercss_lexer::{CssSyntaxKind as Kind, tokenize_css_syntax};
    let tokens = tokenize_css_syntax(source);
    let mut protected = Vec::new();
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        if matches!(token.kind, Kind::Delim('['))
            && let Some(close) = token.close
        {
            protected.push(token.bytes.start..tokens[close].bytes.end);
            index = close + 1;
            continue;
        }
        if let Kind::Function(name) = &token.kind
            && let Some(close) = token.close
        {
            // Only selector lists and An+B arguments, such as `2n_+_1_of_.a`, contain
            // spaces. Other native function arguments (lang, dir, state, future
            // syntax) keep identifier underscores as authored.
            if ![
                "is",
                "where",
                "not",
                "has",
                "host",
                "host-context",
                "slotted",
                "nth-child",
                "nth-last-child",
                "nth-of-type",
                "nth-last-of-type",
            ]
            .iter()
            .any(|candidate| name.eq_ignore_ascii_case(candidate))
            {
                if tokens[close].bytes.start > token.bytes.end {
                    protected.push(token.bytes.end..tokens[close].bytes.start);
                }
                index = close + 1;
                continue;
            }
        }
        if matches!(token.kind, Kind::String(_)) {
            protected.push(token.bytes.clone());
        }
        index += 1;
    }
    let mut output = String::with_capacity(source.len());
    let mut cursor = 0;
    while cursor < source.len() {
        if let Some(range) = protected.iter().find(|range| range.start == cursor) {
            output.push_str(&source[range.clone()]);
            cursor = range.end;
            continue;
        }
        if source[cursor..].starts_with("/*") {
            let end = source[cursor + 2..]
                .find("*/")
                .map_or(source.len(), |n| cursor + 4 + n);
            output.push_str(&source[cursor..end]);
            cursor = end;
            continue;
        }
        let ch = source[cursor..].chars().next().unwrap();
        if ch == '\\' {
            let start = cursor;
            cursor += 1;
            let mut digits = 0;
            while digits < 6
                && source
                    .as_bytes()
                    .get(cursor)
                    .is_some_and(u8::is_ascii_hexdigit)
            {
                digits += 1;
                cursor += 1;
            }
            if digits == 0 {
                cursor += source[cursor..].chars().next().map_or(0, char::len_utf8);
            } else if source
                .as_bytes()
                .get(cursor)
                .is_some_and(u8::is_ascii_whitespace)
            {
                cursor += 1;
            }
            output.push_str(&source[start..cursor]);
            continue;
        }
        output.push(
            if ch == '_'
                && source.as_bytes().get(cursor.wrapping_sub(1)) != Some(&b'_')
                && source.as_bytes().get(cursor + 1) != Some(&b'_')
                && tokens
                    .iter()
                    .rev()
                    .find(|token| token.bytes.start < cursor)
                    .and_then(|token| {
                        source[token.bytes.start..token.bytes.end.min(cursor)]
                            .chars()
                            .next_back()
                    })
                    .is_none_or(|previous| !matches!(previous, '(' | '.' | ':' | '#' | '|'))
                && tokens
                    .iter()
                    .find(|token| token.bytes.end > cursor + 1)
                    .and_then(|token| {
                        source[token.bytes.start.max(cursor + 1)..token.bytes.end]
                            .chars()
                            .next()
                    })
                    .is_some_and(|next| !matches!(next, ')' | ',' | '|'))
            {
                ' '
            } else {
                ch
            },
        );
        cursor += ch.len_utf8();
    }
    output
}

/// `None` when a branch would continue the class name instead of selecting from the class, as
/// `&a` does: the tag name in `:hover,a`, or the word after `!` in `block!important`.
pub(crate) fn suffix_to_template(suffix: &str) -> Option<String> {
    // An empty branch stays empty, so `a.b,` is an empty list item rather than
    // the bare class, and the structure check rejects it.
    let branches = split_top_level(suffix, ',')
        .into_iter()
        .map(|group| {
            if group.trim().is_empty() {
                Some(String::new())
            } else if group.starts_with(continues_name) {
                None
            } else {
                Some(concat_text!("&", group))
            }
        })
        .collect::<Option<Vec<_>>>()?;
    Some(branches.join(","))
}

/// Whether a character right after a class name joins it. `_` spells the descendant space.
fn continues_name(character: char) -> bool {
    character != '_' && mastercss_lexer::is_name_code_point(character)
        || matches!(character, '\\' | '|')
}

pub(crate) fn split_top_level(source: &str, delimiter: char) -> Vec<String> {
    let mut result = Vec::new();
    let mut start = 0;
    let mut depth = 0_u32;
    let mut quote = None;
    let mut escaped = false;
    for (index, character) in source.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        if character == '\\' {
            escaped = true;
            continue;
        }
        if let Some(current_quote) = quote {
            if character == current_quote {
                quote = None;
            }
            continue;
        }
        if character == '\'' || character == '"' {
            quote = Some(character);
        } else if matches!(character, '(' | '[' | '{') {
            depth += 1;
        } else if matches!(character, ')' | ']' | '}') {
            depth = depth.saturating_sub(1);
        } else if character == delimiter && depth == 0 {
            result.push(source[start..index].to_owned());
            start = index + character.len_utf8();
        }
    }
    result.push(source[start..].to_owned());
    result
}
