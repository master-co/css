//! Native CSS that Lightning CSS cannot parse or print with its authored meaning,
//! protected through one parse and restored in everything printed from it.
//!
//! - It folds math in ratio features, so `calc(-1)` prints as a bare `-1`, which
//!   engines reject where they clamped or rejected the math. Positive folded
//!   ratios keep their meaning and Lightning CSS printing.
//! - It parses one container condition where `@container` accepts a
//!   comma-separated list.
//! - Its `var()` and `env()` require a name where CSS also accepts a function
//!   that computes it, such as `var(ident("--color-" var(--mode)))`.
//!
//! Each protected span parses as a placeholder identifier of the same byte length,
//! so line breaks and every later offset stay where they were, and printing puts
//! its authored text back. A placeholder is an identifier the source never
//! spells, so restoring one cannot touch authored CSS.
use crate::output_edits::OutputEdit;
use crate::{CompilerError, CssOutputMapping, HashSet};
use mastercss_lexer::{
    CssSyntaxKind as Kind, CssSyntaxStatement, CssSyntaxToken, collect_css_syntax_statements,
    tokenize_css_syntax,
};
use mastercss_schema::CssDirectiveStyleDefinition;
use serde_json::Value;
use std::borrow::Cow;
use std::ops::Range;

const RATIO_FEATURES: [&str; 6] = [
    "aspect-ratio",
    "min-aspect-ratio",
    "max-aspect-ratio",
    "device-aspect-ratio",
    "min-device-aspect-ratio",
    "max-device-aspect-ratio",
];

/// The math functions Lightning CSS evaluates into a ratio number.
const MATH_FUNCTIONS: [&str; 22] = [
    "calc", "min", "max", "clamp", "round", "mod", "rem", "abs", "sign", "sin", "cos", "tan",
    "asin", "acos", "atan", "atan2", "pow", "sqrt", "hypot", "log", "exp", "progress",
];

/// Directives whose bodies the directive parser reads from its own input.
const DIRECTIVES: [&str; 4] = ["theme", "mixin", "utility", "apply"];

/// What a protected span stands for.
enum Span {
    /// A whole `@media` or `@container` prelude, parsed as a media type or
    /// container name.
    Prelude,
    /// The function computing the name of a `var()` or `env()`, parsed as a
    /// custom property name.
    Name,
}

/// The protected spans of one parsed source.
#[derive(Default)]
pub(crate) struct ProtectedSyntax {
    /// `(placeholder, authored text)`.
    entries: Vec<(String, String)>,
}

impl ProtectedSyntax {
    /// A stylesheet with its protected spans replaced. With `directive_bodies`
    /// false, `@theme`, `@mixin`, `@utility` and `@apply` bodies stay authored:
    /// the directive parser hands them on as it reads them.
    pub(crate) fn protect(source: &str, directive_bodies: bool) -> (Cow<'_, str>, Self) {
        let lower = source.to_ascii_lowercase();
        if !lower.contains('@') && !lower.contains("var(") && !lower.contains("env(") {
            return (source.into(), Self::default());
        }
        let tokens = tokenize_css_syntax(source);
        let statements = collect_css_syntax_statements(&tokens);
        let mut skipped = vec![false; statements.len()];
        for (index, statement) in statements.iter().enumerate() {
            skipped[index] = statement.parent.is_some_and(|parent| {
                skipped[parent] || (!directive_bodies && directive(&statements[parent], &tokens))
            });
        }
        let mut spans = Vec::new();
        let mut kept = Vec::new();
        for (statement, skipped) in statements.iter().zip(skipped) {
            if skipped {
                continue;
            }
            if statement.declaration {
                names(&tokens, statement.tokens.clone(), &mut spans);
            } else if let Some(prelude) = protected_prelude(source, &tokens, statement) {
                match prelude {
                    Ok(range) => spans.push((range, Span::Prelude)),
                    Err((range, item)) => kept.push((range, item)),
                }
            }
        }
        Self::replace(source, &tokens, spans, kept)
    }

    /// A declaration list, such as an `@theme` body, with its dynamic names replaced.
    pub(crate) fn protect_declarations(source: &str) -> (Cow<'_, str>, Self) {
        if !source.to_ascii_lowercase().contains("var(")
            && !source.to_ascii_lowercase().contains("env(")
        {
            return (source.into(), Self::default());
        }
        let tokens = tokenize_css_syntax(source);
        let mut spans = Vec::new();
        names(&tokens, 0..tokens.len(), &mut spans);
        Self::replace(source, &tokens, spans, Vec::new())
    }

