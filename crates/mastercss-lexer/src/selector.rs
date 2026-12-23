/// Replace actual CSS nesting tokens. The CSS lexer preserves strings, comments,
/// escapes and attribute contents; byte ranges always refer to the authored input.
///
/// A parent list goes in `:is()`, unless one of its branches names a
/// pseudo-element, which `:is()` cannot hold: then each top-level `&` takes
/// every branch in turn, written out as the branch's text. Engine templates
/// are compound selectors there; the compiler flattens arbitrary nesting with
/// [`distribute_nesting_selector`].
///
/// A type selector written after `&` leads its compound: `&div` is `div.parent`. Where a
/// compound holds more than `&`, a parent that cannot join it stays in `:is()`: a complex
/// one, or one that starts with a type selector. A name that starts with `-` or `_` is no
/// type selector here: `&-item` extends the parent's text.
pub fn replace_nesting_selector(source: &str, parent: &str) -> Option<String> {
    use crate::CssSyntaxKind;
    let mut result = String::with_capacity(source.len());
    let mut attributes = 0_u32;
    let mut cursor = 0;
    let branches = split_selector_list(parent);
    if branches.len() > 1 && branches.iter().any(|branch| has_pseudo_element(branch)) {
        let leading = replace_nesting_selector(source, "&");
        let distributed = split_selector_list(leading.as_deref().unwrap_or(source))
            .into_iter()
            .map(|branch| substitute_nesting_branches(branch, &branches))
            .collect::<Option<Vec<_>>>();
        if let Some(distributed) = distributed {
            return Some(distributed.concat().join(","));
        }
    }
    let parent = if branches.len() > 1 {
        crate::concat_text!(":is(", parent, ")")
    } else {
        parent.to_owned()
    };
    let tokens = crate::tokenize_css_syntax(source);
    for (index, token) in tokens.iter().enumerate() {
        match token.kind {
            CssSyntaxKind::Delim('[') => attributes += 1,
            CssSyntaxKind::Delim(']') => attributes = attributes.saturating_sub(1),
            CssSyntaxKind::Delim('&') if attributes == 0 => {
                result.push_str(&source[cursor..token.bytes.start]);
                cursor = token.bytes.end;
                let joined = follows_compound_part(&tokens, index);
                let leading = type_selector_after(&tokens, index)
                    .filter(|range| !joined && !extends_parent_text(source, range));
                if let Some(range) = &leading {
                    result.push_str(&source[range.clone()]);
                    cursor = range.end;
                }
                if (joined || leading.is_some())
                    && (!is_compound_selector(&parent) || starts_with_type_selector(&parent))
                {
                    result.push_str(":is(");
                    result.push_str(&parent);
                    result.push(')');
                } else {
                    result.push_str(&parent);
                }
            }
            _ => {}
        }
    }
    if cursor == 0 {
        return None;
    }
    result.push_str(&source[cursor..]);
    Some(result)
}

