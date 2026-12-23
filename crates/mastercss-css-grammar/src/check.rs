//! The checks Master CSS runs on CSS: syntax, values against the grammar, and the
//! declarations of rules. Grammar knowledge is a report, never permission to generate CSS.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};

use serde::Serialize;

use crate::generate::{generate, generate_tokens};
use crate::grammar::{self, is_known_keyword, is_known_unit};
use crate::lexer::matcher::EXIT_REASON_ITERATION_LIMIT;
use crate::lexer::{Lexer, MatchResult, SyntaxMatchError};
use crate::math::{
    CalcKeywords, MathStatus, is_math_function, math_function_status, validate_math_types,
};
use crate::parser::{Important, Node, Parser, TOO_DEEP};
use crate::stream::ParseError;
use crate::tokenizer::{Token, TokenType as T, tokenize, tokenize_units};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Status {
    Valid,
    Invalid,
    Unknown,
}

impl Status {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Valid => "valid",
            Self::Invalid => "invalid",
            Self::Unknown => "unknown",
        }
    }
}

/// The outcome of matching a value: matched, or the error css-tree reports.
enum Outcome {
    Matched,
    Error(GrammarError),
}

/// A css-tree lexer error.
#[derive(Debug, Clone)]
pub enum GrammarError {
    /// `SyntaxReferenceError`.
    Reference { kind: &'static str, name: String },
    /// `SyntaxError` of an at-rule check.
    Syntax(String),
    /// `SyntaxMatchError`.
    Match(SyntaxMatchError),
    /// `UnsupportedMatchingTree` and other non-target errors.
    Unsupported(String),
}

impl GrammarError {
    fn message(&self) -> String {
        match self {
            Self::Reference { kind, name } => format!("{kind} `{name}`"),
            Self::Syntax(message) | Self::Unsupported(message) => message.clone(),
            Self::Match(error) => details(error),
        }
    }
}

/// `SyntaxMatchError.message`.
fn details(error: &SyntaxMatchError) -> String {
    format!(
        "{}\n  syntax: {}\n   value: {}\n  --------{}^",
        error.raw_message,
        error.syntax,
        if error.css.is_empty() {
            "<empty string>"
        } else {
            &error.css
        },
        "-".repeat(error.mismatch_offset16),
    )
}

fn run_match(syntax: &str, tokens: &[Token], text: &str, css_wide_keywords: bool) -> Outcome {
    match Lexer.match_syntax(syntax, tokens, text, css_wide_keywords) {
        Ok(MatchResult::Matched) => Outcome::Matched,
        Ok(MatchResult::Unsupported(function)) => Outcome::Error(GrammarError::Unsupported(
            format!("Matching for a tree with {function}() is not supported"),
        )),
        // A match that was given up proves nothing about the value.
        Ok(MatchResult::Mismatch(error)) if error.raw_message == EXIT_REASON_ITERATION_LIMIT => {
            Outcome::Error(GrammarError::Unsupported(error.raw_message.into()))
        }
        Ok(MatchResult::Mismatch(error)) => Outcome::Error(GrammarError::Match(error)),
        Err(message) => Outcome::Error(GrammarError::Unsupported(message)),
    }
}

fn node_tokens(value: &Node) -> (String, Vec<Token>) {
    generate_tokens(value)
}

/// css-tree `lexer.matchProperty(name, value)`.
fn match_property(name: &str, value: &Node) -> Outcome {
    let Some(syntax) = grammar::property_syntax(name) else {
        if grammar::property(name).custom {
            return Outcome::Error(GrammarError::Unsupported(
                "Lexer matching doesn't applicable for custom properties".into(),
            ));
        }
        return Outcome::Error(GrammarError::Reference {
            kind: "Unknown property",
            name: name.to_owned(),
        });
    };
    let (text, tokens) = node_tokens(value);
    run_match(syntax, &tokens, &text, true)
}

fn check_atrule_name(atrule: &str) -> Option<GrammarError> {
    grammar::atrule(atrule)
        .is_none()
        .then(|| GrammarError::Reference {
            kind: "Unknown at-rule",
            name: format!("@{atrule}"),
        })
}

fn check_atrule_descriptor_name(atrule: &str, descriptor: &str) -> Option<GrammarError> {
    if let Some(error) = check_atrule_name(atrule) {
        return Some(error);
    }
    if grammar::atrule(atrule)?.descriptors.is_none() {
        return Some(GrammarError::Syntax(format!(
            "At-rule `@{atrule}` has no known descriptors"
        )));
    }
    grammar::atrule_descriptor(atrule, descriptor)
        .is_none()
        .then(|| GrammarError::Reference {
            kind: "Unknown at-rule descriptor",
            name: descriptor.to_owned(),
        })
}

/// css-tree `lexer.matchAtruleDescriptor(atrule, descriptor, value)`.
fn match_atrule_descriptor(atrule: &str, descriptor: &str, value: &Node) -> Outcome {
    if let Some(error) = check_atrule_descriptor_name(atrule, descriptor) {
        return Outcome::Error(error);
    }
    let syntax = grammar::atrule_descriptor(atrule, descriptor).expect("checked descriptor");
    let (text, tokens) = node_tokens(value);
    run_match(syntax, &tokens, &text, false)
}

fn string_matches(syntax: &str, text: &str) -> bool {
    matches!(
        run_match(syntax, &tokenize(text), text, false),
        Outcome::Matched
    )
}

/// css-tree `!lexer.matchType(name, generate(value)).error`.
pub(crate) fn match_type(name: &str, value: &Node) -> bool {
    let text = generate(value);
    match Lexer.type_def(name) {
        Some(crate::lexer::TypeDef::Syntax(syntax)) => string_matches(&syntax, &text),
        Some(crate::lexer::TypeDef::Generic(_)) => string_matches(&format!("<{name}>"), &text),
        None => false,
    }
}

/// css-tree `lexer.checkAtrulePrelude(atrule, prelude)`.
fn check_atrule_prelude(atrule: &str, prelude: Option<&Node>) -> Option<GrammarError> {
    if let Some(error) = check_atrule_name(atrule) {
        return Some(error);
    }
    let syntax = grammar::atrule(atrule)?.prelude.as_deref();
    match (syntax, prelude) {
        (None, Some(_)) => Some(GrammarError::Syntax(format!(
            "At-rule `@{atrule}` should not contain a prelude"
        ))),
        (Some(syntax), None) if !string_matches(syntax, "") => Some(GrammarError::Syntax(format!(
            "At-rule `@{atrule}` should contain a prelude"
        ))),
        _ => None,
    }
}

/// css-tree `lexer.matchAtrulePrelude(atrule, prelude)`.
fn match_atrule_prelude(atrule: &str, prelude: Option<&Node>) -> Outcome {
    if let Some(error) = check_atrule_prelude(atrule, prelude) {
        return Outcome::Error(error);
    }
    let Some(syntax) = grammar::atrule(atrule).and_then(|atrule| atrule.prelude.as_deref()) else {
        return Outcome::Matched;
    };
    let (text, tokens) = match prelude {
        Some(prelude) => node_tokens(prelude),
        None => (String::new(), Vec::new()),
    };
    run_match(syntax, &tokens, &text, false)
}

static VALUE_CACHE: LazyLock<Mutex<HashMap<String, Status>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

fn is_page_margin_box(name: &str) -> bool {
    let corner = |edge: &str| {
        ["left", "center", "right"]
            .iter()
            .any(|side| name == format!("{edge}-{side}") || name == format!("{edge}-{side}-corner"))
    };
    let side = |edge: &str| {
        ["top", "middle", "bottom"]
            .iter()
            .any(|side| name == format!("{edge}-{side}"))
    };
    corner("top") || corner("bottom") || side("left") || side("right")
}

/// The status of `value` for `property`, in the context of `at_rule` descriptors.
pub fn value_status(property: &str, value: &str, at_rule: Option<&str>) -> Status {
    let key = format!("{}\0{property}\0{value}", at_rule.unwrap_or_default());
    if let Some(status) = VALUE_CACHE
        .lock()
        .ok()
        .and_then(|cache| cache.get(&key).copied())
    {
        return status;
    }
    let status = compute_value_status(property, value, at_rule);
    if let Ok(mut cache) = VALUE_CACHE.lock() {
        if cache.len() >= 4096 {
            cache.clear();
        }
        cache.insert(key, status);
    }
    status
}

#[derive(Default)]
struct Walk {
    dependent: bool,
    unresolved: bool,
    unknown_capability: bool,
    invalid_repeat: bool,
    invalid_math: bool,
    unknown_math: bool,
}

fn walk_value(node: &Node, property: &str, keywords: CalcKeywords, state: &mut Walk) {
    match node {
        Node::Function { name, children } => {
            let lower = name.to_lowercase();
            match math_function_status(name, children, keywords) {
                Some(MathStatus::Invalid) => state.invalid_math = true,
                Some(MathStatus::Unknown) => state.unknown_math = true,
                _ => {}
            }
            if ["var", "env", "attr"].contains(&lower.as_str()) {
                state.dependent = true;
            }
            if state.dependent || !grammar::has_type(&format!("{lower}()")) {
                state.unresolved = true;
            }
            if lower == "repeat"
                && (property == "grid-template-columns" || property == "grid-template-rows")
            {
                match children.first() {
                    Some(Node::Number(count)) => {
                        let count: f64 = count.parse().unwrap_or(f64::NAN);
                        state.invalid_repeat |=
                            count.fract() != 0.0 || count <= 0.0 || count.is_nan();
                    }
                    Some(Node::Identifier(count)) => {
                        state.invalid_repeat |= !count.eq_ignore_ascii_case("auto-fill")
                            && !count.eq_ignore_ascii_case("auto-fit");
                    }
                    _ => {}
                }
            }
            let keywords = keywords.inside(name, children);
            for child in children {
                walk_value(child, property, keywords, state);
            }
        }
        Node::Identifier(name) => {
            if !is_known_keyword(name) {
                state.unresolved = true;
            }
        }
        Node::Dimension { unit, .. } => {
            if !is_known_unit(unit) {
                state.unresolved = true;
                state.unknown_capability = true;
            }
        }
        Node::Value(children) | Node::Parentheses(children) | Node::Brackets(children) => {
            for child in children {
                walk_value(child, property, keywords, state);
            }
        }
        _ => {}
    }
}

/// The status of a value the parser cannot read. The grammar can still accept its tokens, such
/// as those of a `<declaration-value>` descriptor. Functions define syntax of their own (`if()`,
/// `attr()` types), which is incomplete knowledge. Elsewhere, and in math functions, a value
/// only has component values, so any other token is a mismatch.
fn unreadable_status(value: &str, error: &ParseError, syntax: Option<&str>) -> Status {
    if !token_structure_is_valid(value) {
        return Status::Invalid;
    }
    if error.message == TOO_DEEP {
        return Status::Unknown;
    }
    let units: Vec<u16> = value.encode_utf16().collect();
    let mut functions: Vec<Option<bool>> = Vec::new();
    let mut has_math = false;
    for (ty, start, end) in tokenize_units(&units) {
        let math = ty == T::Function
            && is_math_function(&String::from_utf16_lossy(&units[start..end - 1]));
        has_math |= math;
        if start >= error.offset {
            continue;
        }
        match ty {
            T::Function => functions.push(Some(math)),
            T::LeftParenthesis | T::LeftSquareBracket | T::LeftCurlyBracket => functions.push(None),
            T::RightParenthesis | T::RightSquareBracket | T::RightCurlyBracket => {
                functions.pop();
            }
            _ => {}
        }
    }
    match functions.iter().rev().find_map(|function| *function) {
        Some(true) => Status::Invalid,
        // The grammar accepts any arguments of a math function.
        _ if syntax.is_some_and(|syntax| string_matches(syntax, value)) => {
            if has_math {
                Status::Unknown
            } else {
                Status::Valid
            }
        }
        Some(false) => Status::Unknown,
        None => Status::Invalid,
    }
}

fn compute_value_status(property: &str, value: &str, at_rule: Option<&str>) -> Status {
    if grammar::property(property).custom {
        return Status::Unknown;
    }
    let descriptor = at_rule.and_then(|at_rule| {
        grammar::atrule(at_rule)
            .and_then(|atrule| atrule.descriptors.as_ref())
            .and_then(|descriptors| descriptors.get(property))
    });
    // @page and its margin boxes also accept ordinary page properties.
    let page_context =
        at_rule.is_some_and(|at_rule| at_rule == "page" || is_page_margin_box(at_rule));
    let use_descriptor = at_rule.is_some() && (descriptor.is_some() || !page_context);
    let mut parser = Parser::new(value, true);
    let ast = match parser.value_context() {
        Ok(ast) => ast,
        Err(error) => {
            let syntax = if use_descriptor {
                descriptor.map(String::as_str)
            } else {
                grammar::property_syntax(property)
            };
            return unreadable_status(value, &error, syntax);
        }
    };
    let mut state = Walk {
        unresolved: if use_descriptor {
            descriptor.is_none()
        } else {
            grammar::property_syntax(property).is_none()
        },
        ..Walk::default()
    };
    walk_value(&ast, property, CalcKeywords::default(), &mut state);
    let outcome = |value: &Node| {
        if use_descriptor {
            match_atrule_descriptor(at_rule.expect("descriptor context"), property, value)
        } else {
            match_property(property, value)
        }
    };
    let matches = |value: &Node| matches!(outcome(value), Outcome::Matched);
    let (math_ast, math) = validate_math_types(&ast, &matches);
    state.invalid_math |= math == Some(MathStatus::Invalid);
    state.unknown_math |= math == Some(MathStatus::Unknown);
    let outcome = outcome(&math_ast);
    let known_match = matches!(outcome, Outcome::Matched);
    state.unresolved |= matches!(outcome, Outcome::Error(GrammarError::Unsupported(_)));
    // A proven result type in an otherwise known property grammar is a definite
    // mismatch. Unknown surrounding functions or keywords remain unknown.
    if math == Some(MathStatus::Valid)
        && !known_match
        && !state.unresolved
        && !state.unknown_capability
    {
        state.invalid_math = true;
    }
    if state.invalid_repeat || state.invalid_math {
        Status::Invalid
    } else if state.dependent || state.unknown_math || state.unknown_capability {
        Status::Unknown
    } else if known_match {
        Status::Valid
    } else if state.unresolved {
        Status::Unknown
    } else {
        Status::Invalid
    }
}

/// A declaration of a stylesheet and the status of its value.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeclarationValidation {
    pub property: String,
    pub value: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub at_rule: Option<String>,
    pub status: Status,
    /// UTF-16 offsets of the declaration.
    pub range: Range,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Range {
    pub start: usize,
    pub end: usize,
}

/// Visits declarations depth-first with the enclosing at-rule and rule, as css-tree's walker
/// reports them (`this.atrule`, `this.rule`).
fn walk_declarations<'a>(
    node: &'a Node,
    atrule: Option<&'a str>,
    in_rule: bool,
    visit: &mut dyn FnMut(&'a Node, Option<&'a str>, bool),
) {
    match node {
        Node::StyleSheet(children) | Node::Block { children, .. } => {
            for child in children {
                walk_declarations(child, atrule, in_rule, visit);
            }
        }
        Node::Atrule {
            name,
            block: Some(block),
            ..
        } => walk_declarations(block, Some(name), in_rule, visit),
        Node::Rule { block, .. } => walk_declarations(block, atrule, true, visit),
        Node::Declaration { .. } => visit(node, atrule, in_rule),
        _ => {}
    }
}