    fn replace<'a>(
        source: &'a str,
        tokens: &[CssSyntaxToken<'_>],
        spans: Vec<(Range<usize>, Span)>,
        kept: Vec<(Range<usize>, Range<usize>)>,
    ) -> (Cow<'a, str>, Self) {
        let mut protected = Self::default();
        if spans.is_empty() && kept.is_empty() {
            return (source.into(), protected);
        }
        let mut occupied = tokens
            .iter()
            .filter_map(|token| match &token.kind {
                Kind::Ident(name) => Some(name.to_ascii_lowercase()),
                _ => None,
            })
            .collect::<HashSet<_>>();
        let mut bytes = source.as_bytes().to_vec();
        let line_break = |byte: u8| matches!(byte, b'\n' | b'\r' | b'\x0c');
        // An invalid container list item stays alone, where Lightning CSS reports it.
        for (range, item) in kept {
            for (offset, byte) in bytes[range].iter_mut().enumerate() {
                if !item.contains(&offset) && !line_break(*byte) {
                    *byte = b' ';
                }
            }
        }
        let mut counter = 0_usize;
        for (range, span) in spans {
            let prefix = match span {
                Span::Prelude => "m",
                Span::Name => "--m",
            };
            let placeholder = loop {
                let candidate = format!("{prefix}{counter}");
                counter += 1;
                if occupied.insert(candidate.clone()) {
                    break candidate;
                }
            };
            // A prelude placeholder follows at least one space after its at-keyword.
            let first = usize::from(matches!(span, Span::Prelude));
            let region = &bytes[range.clone()];
            let mut run = 0;
            let Some(position) =
                region
                    .iter()
                    .enumerate()
                    .skip(first)
                    .find_map(|(offset, byte)| {
                        run = if line_break(*byte) { 0 } else { run + 1 };
                        (run == placeholder.len()).then(|| offset + 1 - run)
                    })
            else {
                // Too short to protect: Lightning CSS reads it as authored.
                continue;
            };
            let region = &mut bytes[range.clone()];
            for byte in region.iter_mut() {
                if !line_break(*byte) {
                    *byte = b' ';
                }
            }
            region[position..position + placeholder.len()].copy_from_slice(placeholder.as_bytes());
            protected
                .entries
                .push((placeholder, source[range].trim().to_owned()));
        }
        let text = String::from_utf8(bytes).expect("ASCII replacements of whole characters");
        (text.into(), protected)
    }

    /// Printed CSS with each placeholder replaced by its authored text.
    pub(crate) fn restore_text(&self, css: &str, filename: &str) -> Result<String, CompilerError> {
        if self.entries.is_empty() {
            return Ok(css.into());
        }
        self.restore(css, &[], filename).map(|(css, _)| css)
    }

    /// [`Self::restore_text`], moving output mappings past the replacements.
    pub(crate) fn restore(
        &self,
        css: &str,
        mappings: &[CssOutputMapping],
        filename: &str,
    ) -> Result<(String, Vec<CssOutputMapping>), CompilerError> {
        if self.entries.is_empty() {
            return Ok((css.into(), mappings.to_vec()));
        }
        let mut edits = Vec::new();
        let mut previous = (0, 0_u32);
        for token in tokenize_css_syntax(css) {
            let Kind::Ident(name) = &token.kind else {
                continue;
            };
            let Some((_, authored)) = self
                .entries
                .iter()
                .find(|(placeholder, _)| placeholder == name)
            else {
                continue;
            };
            let start =
                previous.1 + css[previous.0..token.bytes.start].encode_utf16().count() as u32;
            let end = start + css[token.bytes.clone()].encode_utf16().count() as u32;
            previous = (token.bytes.end, end);
            edits.push(OutputEdit {
                start,
                end,
                text: authored.clone(),
                mappings: Vec::new(),
            });
        }
        crate::output_edits::apply_output_edits(css, mappings, edits, filename)
    }

    /// Style definitions with the conditions and declaration values printed from
    /// the protected parse restored.
    pub(crate) fn restore_definitions(
        &self,
        definitions: &mut [CssDirectiveStyleDefinition],
        filename: &str,
    ) -> Result<(), CompilerError> {
        if self.entries.is_empty() {
            return Ok(());
        }
        for definition in definitions {
            let conditions = match definition {
                CssDirectiveStyleDefinition::Apply { conditions, .. } => conditions,
                CssDirectiveStyleDefinition::Native {
                    conditions,
                    declarations,
                    ..
                } => {
                    for declaration in declarations {
                        if let Value::String(value) = &mut declaration.value {
                            *value = self.restore_text(value, filename)?;
                        }
                    }
                    conditions
                }
            };
            for condition in conditions {
                *condition = self.restore_text(condition, filename)?;
            }
        }
        Ok(())
    }
}