/// Whether another part of the same compound touches the token before it, as in `.x&`.
fn follows_compound_part(tokens: &[crate::CssSyntaxToken<'_>], index: usize) -> bool {
    use crate::CssSyntaxKind;
    index
        .checked_sub(1)
        .map(|previous| &tokens[previous])
        .is_some_and(|previous| {
            previous.bytes.end == tokens[index].bytes.start
                && !matches!(
                    previous.kind,
                    CssSyntaxKind::Function(_)
                        | CssSyntaxKind::Delim('(' | ',' | '>' | '+' | '~' | '|')
                )
        })
}

/// Whether the name after an `&` extends the parent's text, as `&-item` and `&__item` do.
fn extends_parent_text(source: &str, name: &std::ops::Range<usize>) -> bool {
    source[name.start..].starts_with(['-', '_'])
}

/// The type or universal selector that touches the token after it, with its namespace:
/// `div`, `*`, `svg|a` or `|a`.
fn type_selector_after(
    tokens: &[crate::CssSyntaxToken<'_>],
    index: usize,
) -> Option<std::ops::Range<usize>> {
    use crate::CssSyntaxKind;
    let touching = |index: usize| {
        tokens
            .get(index + 1)
            .filter(|next| next.bytes.start == tokens[index].bytes.end)
    };
    let name = |index: usize| {
        touching(index).filter(|next| {
            matches!(
                next.kind,
                CssSyntaxKind::Ident(_) | CssSyntaxKind::Delim('*')
            )
        })
    };
    let start = tokens[index].bytes.end;
    let first = name(index);
    let separator = index + usize::from(first.is_some());
    let qualified = touching(separator)
        .filter(|next| next.kind == CssSyntaxKind::Delim('|'))
        .and_then(|_| name(separator + 1));
    Some(start..qualified.or(first)?.bytes.end)
}

/// Byte ranges of the actual CSS nesting tokens in `source`, in order, each with
/// whether a function or parentheses hold it (`:is(&)`, `:not(&)`). Strings,
/// comments, escapes and attribute contents never hold one.
pub fn nesting_selector_ranges(source: &str) -> Vec<(std::ops::Range<usize>, bool)> {
    use crate::CssSyntaxKind;
    let tokens = crate::tokenize_css_syntax(source);
    let mut ranges = Vec::new();
    let mut open = Vec::<usize>::new();
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        while open.last().is_some_and(|close| *close <= index) {
            open.pop();
        }
        match (&token.kind, token.close) {
            (CssSyntaxKind::Delim('['), Some(close)) => {
                index = close + 1;
                continue;
            }
            (CssSyntaxKind::Delim('&'), _) => ranges.push((token.bytes.clone(), !open.is_empty())),
            (_, Some(close)) => open.push(close),
            _ => {}
        }
        index += 1;
    }
    ranges
}

/// A nested selector list placed in its parent, as CSS nesting reads it: each
/// branch without `&` is relative to the parent (`h1, h2` is `& h1, & h2`).
pub fn nest_selector(source: &str, parent: &str) -> String {
    let branches = split_selector_list(source);
    if branches
        .iter()
        .all(|branch| !nesting_selector_ranges(branch).is_empty())
    {
        return replace_nesting_selector(source, parent).unwrap_or_else(|| source.to_owned());
    }
    let relative = branches
        .into_iter()
        .map(|branch| {
            if nesting_selector_ranges(branch).is_empty() {
                crate::concat_text!("& ", branch)
            } else {
                branch.to_owned()
            }
        })
        .collect::<Vec<_>>()
        .join(",");
    replace_nesting_selector(&relative, parent).unwrap_or(relative)
}

/// The most selectors one nested selector distributes into before its parent
/// branches are kept together in `:is()`.
pub const DISTRIBUTED_SELECTOR_LIMIT: usize = 64;

/// `source` with each top-level `&` taking every parent branch in turn, the
/// first `&` varying slowest, so branches keep their authored order and their
/// own specificity. None when it has no `&`, when one sits in a function or
/// parentheses (`:not(&)` does not distribute) or when the branches would
/// exceed [`DISTRIBUTED_SELECTOR_LIMIT`].
///
/// Each branch stands where CSS nesting puts `:is(branch)`: written out where
/// that means the same, kept in `:is()` where a complex branch follows another
/// compound (`& + &`, `.x &`) or a type selector would not lead its compound
/// (`.x&` under `div`). A type selector after `&` (`&div`) moves before it.
pub fn distribute_nesting_selector(source: &str, parents: &[&str]) -> Option<Vec<String>> {
    let ranges = nesting_selector_ranges(source);
    if ranges.is_empty() || ranges.iter().any(|(_, nested)| *nested) {
        return None;
    }
    let combinations = u32::try_from(ranges.len())
        .ok()
        .and_then(|count| parents.len().checked_pow(count))
        .filter(|count| (1..=DISTRIBUTED_SELECTOR_LIMIT).contains(count))?;
    let tokens = crate::tokenize_css_syntax(source);
    let leading = source.len() - source.trim_start().len();
    // How each `&` meets its neighbours: whether it leads the selector, whether
    // a compound part touches it before, and the type selector after it.
    let places = ranges
        .iter()
        .map(|(range, _)| {
            let index = tokens.iter().position(|token| token.bytes == *range);
            let before = index.is_some_and(|index| follows_compound_part(&tokens, index));
            let after = index.and_then(|index| type_selector_after(&tokens, index));
            (range.start == leading, before, after)
        })
        .collect::<Vec<_>>();
    let parents = parents
        .iter()
        .map(|parent| {
            (
                *parent,
                is_compound_selector(parent),
                starts_with_type_selector(parent),
            )
        })
        .collect::<Vec<_>>();
    let mut selectors = Vec::with_capacity(combinations);
    for combination in 0..combinations {
        let mut selector = String::with_capacity(source.len() + parents.len() * 8);
        let mut cursor = 0;
        let mut index = combination;
        let mut divisor = combinations;
        for ((range, _), (first, before, after)) in ranges.iter().zip(&places) {
            divisor /= parents.len();
            let (parent, compound, typed) = parents[index / divisor];
            index %= divisor;
            selector.push_str(&source[cursor..range.start]);
            cursor = range.end;
            if let Some(after) = after {
                selector.push_str(&source[after.clone()]);
                cursor = after.end;
            }
            let written = compound && !(typed && (*before || after.is_some()))
                || !compound && *first && after.is_none();
            if written {
                selector.push_str(parent);
            } else {
                selector.push_str(":is(");
                selector.push_str(parent);
                selector.push(')');
            }
        }
        selector.push_str(&source[cursor..]);
        selectors.push(selector);
    }
    Some(selectors)
}

/// `source` with each top-level `&` replaced by every branch in turn as text,
/// the first `&` varying slowest. None as [`distribute_nesting_selector`] is.
fn substitute_nesting_branches(source: &str, parents: &[&str]) -> Option<Vec<String>> {
    let ranges = nesting_selector_ranges(source);
    let count = u32::try_from(ranges.len())
        .ok()
        .and_then(|count| parents.len().checked_pow(count))?;
    if ranges.is_empty()
        || ranges.iter().any(|(_, nested)| *nested)
        || !(1..=DISTRIBUTED_SELECTOR_LIMIT).contains(&count)
    {
        return None;
    }
    let mut selectors = vec![String::new()];
    let mut cursor = 0;
    for (range, _) in &ranges {
        let text = &source[cursor..range.start];
        selectors = selectors
            .iter()
            .flat_map(|prefix| {
                parents
                    .iter()
                    .map(move |parent| crate::concat_text!(prefix, text, parent))
            })
            .collect();
        cursor = range.end;
    }
    Some(
        selectors
            .into_iter()
            .map(|selector| selector + &source[cursor..])
            .collect(),
    )
}

/// Whether a selector is one compound: no combinator or descendant space outside
/// functions and attribute selectors.
fn is_compound_selector(selector: &str) -> bool {
    use crate::CssSyntaxKind;
    let selector = selector.trim();
    let tokens = crate::tokenize_css_syntax(selector);
    let mut index = 0;
    let mut previous_end = None;
    while let Some(token) = tokens.get(index) {
        if previous_end.is_some_and(|end| token.bytes.start > end)
            || matches!(token.kind, CssSyntaxKind::Delim('>' | '+' | '~'))
        {
            return false;
        }
        let last = token.close.unwrap_or(index);
        previous_end = Some(
            tokens
                .get(last)
                .map_or(token.bytes.end, |last| last.bytes.end),
        );
        index = last + 1;
    }
    true
}

/// Whether a selector begins with a type or universal selector, which must lead
/// its compound.
fn starts_with_type_selector(selector: &str) -> bool {
    use crate::CssSyntaxKind;
    crate::tokenize_css_syntax(selector.trim())
        .first()
        .is_some_and(|token| {
            matches!(
                token.kind,
                CssSyntaxKind::Ident(_) | CssSyntaxKind::Delim('*' | '|')
            )
        })
}

/// Pseudo-classes and pseudo-elements of a selector, with their colons, that no
/// standard defines, in order. Browsers drop a rule whose selector holds one.
/// Vendor-prefixed names are never reported.
pub fn unknown_pseudos(selector: &str) -> Vec<String> {
    use crate::CssSyntaxKind;
    let tokens = crate::tokenize_css_syntax(selector);
    let mut unknown = Vec::new();
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        if let (CssSyntaxKind::Delim('['), Some(close)) = (&token.kind, token.close) {
            index = close + 1;
            continue;
        }
        index += 1;
        if token.kind != CssSyntaxKind::Delim(':') {
            continue;
        }
        let element = tokens
            .get(index)
            .is_some_and(|next| next.kind == CssSyntaxKind::Delim(':'));
        index += usize::from(element);
        let Some(CssSyntaxKind::Ident(name) | CssSyntaxKind::Function(name)) =
            tokens.get(index).map(|next| &next.kind)
        else {
            continue;
        };
        let name = name.to_ascii_lowercase();
        let (colons, listed) = if element {
            ("::", mastercss_schema::is_listed_pseudo_element(&name))
        } else {
            (":", mastercss_schema::is_listed_pseudo_class(&name))
        };
        let pseudo = crate::concat_text!(colons, &name);
        if !listed && !name.starts_with('-') && !unknown.contains(&pseudo) {
            unknown.push(pseudo);
        }
    }
    unknown
}