/// Every declaration of a stylesheet with the status of its value.
pub fn rule_declarations(text: &str) -> Vec<DeclarationValidation> {
    let mut parser = Parser::new(text, true);
    let ast = parser.stylesheet();
    let mut declarations = Vec::new();
    walk_declarations(&ast, None, false, &mut |node, atrule, in_rule| {
        let Node::Declaration {
            property,
            important,
            value,
            start,
            end,
            ..
        } = node
        else {
            return;
        };
        let value = generate(value);
        let at_rule = (!in_rule).then(|| atrule.map(str::to_lowercase)).flatten();
        // `!` only belongs to `!important`, in custom properties too.
        let status = if matches!(important, Important::Other(_)) {
            Status::Invalid
        } else {
            value_status(property, &value, at_rule.as_deref())
        };
        declarations.push(DeclarationValidation {
            property: property.clone(),
            value,
            at_rule,
            status,
            range: Range {
                start: *start,
                end: *end,
            },
        });
    });
    declarations
}

/// The token structure of CSS: balanced blocks, terminated strings and comments,
/// and no bad strings or urls. It is independent of grammars and browser support.
fn token_structure_is_valid(text: &str) -> bool {
    let units: Vec<u16> = text.encode_utf16().collect();
    let at = |offset: usize| units.get(offset).copied();
    let mut stack = Vec::new();
    let mut invalid = false;
    for (ty, start, end) in tokenize_units(&units) {
        match ty {
            T::Function | T::LeftParenthesis => stack.push(T::RightParenthesis),
            T::LeftSquareBracket => stack.push(T::RightSquareBracket),
            T::LeftCurlyBracket => stack.push(T::RightCurlyBracket),
            T::RightParenthesis | T::RightSquareBracket | T::RightCurlyBracket => {
                invalid |= stack.pop() != Some(ty);
            }
            T::BadString | T::BadUrl => invalid = true,
            T::Comment => {
                let end = end.min(units.len());
                invalid |= end < 2
                    || at(end - 2) != Some(u16::from(b'*'))
                    || at(end - 1) != Some(u16::from(b'/'));
            }
            T::String => invalid |= end < 1 || at(end - 1) != at(start) || end - start < 2,
            _ => {}
        }
    }
    !invalid && stack.is_empty()
}