fn directive(statement: &CssSyntaxStatement, tokens: &[CssSyntaxToken<'_>]) -> bool {
    matches!(&tokens[statement.tokens.start].kind, Kind::AtKeyword(name)
        if DIRECTIVES.iter().any(|directive| name.eq_ignore_ascii_case(directive)))
}

/// The functions computing `var()` and `env()` names in a declaration.
fn names(
    tokens: &[CssSyntaxToken<'_>],
    range: Range<usize>,
    spans: &mut Vec<(Range<usize>, Span)>,
) {
    let mut index = range.start;
    while index < range.end {
        let token = &tokens[index];
        if let Kind::Function(function) = &token.kind
            && (function.eq_ignore_ascii_case("var") || function.eq_ignore_ascii_case("env"))
            && token.close.is_some()
            && let Some(name) = tokens.get(index + 1)
            && matches!(name.kind, Kind::Function(_))
            && let Some(close) = name.close
        {
            spans.push((name.bytes.start..tokens[close].bytes.end, Span::Name));
            // A fallback can compute another name; the computed one is opaque.
            index = close + 1;
            continue;
        }
        index += 1;
    }
}

/// A prelude to protect, or a prelude and its first invalid list item.
type PreludeSpan = Result<Range<usize>, (Range<usize>, Range<usize>)>;

/// The prelude range of an `@media` or `@container` rule Lightning CSS cannot
/// print as authored, or the prelude and its first invalid list item.
fn protected_prelude(
    source: &str,
    tokens: &[CssSyntaxToken<'_>],
    statement: &CssSyntaxStatement,
) -> Option<PreludeSpan> {
    let Kind::AtKeyword(name) = &tokens[statement.tokens.start].kind else {
        return None;
    };
    let container = name.eq_ignore_ascii_case("container");
    if !statement.has_block || !(container || name.eq_ignore_ascii_case("media")) {
        return None;
    }
    let range = tokens[statement.tokens.start].bytes.end..tokens[statement.tokens.end].bytes.start;
    let prelude = &source[range.clone()];
    let keyword = if container { "container" } else { "media" };
    let items = if container {
        list_items(prelude)
    } else {
        Vec::new()
    };
    if items.len() > 1 {
        return Some(
            match items
                .iter()
                .find(|item| printed(keyword, &prelude[(*item).clone()]).is_none())
            {
                Some(invalid) => Err((range, invalid.clone())),
                None => Ok(range),
            },
        );
    }
    folds_negative_ratio(keyword, prelude).then_some(Ok(range))
}

/// Byte ranges of the items of a comma-separated prelude, or one item.
pub(crate) fn list_items(prelude: &str) -> Vec<Range<usize>> {
    let tokens = tokenize_css_syntax(prelude);
    let mut items = Vec::new();
    let mut start = 0;
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        if token.kind == Kind::Delim(',') {
            items.push(start..token.bytes.start);
            start = token.bytes.end;
        }
        index = token.close.map_or(index, |close| close.max(index)) + 1;
    }
    items.push(start..prelude.len());
    items
}

/// Whether a ratio feature compares against math Lightning CSS prints as a
/// negative number. A bare negative prints as authored.
fn folds_negative_ratio(keyword: &str, prelude: &str) -> bool {
    let lower = prelude.to_ascii_lowercase();
    if !lower.contains("aspect-ratio") || !lower.contains('(') {
        return false;
    }
    let ratio_groups = |text: &str, inner: fn(&CssSyntaxToken<'_>) -> bool| {
        let tokens = tokenize_css_syntax(text);
        tokens.iter().enumerate().any(|(index, token)| {
            token.kind == Kind::Delim('(')
                && token.close.is_some_and(|close| {
                    let group = &tokens[index + 1..close];
                    group.iter().any(ratio_feature) && group.iter().any(inner)
                })
        })
    };
    ratio_groups(prelude, math_function)
        && printed(keyword, prelude).is_some_and(|printed| ratio_groups(&printed, negative_number))
}

fn ratio_feature(token: &CssSyntaxToken<'_>) -> bool {
    matches!(&token.kind, Kind::Ident(name) if RATIO_FEATURES.iter().any(|feature| name.eq_ignore_ascii_case(feature)))
}

fn math_function(token: &CssSyntaxToken<'_>) -> bool {
    matches!(&token.kind, Kind::Function(name) if MATH_FUNCTIONS.iter().any(|function| name.eq_ignore_ascii_case(function)))
}

fn negative_number(token: &CssSyntaxToken<'_>) -> bool {
    matches!(token.kind, Kind::Number(number) if number.starts_with('-'))
}

/// The prelude as Lightning CSS prints one at-rule of the keyword, or `None`
/// when it does not read the prelude.
fn printed(keyword: &str, prelude: &str) -> Option<String> {
    use lightningcss::stylesheet::{ParserOptions, PrinterOptions, StyleSheet};
    let rule = format!("@{keyword} {prelude}{{}}");
    let sheet = StyleSheet::parse(&rule, ParserOptions::default()).ok()?;
    (sheet.rules.0.len() == 1).then_some(())?;
    sheet
        .to_css(PrinterOptions {
            minify: true,
            ..PrinterOptions::default()
        })
        .ok()
        .map(|printed| printed.code)
}