/// Whether a selector names a pseudo-element: `::name`, or one of the four
/// that CSS 2 spells with one colon.
pub fn has_pseudo_element(selector: &str) -> bool {
    use crate::CssSyntaxKind;
    let tokens = crate::tokenize_css_syntax(selector);
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        match (&token.kind, token.close) {
            (CssSyntaxKind::Delim('['), Some(close)) => {
                index = close + 1;
                continue;
            }
            (CssSyntaxKind::Delim(':'), _) => {
                let next = tokens
                    .get(index + 1)
                    .filter(|next| next.bytes.start == token.bytes.end);
                match next.map(|next| &next.kind) {
                    Some(CssSyntaxKind::Delim(':')) => return true,
                    Some(CssSyntaxKind::Ident(name))
                        if ["before", "after", "first-line", "first-letter"]
                            .iter()
                            .any(|legacy| name.eq_ignore_ascii_case(legacy)) =>
                    {
                        return true;
                    }
                    _ => {}
                }
            }
            _ => {}
        }
        index += 1;
    }
    false
}

/// Split only top-level selector commas, retaining each branch's authored CSS.
pub fn split_selector_list(source: &str) -> Vec<&str> {
    use crate::CssSyntaxKind;
    let tokens = crate::tokenize_css_syntax(source);
    let mut branches = Vec::new();
    let mut cursor = 0;
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        if let Some(close) = token.close {
            index = close + 1;
            continue;
        }
        if matches!(token.kind, CssSyntaxKind::Delim(',')) {
            branches.push(source[cursor..token.bytes.start].trim());
            cursor = token.bytes.end;
        }
        index += 1;
    }
    branches.push(source[cursor..].trim());
    branches
}