/// The syntax status of CSS: `invalid` token structure, `unknown` when the parser
/// cannot read a construct (incomplete knowledge, not invalidity), else `valid`.
/// Rule and at-rule preludes are read as raw text.
pub fn syntax_status(text: &str) -> Status {
    if !token_structure_is_valid(text) {
        return Status::Invalid;
    }
    let mut parser = Parser::new(text, true);
    parser.stylesheet();
    if parser.errors.is_empty() {
        Status::Valid
    } else {
        Status::Unknown
    }
}

/// A grammar error of a stylesheet (`@master/css-tooling/css` `validateCSS`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CssError {
    pub name: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub property: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub atrule: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub descriptor: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<String>,
    /// The UTF-16 offset of a syntax error.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offset: Option<usize>,
}

fn grammar_error(error: GrammarError, target: &str, kind: &str) -> Option<CssError> {
    let name = match &error {
        GrammarError::Reference { .. } => "SyntaxReferenceError",
        GrammarError::Syntax(_) => "SyntaxError",
        GrammarError::Match(_) => "SyntaxMatchError",
        GrammarError::Unsupported(_) => return None,
    };
    let mismatch = matches!(&error, GrammarError::Match(error) if error.raw_message == "Mismatch");
    let message = error.message();
    let (message, details) = if mismatch {
        let message = match kind {
            "prelude" => format!("Invalid value for `@{target}` prelude"),
            "descriptor" => format!("Invalid value for `{target}` descriptor"),
            _ => format!("Invalid value for `{target}` property"),
        };
        (message, Some(error.message()))
    } else {
        (message, None)
    };
    Some(CssError {
        name: name.into(),
        message,
        property: None,
        atrule: None,
        descriptor: None,
        details,
        offset: None,
    })
}

