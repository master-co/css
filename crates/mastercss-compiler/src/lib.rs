#![forbid(unsafe_code)]

mod keyframes;
mod lower;
mod manifest;
mod mixins;
mod project_comparison;
mod utilities;
pub use project_comparison::{
    ProjectAsset, ProjectComparison, ProjectComparisonRequest, ProjectSnapshot, ProjectSource,
    compare_project_snapshots,
};

pub use lower::{
    LowerCssDirectivesOptions, LowerCssDirectivesRequest, LowerCssDirectivesResult,
    lower_css_directives, lower_css_directives_request, lower_css_directives_request_with_refs,
};
pub use manifest::{
    CompileDefaultPresetRequest, CompileDefaultPresetResult, CompileManifestOptions,
    CompileManifestResult, compile_default_preset_manifest, compile_manifest_input,
    compile_manifest_input_with_styles, normalize_default_manifest_for_json,
    normalize_manifest_for_json,
};

use std::collections::{HashMap, HashSet};
use std::convert::Infallible;

use cssparser::{BasicParseErrorKind, CowRcStr, ParseError, Parser, ParserState};
use lightningcss::declaration::DeclarationBlock;
use lightningcss::error::{PrinterError, PrinterErrorKind};
use lightningcss::printer::Printer;
use lightningcss::properties::Property;
use lightningcss::rules::CssRule;
use lightningcss::rules::style::StyleRule;
use lightningcss::selector::{Component, Selector};
use lightningcss::stylesheet::{ParserOptions, PrinterOptions, StyleSheet};
use lightningcss::traits::{AtRuleParser, ToCss};
use lightningcss::visit_types;
use lightningcss::visitor::{Visit, VisitTypes, Visitor};
use mastercss_lexer::{
    StandaloneCssDirectiveStatement, byte_to_utf16_offset, find_css_directive_ranges,
    find_css_import_statements, parse_css_import_source, remove_css_reference_statements,
    remove_standalone_css_directives, utf16_to_byte_offset,
};
use mastercss_schema::{
    CssDeclaration, CssDirectiveBlocklistEntry, CssDirectiveExtractionPolicy,
    CssDirectiveManifestInput, CssDirectiveReferenceStatement, CssDirectiveSourceReference,
    CssDirectiveStyleDefinition, CssOutputMapping, Diagnostic, ErrorCode, SourceLocation,
    SourceLocationRange, SourceRange,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectCssResult {
    #[serde(rename = "hasMasterCSSImport")]
    pub has_master_css_import: bool,
    pub has_master_entry: bool,
    pub directives: Vec<InspectCssDirective>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectCssDirective {
    pub name: String,
    pub range: SourceRange,
    pub prelude_range: SourceRange,
    pub has_block: bool,
    pub quoted_strings: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileNativeCssOptions {
    #[serde(default = "default_filename")]
    pub from: String,
    /// Stable host-provided source identity, independent of publication URLs.
    #[serde(default)]
    pub resource_owner: Option<String>,
    #[serde(default = "default_true", rename = "preserveNativeCSS")]
    pub preserve_native_css: bool,
    #[serde(default, rename = "pruneNativeCSS")]
    pub prune_native_css: bool,
    /// Preserve untouched native source for subsequent host transforms.
    #[serde(default)]
    pub preserve_native_source: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub classes: Option<Vec<String>>,
}

impl Default for CompileNativeCssOptions {
    fn default() -> Self {
        Self {
            from: default_filename(),
            resource_owner: None,
            preserve_native_css: true,
            prune_native_css: false,
            preserve_native_source: false,
            classes: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileNativeCssResult {
    #[serde(rename = "nativeCSS")]
    pub native_css: String,
    pub css: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileCssDirectivesResult {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub notices: Vec<mastercss_schema::CssDirectiveNotice>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub definition_sources: Vec<mastercss_schema::CssDefinitionSource>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub native_output: Option<NativeCssOutput>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub native_mappings: Vec<CssOutputMapping>,
    pub manifest_input: CssDirectiveManifestInput,
    pub extraction_policy: CssDirectiveExtractionPolicy,
    pub class_names: Vec<String>,
    pub native_class_names: Vec<String>,
    pub warnings: Vec<String>,
    #[serde(rename = "nativeCSS")]
    pub native_css: String,
    pub css: String,
    #[serde(rename = "generatedCSS")]
    pub generated_css: String,
    pub dependencies: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub style_definitions: Option<Vec<CssDirectiveStyleDefinition>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub references: Option<Vec<CssDirectiveReferenceStatement>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedCssImportGraph {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub source_mappings: Vec<CssOutputMapping>,
    pub source: String,
    pub dependencies: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub references: Vec<CssDirectiveReferenceStatement>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CssDependencyImport {
    pub start: u32,
    pub end: u32,
    pub statement: String,
    pub source: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CssDependencyAnalysis {
    pub source_without_references: String,
    pub imports: Vec<CssDependencyImport>,
    pub resources: Vec<CssResourceReference>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub uses_custom_media: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StandaloneDirectiveStatementIr {
    pub start: u32,
    pub end: u32,
    pub at_rule_name: String,
    pub name: String,
    pub statement: String,
    pub args: Vec<String>,
    pub modifiers: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StandaloneDirectiveAnalysis {
    pub code: String,
    pub statements: Vec<StandaloneDirectiveStatementIr>,
    pub extraction_policy: CssDirectiveExtractionPolicy,
}

pub fn analyze_standalone_directives(source: &str) -> StandaloneDirectiveAnalysis {
    let source = &*syntax::blank_byte_order_mark(source);
    let (code, statements) = remove_standalone_css_directives(source);
    let extraction_policy = extraction_policy_from_statements(&statements);
    StandaloneDirectiveAnalysis {
        code,
        statements: statements
            .into_iter()
            .map(|statement| StandaloneDirectiveStatementIr {
                start: statement.start,
                end: statement.end,
                at_rule_name: statement.at_rule_name,
                name: statement.name,
                statement: statement.statement,
                args: statement.args,
                modifiers: statement.modifiers,
            })
            .collect(),
        extraction_policy,
    }
}

pub fn analyze_css_dependencies(source: &str) -> CssDependencyAnalysis {
    let source = &*syntax::blank_byte_order_mark(source);
    let (source_without_references, _) = remove_css_reference_statements(source);
    let imports = stylesheet_graph::discover_source_imports(&source_without_references)
        .into_iter()
        .map(|import| CssDependencyImport {
            start: import.start,
            end: import.end,
            statement: import.statement,
            source: import.specifier,
        })
        .collect();
    CssDependencyAnalysis {
        uses_custom_media: custom_media::uses_native_alias(source).then_some(true),
        resources: analyze_css_resources(source),
        source_without_references,
        imports,
    }
}

pub fn merge_extraction_policies(
    policies: &[CssDirectiveExtractionPolicy],
) -> CssDirectiveExtractionPolicy {
    let mut merged = CssDirectiveExtractionPolicy::default();
    for policy in policies {
        for value in &policy.include {
            if !merged.include.contains(value) {
                merged.include.push(value.clone());
            }
        }
        for value in &policy.exclude {
            if !merged.exclude.contains(value) {
                merged.exclude.push(value.clone());
            }
        }
        for value in &policy.safelist {
            if !merged.safelist.contains(value) {
                merged.safelist.push(value.clone());
            }
        }
        for value in &policy.blocklist {
            if !merged.blocklist.contains(value) {
                merged.blocklist.push(value.clone());
            }
        }
        for value in &policy.safelist_keyframes {
            if !merged.safelist_keyframes.contains(value) {
                merged.safelist_keyframes.push(value.clone());
            }
        }
        merged.preserve_native |= policy.preserve_native;
    }
    merged
}

pub trait CssImportProvider {
    type Error: std::fmt::Display;

    fn load(&self, id: &str) -> Result<String, Self::Error>;

    /// Returns `None` for imports that should remain native CSS imports.
    fn resolve(&self, specifier: &str, from: &str) -> Result<Option<String>, Self::Error>;
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CssImportGraphEdge {
    pub from: String,
    pub specifier: String,
    pub resolved: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CssImportGraphRequest {
    #[serde(default)]
    pub resource_owners: HashMap<String, String>,
    pub entry: String,
    pub files: HashMap<String, String>,
    #[serde(default)]
    pub edges: Vec<CssImportGraphEdge>,
}

struct PreparedCssImportProvider<'a> {
    request: &'a CssImportGraphRequest,
}

impl CssImportProvider for PreparedCssImportProvider<'_> {
    type Error = String;

    fn load(&self, id: &str) -> Result<String, Self::Error> {
        self.request
            .files
            .get(id)
            .cloned()
            .ok_or_else(|| format!("Prepared CSS resource is missing: {id}"))
    }

    fn resolve(&self, specifier: &str, from: &str) -> Result<Option<String>, Self::Error> {
        Ok(self
            .request
            .edges
            .iter()
            .find(|edge| edge.from == from && edge.specifier == specifier)
            .map(|edge| edge.resolved.clone()))
    }
}

#[derive(Debug, Error)]
pub enum CompilerError {
    #[error("{message}")]
    Parse {
        message: String,
        filename: String,
        range: Option<SourceRange>,
    },
    #[error("{message}")]
    Print { message: String, filename: String },
    #[error("{message}")]
    Directive {
        message: String,
        filename: String,
        range: Option<SourceRange>,
    },
    #[error("{message}")]
    DirectiveDiagnostic {
        code: ErrorCode,
        message: String,
        filename: String,
        range: Option<SourceRange>,
    },
    #[error("{message}")]
    Import { message: String, filename: String },
}

impl CompilerError {
    pub fn diagnostic(&self) -> Diagnostic {
        match self {
            Self::Parse {
                message,
                filename,
                range,
            } => Diagnostic {
                phase: mastercss_schema::DiagnosticPhase::Compiler,
                severity: mastercss_schema::DiagnosticSeverity::Error,
                code: ErrorCode::CssParseError,
                message: message.clone(),
                source: Some(filename.clone()),
                range: range.clone(),
                notes: vec![],
            },
            Self::Print { message, filename } => Diagnostic {
                phase: mastercss_schema::DiagnosticPhase::Compiler,
                severity: mastercss_schema::DiagnosticSeverity::Error,
                code: ErrorCode::CssPrintError,
                message: message.clone(),
                source: Some(filename.clone()),
                range: None,
                notes: vec![],
            },
            Self::Directive {
                message,
                filename,
                range,
            } => Diagnostic {
                phase: mastercss_schema::DiagnosticPhase::Compiler,
                severity: mastercss_schema::DiagnosticSeverity::Error,
                code: ErrorCode::CssDirectiveError,
                message: message.clone(),
                source: Some(filename.clone()),
                range: range.clone(),
                notes: vec![],
            },
            Self::DirectiveDiagnostic {
                code,
                message,
                filename,
                range,
            } => Diagnostic {
                phase: mastercss_schema::DiagnosticPhase::Compiler,
                severity: mastercss_schema::DiagnosticSeverity::Error,
                code: *code,
                message: message.clone(),
                source: Some(filename.clone()),
                range: range.clone(),
                notes: vec![],
            },
            Self::Import { message, filename } => Diagnostic {
                phase: mastercss_schema::DiagnosticPhase::Compiler,
                severity: mastercss_schema::DiagnosticSeverity::Error,
                code: ErrorCode::CssImportError,
                message: message.clone(),
                source: Some(filename.clone()),
                range: None,
                notes: vec![],
            },
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ThemePrelude {
    parts: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DirectiveName {
    Theme,
    Mixin,
    Apply,
    Utility,
}

impl DirectiveName {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Theme => "theme",
            Self::Utility => "utility",
            Self::Mixin => "mixin",
            Self::Apply => "apply",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ThemeAtRule {
    name: DirectiveName,
    prelude: ThemePrelude,
    body: Option<String>,
    start_byte: usize,
    body_start_byte: Option<usize>,
}

#[derive(Debug, Default)]
struct ThemeAtRuleParser {
    nested_directive: Option<(usize, DirectiveName)>,
}

impl<'i> AtRuleParser<'i> for ThemeAtRuleParser {
    type Prelude = ThemePrelude;
    type AtRule = ThemeAtRule;
    type Error = Infallible;

    fn parse_prelude<'t>(
        &mut self,
        name: CowRcStr<'i>,
        input: &mut Parser<'i, 't>,
        _options: &ParserOptions<'i>,
    ) -> Result<Self::Prelude, ParseError<'i, Self::Error>> {
        let directive_name = match name.as_ref() {
            name if name.eq_ignore_ascii_case("theme") => DirectiveName::Theme,
            name if name.eq_ignore_ascii_case("utility") => DirectiveName::Utility,
            name if name.eq_ignore_ascii_case("mixin") => DirectiveName::Mixin,
            name if name.eq_ignore_ascii_case("apply") => DirectiveName::Apply,
            _ => return Err(input.new_error(BasicParseErrorKind::AtRuleInvalid(name))),
        };
        let mut parts = Vec::new();
        if matches!(
            directive_name,
            DirectiveName::Utility | DirectiveName::Mixin | DirectiveName::Apply
        ) {
            let start = input.position();
            while input.next_including_whitespace_and_comments().is_ok() {}
            parts.push(input.slice_from(start).trim().to_owned());
        } else {
            while !input.is_exhausted() {
                parts.push(input.expect_ident_cloned()?.to_string());
            }
        }
        parts.insert(0, directive_name.as_str().to_owned());
        Ok(ThemePrelude { parts })
    }

    fn rule_without_block(
        &mut self,
        prelude: Self::Prelude,
        start: &ParserState,
        _options: &ParserOptions<'i>,
        is_nested: bool,
    ) -> Result<Self::AtRule, ()> {
        let name = directive_name_from_prelude(&prelude);
        let prelude = ThemePrelude {
            parts: prelude.parts.into_iter().skip(1).collect(),
        };
        if is_nested && name != DirectiveName::Apply {
            self.nested_directive = Some((start.position().byte_index(), name));
        }
        Ok(ThemeAtRule {
            name,
            prelude,
            body: None,
            start_byte: start.position().byte_index(),
            body_start_byte: None,
        })
    }

    fn parse_block<'t>(
        &mut self,
        prelude: Self::Prelude,
        start: &ParserState,
        input: &mut Parser<'i, 't>,
        _options: &ParserOptions<'i>,
        is_nested: bool,
    ) -> Result<Self::AtRule, ParseError<'i, Self::Error>> {
        let name = directive_name_from_prelude(&prelude);
        let prelude = ThemePrelude {
            parts: prelude.parts.into_iter().skip(1).collect(),
        };
        if is_nested && name != DirectiveName::Apply {
            self.nested_directive = Some((start.position().byte_index(), name));
        }
        let body_start = input.position();
        while input.next_including_whitespace_and_comments().is_ok() {}
        Ok(ThemeAtRule {
            name,
            prelude,
            body: Some(input.slice_from(body_start).to_owned()),
            start_byte: start.position().byte_index(),
            body_start_byte: Some(body_start.byte_index()),
        })
    }
}

fn directive_name_from_prelude(prelude: &ThemePrelude) -> DirectiveName {
    match prelude.parts.first().map(String::as_str) {
        Some("utility") => DirectiveName::Utility,
        Some("mixin") => DirectiveName::Mixin,
        Some("apply") => DirectiveName::Apply,
        _ => DirectiveName::Theme,
    }
}

impl ToCss for ThemeAtRule {
    fn to_css<W: std::fmt::Write>(&self, _dest: &mut Printer<W>) -> Result<(), PrinterError> {
        Err(PrinterError {
            kind: PrinterErrorKind::FmtError,
            loc: None,
        })
    }
}

impl<'i, V: Visitor<'i, ThemeAtRule>> Visit<'i, ThemeAtRule, V> for ThemeAtRule {
    const CHILD_TYPES: VisitTypes = VisitTypes::empty();

    fn visit_children(&mut self, _visitor: &mut V) -> Result<(), V::Error> {
        Ok(())
    }
}

#[derive(Debug, Default)]
struct NativeClassNameCollector {
    class_names: Vec<String>,
}

impl NativeClassNameCollector {
    /// The visitor does not enter the selector arguments of a selector.
    fn collect(&mut self, selector: &Selector<'_>) {
        for component in selector.iter_raw_match_order() {
            let nested = match component {
                Component::Class(name) => {
                    let name = name.0.to_string();
                    if !self.class_names.contains(&name) {
                        self.class_names.push(name);
                    }
                    continue;
                }
                Component::Is(selectors)
                | Component::Where(selectors)
                | Component::Any(_, selectors)
                | Component::Negation(selectors)
                | Component::Has(selectors) => &**selectors,
                Component::NthOf(nth) => nth.selectors(),
                Component::Host(Some(selector)) | Component::Slotted(selector) => {
                    std::slice::from_ref(selector)
                }
                _ => continue,
            };
            for selector in nested {
                self.collect(selector);
            }
        }
    }
}

impl<'i> Visitor<'i, ThemeAtRule> for NativeClassNameCollector {
    type Error = Infallible;

    fn visit_types(&self) -> VisitTypes {
        visit_types!(SELECTORS)
    }

    fn visit_selector(&mut self, selector: &mut Selector<'i>) -> Result<(), Self::Error> {
        self.collect(selector);
        selector.visit_children(self)
    }
}

fn selector_matches_class_filter(selector: &Selector<'_>, classes: &HashSet<String>) -> bool {
    let mut has_class = false;
    for component in selector.iter_raw_match_order() {
        if let Component::Class(name) = component {
            has_class = true;
            if classes.contains(name.0.as_ref()) {
                return true;
            }
        }
    }
    !has_class
}

fn filter_native_css_rules<'i, R>(
    rules: Vec<CssRule<'i, R>>,
    classes: &HashSet<String>,
) -> Vec<CssRule<'i, R>> {
    rules
        .into_iter()
        .filter_map(|rule| match rule {
            CssRule::Style(mut rule) => {
                rule.selectors
                    .0
                    .retain(|selector| selector_matches_class_filter(selector, classes));
                rule.rules.0 = filter_native_css_rules(rule.rules.0, classes);
                (!rule.selectors.0.is_empty()).then_some(CssRule::Style(rule))
            }
            CssRule::Media(mut rule) => {
                rule.rules.0 = filter_native_css_rules(rule.rules.0, classes);
                (!rule.rules.0.is_empty()).then_some(CssRule::Media(rule))
            }
            CssRule::Supports(mut rule) => {
                rule.rules.0 = filter_native_css_rules(rule.rules.0, classes);
                (!rule.rules.0.is_empty()).then_some(CssRule::Supports(rule))
            }
            CssRule::MozDocument(mut rule) => {
                rule.rules.0 = filter_native_css_rules(rule.rules.0, classes);
                (!rule.rules.0.is_empty()).then_some(CssRule::MozDocument(rule))
            }
            CssRule::Nesting(mut rule) => {
                rule.style
                    .selectors
                    .0
                    .retain(|selector| selector_matches_class_filter(selector, classes));
                rule.style.rules.0 = filter_native_css_rules(rule.style.rules.0, classes);
                (!rule.style.selectors.0.is_empty()).then_some(CssRule::Nesting(rule))
            }
            CssRule::LayerBlock(mut rule) => {
                rule.rules.0 = filter_native_css_rules(rule.rules.0, classes);
                // The first block of a named layer sets its order, even when empty.
                (rule.name.is_some() || !rule.rules.0.is_empty())
                    .then_some(CssRule::LayerBlock(rule))
            }
            CssRule::Container(mut rule) => {
                rule.rules.0 = filter_native_css_rules(rule.rules.0, classes);
                (!rule.rules.0.is_empty()).then_some(CssRule::Container(rule))
            }
            CssRule::Scope(mut rule) => {
                rule.rules.0 = filter_native_css_rules(rule.rules.0, classes);
                (!rule.rules.0.is_empty()).then_some(CssRule::Scope(rule))
            }
            CssRule::StartingStyle(mut rule) => {
                rule.rules.0 = filter_native_css_rules(rule.rules.0, classes);
                (!rule.rules.0.is_empty()).then_some(CssRule::StartingStyle(rule))
            }
            rule => Some(rule),
        })
        .collect()
}

/// Drop rules that print no declarations. Unlike lightningcss `minify`, this
/// keeps every authored declaration: without browser targets, minification
/// would merge vendor-prefixed pairs and progressive fallbacks such as
/// `height:100vh;height:100dvh` into their last declaration. Layer blocks stay,
/// even when empty, because they establish layer order.
fn remove_empty_native_rules<R>(rules: &mut Vec<CssRule<'_, R>>) {
    rules.retain_mut(|rule| match rule {
        CssRule::Style(rule) => {
            remove_empty_native_rules(&mut rule.rules.0);
            !rule.is_empty()
        }
        CssRule::Nesting(rule) => {
            remove_empty_native_rules(&mut rule.style.rules.0);
            !rule.style.is_empty()
        }
        CssRule::LayerBlock(rule) => {
            remove_empty_native_rules(&mut rule.rules.0);
            true
        }
        CssRule::Media(rule) => {
            remove_empty_native_rules(&mut rule.rules.0);
            !rule.rules.0.is_empty()
        }
        CssRule::Supports(rule) => {
            remove_empty_native_rules(&mut rule.rules.0);
            !rule.rules.0.is_empty()
        }
        CssRule::MozDocument(rule) => {
            remove_empty_native_rules(&mut rule.rules.0);
            !rule.rules.0.is_empty()
        }
        CssRule::Container(rule) => {
            remove_empty_native_rules(&mut rule.rules.0);
            !rule.rules.0.is_empty()
        }
        CssRule::Scope(rule) => {
            remove_empty_native_rules(&mut rule.rules.0);
            !rule.rules.0.is_empty()
        }
        CssRule::StartingStyle(rule) => {
            remove_empty_native_rules(&mut rule.rules.0);
            !rule.rules.0.is_empty()
        }
        _ => true,
    });
}

mod compiled_stylesheet_graph;
mod custom_container;
mod custom_media;
mod directives;
mod import_order;
mod imports;
mod native_conditionals;
mod native_keyframes;
mod native_output;
mod native_source;
pub use native_output::{NativeCssOutput, NativeCssOutputSlot};
mod graph_inline;
mod graph_memo;
mod manifest_store;
pub use manifest_store::{
    StoredManifest, UNKNOWN_MANIFEST_REFERENCE, claim_manifest, manifest_json, register_manifest,
    register_manifest_json, stored_manifest,
};
mod native_style;
mod output_edits;
pub use graph_inline::{CompileCssStylesheetGraphInput, compile_css_stylesheet_graph_input};
pub use graph_memo::{CompileCssStylesheetGraphJsonError, compile_css_stylesheet_graph_json};
mod output_mappings;
mod pattern;
mod protected_syntax;
mod source_index;
mod source_spans;
mod statement_directives;
mod stylesheet_bundle;
mod stylesheet_bundle_api;
mod stylesheet_bundle_context;
mod stylesheet_graph;
mod stylesheet_inline;
mod stylesheet_resources;
pub use stylesheet_resources::{CssResourceReference, analyze_css_resources};
mod native_selectors;
mod syntax;
mod theme;

pub(crate) use imports::{default_filename, default_true, extraction_policy_from_statements};
pub(crate) use native_selectors::{
    combine_managed_selectors, printed_selectors, validate_contents_placement,
};
pub(crate) use native_style::{
    NativeStyleContext, lower_native_style_rule, native_rule_list_has_directives,
};
pub(crate) use pattern::{css_block_end, css_statement_delimiter, minified_css};
pub(crate) use syntax::{
    css_comment_end, css_escape_end, css_quote_end, declaration_name, directive_error,
    next_char_end, ranged_directive_diagnostic,
};
pub(crate) use theme::lower_theme_rule;

pub use compiled_stylesheet_graph::{
    CompileCssStylesheetGraphRequest, CompiledCssStylesheet, CompiledCssStylesheetGraph,
    compile_css_stylesheet_graph,
};
pub use directives::{compile_css_directives, has_local_style_directives};
pub use imports::{
    compile_native_css, inspect_css, resolve_css_import_graph, resolve_prepared_css_import_graph,
};
pub use stylesheet_bundle::{CssBundleGraph, CssBundleSource, compose_css_bundle_graph};
pub use stylesheet_bundle_api::{
    CssBundleManagedStylesheets, PrepareCssStylesheetBundleRequest,
    RenderCssStylesheetBundleRequest, prepare_css_stylesheet_bundle, render_css_stylesheet_bundle,
};
pub use stylesheet_bundle_context::relocate_css_bundle_resources;
pub use stylesheet_graph::{
    CssStylesheetAsset, CssStylesheetGraph, CssStylesheetImport, CssStylesheetNode,
    render_css_stylesheet_graph, resolve_css_stylesheet_graph,
    resolve_prepared_css_stylesheet_graph,
};

#[cfg(test)]
mod tests;
#[cfg(test)]
mod theme_tests;

mod declarations;
mod definition_sources;
use declarations::{collect_ordered_declarations, preserve_ordered_literal_spelling};