/// Whether the selector of a nested rule in a mixin body has a valid structure, checked
/// where [`replace_nesting_selector`] puts its type selectors: `&*` and `&div` are valid.
/// One that cannot lead its compound is not, as in `.x&div`.
pub fn valid_nested_selector_structure(source: &str) -> bool {
    valid_selector_structure(
        replace_nesting_selector(source, "&")
            .as_deref()
            .unwrap_or(source),
    )
}

/// Reject definite token-structure errors without a browser capability allowlist.
pub fn valid_selector_structure(source: &str) -> bool {
    use crate::CssSyntaxKind;
    if crate::native_content(source).is_none() || split_selector_list(source).contains(&"") {
        return false;
    }
    let tokens = crate::tokenize_css_syntax(source);
    // These are never part of a selector outside a function's arguments or an attribute:
    // `&.5` lexes as a number, `[open]1` leaves one after the attribute, and `:hover%`
    // ends in a delimiter that only values or attribute matchers use.
    let mut open = Vec::<usize>::new();
    for (index, token) in tokens.iter().enumerate() {
        while open.last().is_some_and(|close| *close <= index) {
            open.pop();
        }
        if open.is_empty()
            && matches!(
                token.kind,
                CssSyntaxKind::Number(_)
                    | CssSyntaxKind::Dimension(_, _)
                    | CssSyntaxKind::Percentage(_)
                    | CssSyntaxKind::String(_)
                    | CssSyntaxKind::Delim('%' | '$' | '^' | '=' | '?' | '`')
            )
        {
            return false;
        }
        if let Some(close) = token.close {
            open.push(close);
        }
    }
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        if matches!(token.kind, CssSyntaxKind::Delim('[')) {
            let Some(close) = token.close else {
                return false;
            };
            index = close + 1;
            continue;
        }
        match &token.kind {
            CssSyntaxKind::Delim('.' | '#')
                if !matches!(
                    tokens.get(index + 1).map(|token| &token.kind),
                    Some(CssSyntaxKind::Ident(_))
                ) =>
            {
                return false;
            }
            // `!` and `/` never belong to a selector: `:hover!`, `:hover/2`.
            CssSyntaxKind::Delim('<' | ';' | '{' | '}' | '@' | '!' | '/') => return false,
            // A combinator joins two compounds, so one must follow it: `&+` and
            // `&>` are never selectors (`a.b+c` in code reads as a class).
            CssSyntaxKind::Delim('>' | '+' | '~')
                if matches!(
                    tokens.get(index + 1).map(|token| &token.kind),
                    None | Some(CssSyntaxKind::Delim(',' | ')' | '>' | '+' | '~'))
                ) =>
            {
                return false;
            }
            // The universal selector starts a compound: `&*` is not one.
            CssSyntaxKind::Delim('*') if follows_compound_part(&tokens, index) => return false,
            // So does a type selector: `&div` would name another class.
            CssSyntaxKind::Delim('&')
                if tokens.get(index + 1).is_some_and(|next| {
                    next.bytes.start == token.bytes.end
                        && match next.kind {
                            CssSyntaxKind::Ident(_) => !extends_parent_text(source, &next.bytes),
                            CssSyntaxKind::Delim('|') => !source[next.bytes.end..].starts_with('|'),
                            _ => false,
                        }
                }) =>
            {
                return false;
            }
            // A pseudo-class or pseudo-element names an identifier or function, so
            // `:1|1|auto` is never a selector (it was a declaration value).
            CssSyntaxKind::Delim(':') => {
                let element = index > 0
                    && tokens[index - 1].kind == CssSyntaxKind::Delim(':')
                    && tokens[index - 1].bytes.end == token.bytes.start;
                let named = tokens.get(index + 1).is_some_and(|next| {
                    next.bytes.start == token.bytes.end
                        && match &next.kind {
                            CssSyntaxKind::Ident(_) | CssSyntaxKind::Function(_) => true,
                            CssSyntaxKind::Delim(':') => !element,
                            _ => false,
                        }
                });
                if !named {
                    return false;
                }
            }
            _ => {}
        }
        index += 1;
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unknown_pseudos_skip_escapes_attributes_and_vendor_names() {
        assert_eq!(unknown_pseudos(r".flex\:col:col"), [":col"]);
        assert_eq!(
            unknown_pseudos(".a:Foo:is(:hover, :bar)::baz:foo"),
            [":foo", ":bar", "::baz"]
        );
        for selector in [
            r".flex\:hover:hover",
            ".a[title=':col']:nth-child(2 of .b)::before",
            ".a:-moz-focusring::-webkit-scrollbar",
            ".a:is(.group:hover *):has(:checked):before",
            "::view-transition-old(root)",
        ] {
            assert!(unknown_pseudos(selector).is_empty(), "{selector}");
        }
    }

    #[test]
    fn nesting_preserves_literal_ampersands() {
        assert_eq!(
            replace_nesting_selector(r#"&[data-label="&"] .a\&b"#, ".parent").as_deref(),
            Some(r#".parent[data-label="&"] .a\&b"#)
        );
        assert_eq!(
            replace_nesting_selector(r#"[data-label="&"]"#, ".parent"),
            None
        );
    }

    #[test]
    fn a_type_selector_after_the_nesting_selector_leads_its_compound() {
        for (source, parent, expected) in [
            ("&div", ".a", "div.a"),
            ("&h1, &h2", ".a", "h1.a, h2.a"),
            (".x &div:hover", ".a", ".x div.a:hover"),
            ("&*", ".a", "*.a"),
            ("&svg|a", ".a", "svg|a.a"),
            ("&*|*", ".a", "*|*.a"),
            ("&|a", ".a", "|a.a"),
            (":is(&div,.y)", ".a", ":is(div.a,.y)"),
            ("&div", "&", "div&"),
            // A parent that cannot join the compound stays in `:is()`.
            ("&div", ".x .a", "div:is(.x .a)"),
            ("&div", ".a>b", "div:is(.a>b)"),
            ("&h1", "div.a", "h1:is(div.a)"),
            ("&h1", "*|b", "h1:is(*|b)"),
            ("&div", ".a,.b", "div:is(.a,.b)"),
            ("&div", r".a\>b:not(.c > .d)", r"div.a\>b:not(.c > .d)"),
            ("div&", ".x .a", "div:is(.x .a)"),
            (".x&", "div.a", ".x:is(div.a)"),
            (".x&", ".a", ".x.a"),
            ("&", ".x .a", ".x .a"),
            ("& &", ".x .a", ".x .a .x .a"),
            (":not(&)", ".x .a", ":not(.x .a)"),
            // Every branch of a list with a pseudo-element takes it.
            ("&div", ".a:hover,.a::before", "div.a:hover,div.a::before"),
            // A name that extends the parent's text is no type selector.
            ("&-item", ".a", ".a-item"),
            ("&__item", ".a", ".a__item"),
        ] {
            assert_eq!(
                replace_nesting_selector(source, parent).as_deref(),
                Some(expected),
                "{source} in {parent}"
            );
        }
    }

    #[test]
    fn a_nested_selector_is_valid_where_its_type_selector_can_lead() {
        for selector in [
            "&*", "&div", "&*|*", "div&", "&div&", ".x &*", "> a", "&-a", ".x&-a",
        ] {
            assert!(valid_nested_selector_structure(selector), "{selector}");
        }
        for selector in [
            ".x&div",
            "&&div",
            "&&*",
            ":is(.x&div)",
            "&div*",
            "& >",
            "&,",
            "",
        ] {
            assert!(!valid_nested_selector_structure(selector), "{selector}");
        }
        // A class's own suffix is not moved: `block*` and `block_&div` are no classes.
        for selector in ["&*", "& &div", "&:is(&div)", "& &svg|a", "& &|a", "& &|"] {
            assert!(!valid_selector_structure(selector), "{selector}");
        }
        assert!(valid_selector_structure("& &:hover, .x&, &-a, [a='&div']"));
    }
}

/// Decoded class names an actual selector references, skipping attribute contents
/// and CSS strings, in source order.
pub fn selector_class_names(source: &str) -> Vec<String> {
    use crate::CssSyntaxKind;
    let tokens = crate::tokenize_css_syntax(source);
    let mut names = Vec::new();
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        if token.kind == CssSyntaxKind::Delim('[') {
            index = token.close.map_or(index + 1, |close| close + 1);
            continue;
        }
        if token.kind == CssSyntaxKind::Delim('.')
            && let Some(next) = tokens.get(index + 1)
            && next.bytes.start == token.bytes.end
            && let CssSyntaxKind::Ident(name) = &next.kind
        {
            names.push(name.to_string());
        }
        index += 1;
    }
    names
}

/// Rename one actual class selector, without touching attributes or CSS strings.
pub fn replace_class_selector(source: &str, from: &str, to: &str) -> String {
    use crate::CssSyntaxKind;
    let tokens = crate::tokenize_css_syntax(source);
    let mut edits = Vec::new();
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        if token.kind == CssSyntaxKind::Delim('[') {
            index = token.close.map_or(index + 1, |close| close + 1);
            continue;
        }
        if token.kind == CssSyntaxKind::Delim('.')
            && let Some(next) = tokens.get(index + 1)
            && matches!(next.kind, CssSyntaxKind::Ident(_))
            && &source[token.bytes.start..next.bytes.end] == from
        {
            edits.push(token.bytes.start..next.bytes.end);
        }
        index += 1;
    }
    let mut output = source.to_owned();
    for range in edits.into_iter().rev() {
        output.replace_range(range, to);
    }
    output
}

/// Generated CSS can contain the same bytes in values. Limit renaming to rule
/// preludes instead of replacing substrings throughout a stylesheet.
pub fn replace_rule_class_selector(source: &str, from: &str, to: &str) -> String {
    let tokens = crate::tokenize_css_syntax(source);
    let statements = crate::collect_css_syntax_statements(&tokens);
    let mut edits = Vec::new();
    for statement in statements {
        if !statement.has_block {
            continue;
        }
        let Some(first) = tokens.get(statement.tokens.start) else {
            continue;
        };
        if matches!(first.kind, crate::CssSyntaxKind::AtKeyword(_)) {
            continue;
        }
        let end = tokens[statement.tokens.end].bytes.start;
        let selector = &source[first.bytes.start..end];
        let replacement = replace_class_selector(selector, from, to);
        if replacement != selector {
            edits.push((first.bytes.start..end, replacement));
        }
    }
    let mut output = source.to_owned();
    edits.sort_by_key(|(range, _)| range.start);
    for (range, replacement) in edits.into_iter().rev() {
        output.replace_range(range, &replacement);
    }
    output
}

#[cfg(test)]
mod rule_tests {
    use super::*;
    #[test]
    fn nested_rule_renaming_preserves_values_and_offsets() {
        let css = r#"@media print{.old{content:'.old'}}.old[data-x='.old']{color:red}@supports(display:grid){.old{display:grid}}"#;
        assert_eq!(
            replace_rule_class_selector(css, ".old", ".longer-name"),
            r#"@media print{.longer-name{content:'.old'}}.longer-name[data-x='.old']{color:red}@supports(display:grid){.longer-name{display:grid}}"#
        );
    }

    #[test]
    fn selector_class_names_skip_attributes_and_decode_escapes() {
        assert_eq!(
            selector_class_names("&:where(.light, .light *)"),
            ["light", "light"]
        );
        assert_eq!(
            selector_class_names(r#".group[data-label=".peer"] > .a\:b :is(. c)"#),
            ["group", "a:b"]
        );
    }
}

#[cfg(test)]
mod structure_tests {
    use super::valid_selector_structure;

    #[test]
    fn pseudo_selectors_name_an_identifier_or_function() {
        for selector in [
            "&:hover",
            "&::before",
            "&::part(label)",
            "&:is(.a,:focus)",
            "&:has(>img)",
            "&[data-x=':1']",
            r"&.a\:1",
            "&:-webkit-autofill",
        ] {
            assert!(valid_selector_structure(selector), "{selector}");
        }
        for selector in ["&:1|1|auto", "&:", "&:::before", "&:'a'", "&:(x)"] {
            assert!(!valid_selector_structure(selector), "{selector}");
        }
    }

    #[test]
    fn combinators_join_compounds_and_universal_starts_one() {
        for selector in [
            "&>*",
            "& *",
            "&+div",
            "&~.a",
            "&:has(>img)",
            "&:has(+ .a)",
            "&:nth-child(2n + 1)",
            "&:is(*)",
            "&,*",
            "& *|a",
            "&[a~=b]",
            "&[a*=b]",
        ] {
            assert!(valid_selector_structure(selector), "{selector}");
        }
        for selector in [
            "&+",
            "&>",
            "& ~",
            "&*",
            ".a*",
            "&>,&",
            "&:has(a>)",
            "&>+a",
            "&.a,",
        ] {
            assert!(!valid_selector_structure(selector), "{selector}");
        }
    }

    #[test]
    fn value_and_attribute_tokens_stay_in_functions_and_attributes() {
        for selector in [
            "&:lang(\"en\")",
            "&:future(50%,a=b,c?)",
            "&[a^=b][c$=\"d\"][e|=f]",
        ] {
            assert!(valid_selector_structure(selector), "{selector}");
        }
        for selector in [
            "&:hover%",
            "&:hover$",
            "&:hover^",
            "&:hover=a",
            "&:hover?",
            "&:hover`",
            "&:hover'a'",
        ] {
            assert!(!valid_selector_structure(selector), "{selector}");
        }
    }
}