fn validate_declaration(property: &str, value: &Node) -> Vec<CssError> {
    if grammar::property(property).custom {
        return Vec::new();
    }
    match match_property(property, value) {
        Outcome::Matched => Vec::new(),
        // The raw value may hold function syntax this grammar does not know.
        Outcome::Error(GrammarError::Match(error))
            if Parser::new(&error.css, true)
                .value_context()
                .is_err_and(|parse| {
                    unreadable_status(&error.css, &parse, None) == Status::Unknown
                }) =>
        {
            Vec::new()
        }
        Outcome::Error(error) => grammar_error(error, property, "property")
            .map(|error| CssError {
                property: Some(property.to_owned()),
                ..error
            })
            .into_iter()
            .collect(),
    }
}

/// The conditional and grouping at-rules, whose block reads like the block they are in.
const GROUP_ATRULES: [&str; 6] = [
    "media",
    "supports",
    "container",
    "layer",
    "scope",
    "starting-style",
];

/// The feature value blocks of `@font-feature-values`.
const FONT_FEATURE_ATRULES: [&str; 7] = [
    "stylistic",
    "historical-forms",
    "styleset",
    "character-variant",
    "swash",
    "ornaments",
    "annotation",
];

/// Whether a declaration of the at-rule `name` is a property rather than a descriptor.
fn is_page_property(name: &str, property: &str) -> bool {
    is_page_margin_box(name)
        || name == "page" && grammar::atrule_descriptor(name, property).is_none()
}

/// The errors of an at-rule in `owner`, the closest enclosing at-rule that is not a group.
fn validate_atrule(node: &Node, nested_in_rule: bool, owner: Option<&str>) -> Vec<CssError> {
    let Node::Atrule {
        name,
        prelude,
        block,
        ..
    } = node
    else {
        return Vec::new();
    };
    let atrule = Some(name.clone());
    let lower = name.to_lowercase();
    if owner == Some("font-feature-values") && FONT_FEATURE_ATRULES.contains(&lower.as_str()) {
        return Vec::new();
    }
    let margin_box = owner == Some("page") && is_page_margin_box(&lower);
    if !margin_box && let Some(error) = check_atrule_name(name) {
        return grammar_error(error, name, "atrule")
            .map(|error| CssError {
                atrule: atrule.clone(),
                ..error
            })
            .into_iter()
            .collect();
    }
    let mut errors = Vec::new();
    let prelude = prelude.as_deref();
    let prelude_error = if margin_box {
        None
    } else {
        check_atrule_prelude(name, prelude).or_else(|| match match_atrule_prelude(name, prelude) {
            Outcome::Matched => None,
            Outcome::Error(error) => Some(error),
        })
    };
    if let Some(error) = prelude_error.and_then(|error| grammar_error(error, name, "prelude")) {
        errors.push(CssError {
            atrule: atrule.clone(),
            ..error
        });
    }
    if let Some(block) = block.as_deref() {
        let Node::Block { children, .. } = block else {
            return errors;
        };
        let group = GROUP_ATRULES.contains(&lower.as_str());
        let style_context = nested_in_rule && group;
        // `@media` in a `@function` body holds the descriptors of the function.
        let name = if group && owner == Some("function") {
            "function"
        } else {
            name
        };
        for child in children {
            let Node::Declaration {
                property, value, ..
            } = child
            else {
                continue;
            };
            if style_context || is_page_property(&lower, property) {
                errors.extend(validate_declaration(property, value));
                continue;
            }
            // A `@function` body declares local variables beside its `result`.
            if name.eq_ignore_ascii_case("function") && grammar::property(property).custom {
                continue;
            }
            let error = check_atrule_descriptor_name(name, property).or_else(|| {
                match match_atrule_descriptor(name, property, value) {
                    Outcome::Matched => None,
                    Outcome::Error(error) => Some(error),
                }
            });
            if let Some(error) =
                error.and_then(|error| grammar_error(error, property, "descriptor"))
            {
                errors.push(CssError {
                    atrule: atrule.clone(),
                    descriptor: Some(property.clone()),
                    ..error
                });
            }
        }
    }
    errors
}

/// Every at-rule with whether a style rule encloses it and its `owner`; see [`validate_atrule`].
fn collect_atrules<'a>(
    node: &'a Node,
    in_rule: bool,
    owner: Option<&str>,
    out: &mut Vec<(&'a Node, bool, Option<String>)>,
) {
    match node {
        Node::StyleSheet(children) | Node::Block { children, .. } => {
            for child in children {
                collect_atrules(child, in_rule, owner, out);
            }
        }
        Node::Atrule { name, block, .. } => {
            out.push((node, in_rule, owner.map(str::to_owned)));
            if let Some(block) = block {
                let name = name.to_lowercase();
                let owner = if GROUP_ATRULES.contains(&name.as_str()) {
                    owner
                } else {
                    Some(name.as_str())
                };
                collect_atrules(block, in_rule, owner, out);
            }
        }
        Node::Rule { block, .. } => collect_atrules(block, true, None, out),
        _ => {}
    }
}

fn collect_rules<'a>(node: &'a Node, out: &mut Vec<&'a Node>) {
    match node {
        Node::StyleSheet(children) | Node::Block { children, .. } => {
            for child in children {
                collect_rules(child, out);
            }
        }
        Node::Atrule {
            block: Some(block), ..
        } => collect_rules(block, out),
        Node::Rule { block, .. } => {
            out.push(node);
            collect_rules(block, out);
        }
        _ => {}
    }
}

/// The grammar errors of a stylesheet: parse errors, then at-rule, then rule errors.
pub fn validate_css(text: &str) -> Vec<CssError> {
    let mut parser = Parser::new(text, false);
    let ast = parser.stylesheet();
    let mut errors: Vec<CssError> = parser
        .errors
        .iter()
        .map(|error| CssError {
            name: "SyntaxError".into(),
            message: error.message.clone(),
            property: None,
            atrule: None,
            descriptor: None,
            details: None,
            offset: Some(error.offset),
        })
        .collect();
    let mut atrules = Vec::new();
    collect_atrules(&ast, false, None, &mut atrules);
    for (atrule, in_rule, owner) in atrules {
        errors.extend(validate_atrule(atrule, in_rule, owner.as_deref()));
    }
    let mut rules = Vec::new();
    collect_rules(&ast, &mut rules);
    for rule in rules {
        let Node::Rule { block, .. } = rule else {
            continue;
        };
        let Node::Block { children, .. } = block.as_ref() else {
            continue;
        };
        for child in children {
            if let Node::Declaration {
                property, value, ..
            } = child
            {
                errors.extend(validate_declaration(property, value));
            }
        }
    }
    errors
}

/// The declarations of a stylesheet as written, by property; a later declaration
/// replaces an earlier one in its place.
pub fn parse_declarations(text: &str) -> Vec<(String, String)> {
    let mut parser = Parser::new(text, true);
    let ast = parser.stylesheet();
    let mut declarations: Vec<(String, String)> = Vec::new();
    walk_declarations(&ast, None, false, &mut |node, _, _| {
        let Node::Declaration {
            property,
            important,
            value_start,
            value_end,
            ..
        } = node
        else {
            return;
        };
        let mut text = parser_text(text, *value_start, *value_end);
        match important {
            Important::No => {}
            Important::Yes => text.push_str("!important"),
            Important::Other(name) => {
                text.push('!');
                text.push_str(name);
            }
        }
        match declarations.iter_mut().find(|(name, _)| name == property) {
            Some(entry) => entry.1 = text,
            None => declarations.push((property.clone(), text)),
        }
    });
    declarations
}

fn parser_text(text: &str, start: usize, end: usize) -> String {
    let units: Vec<u16> = text.encode_utf16().collect();
    String::from_utf16_lossy(&units[start.min(units.len())..end.min(units.len())])
}
