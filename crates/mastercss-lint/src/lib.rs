#![forbid(unsafe_code)]

mod class_list;
mod corrections;
mod design_system;
mod suggest;
pub use design_system::{
    DesignSystemCollision, DesignSystemCoverage, DesignSystemDiagnostic, DesignSystemReport,
    DesignSystemRequest, DesignSystemStylesheet, DesignSystemSummary, DesignSystemToken,
    DesignTokenMetadata, StylesheetAncestor, StylesheetTokenReference,
};
pub use suggest::{ClassSuggestions, SuggestedDeclaration, SuggestionVerification};

use mastercss_engine::{ClassSemanticInspection, EngineError, EngineSession, natural_compare};
use mastercss_schema::{
    GeneratedRuleIr, LINT_BATCH_VERSION, NativeDeclarationCandidateIr, SourceRange,
    UtilityLayerName, ValidatorBatchIr,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

const UNKNOWN_PROPERTY_GROUP_ORDER: u8 = 99;
const UNKNOWN_PROPERTY_ORDER: u8 = 99;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassConflictIr {
    pub class_name: String,
    pub conflicts: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PartialClassConflictIr {
    pub class_name: String,
    pub conflict: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LintEditIr {
    pub range: SourceRange,
    pub text: String,
    pub scope: LintEditScope,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum LintEditScope {
    ClassList,
    Directive,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LintDiagnosticIr {
    pub rule_id: String,
    pub code: String,
    pub message: String,
    pub range: SourceRange,
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    pub data: serde_json::Map<String, Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fix: Option<LintEditIr>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LintClassListIr {
    pub version: u32,
    pub analysis: LintBatchIr,
    pub diagnostics: Vec<LintDiagnosticIr>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sort_edit: Option<LintEditIr>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conflict_edit: Option<LintEditIr>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conflict_range: Option<SourceRange>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawValueCandidateIr {
    pub class_name: String,
    pub key: String,
    pub segments: Vec<String>,
    pub properties: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawValueCandidatesIr {
    pub version: u32,
    pub candidates: Vec<RawValueCandidateIr>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LintHostValidationIr {
    pub invalid_generated_classes: Vec<String>,
    pub validation_errors: Vec<Vec<String>>,
}

pub fn classify_host_rule_validation(
    batch: &ValidatorBatchIr,
    rule_errors: &[Vec<Vec<String>>],
) -> LintHostValidationIr {
    let validation_errors = batch
        .classes
        .iter()
        .enumerate()
        .map(|(class_index, class_result)| {
            if class_result.match_status != mastercss_schema::MatchStatus::Matched {
                return Vec::new();
            }
            class_result
                .rules
                .iter()
                .enumerate()
                .flat_map(|(rule_index, _)| {
                    rule_errors
                        .get(class_index)
                        .and_then(|errors| errors.get(rule_index))
                        .cloned()
                        .unwrap_or_else(|| vec!["Host CSS validation result is missing.".into()])
                })
                .collect()
        })
        .collect::<Vec<Vec<String>>>();
    let invalid_generated_classes = batch
        .classes
        .iter()
        .enumerate()
        .filter(|(index, class_result)| {
            class_result.match_status == mastercss_schema::MatchStatus::Matched
                && !validation_errors[*index].is_empty()
        })
        .map(|(_, class_result)| class_result.class_name.clone())
        .collect();
    LintHostValidationIr {
        invalid_generated_classes,
        validation_errors,
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CanonicalClassNameOptions {
    #[serde(default = "default_true")]
    pub prefer_static_utilities: bool,
    #[serde(default = "default_true")]
    pub prefer_composition_utilities: bool,
}

impl Default for CanonicalClassNameOptions {
    fn default() -> Self {
        Self {
            prefer_static_utilities: true,
            prefer_composition_utilities: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CanonicalClassSuggestionIr {
    pub class_name: String,
    pub recommended: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CanonicalClassSuggestionsIr {
    pub version: u32,
    pub suggestions: Vec<CanonicalClassSuggestionIr>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CanonicalClassGroupSuggestionIr {
    pub class_names: Vec<String>,
    pub recommended: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CanonicalClassGroupSuggestionsIr {
    pub version: u32,
    pub suggestions: Vec<CanonicalClassGroupSuggestionIr>,
}

/// Shared wire policy for class and authored-stylesheet lint, compiled in its
/// semantic owner rather than independently in native/Wasm host adapters.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RawValuePolicyRequest {
    #[serde(default)]
    pub allow_raw_values: bool,
    #[serde(default)]
    pub allow_properties: Vec<String>,
    #[serde(default)]
    pub require_properties: Vec<String>,
    #[serde(default)]
    pub allowed_patterns: Vec<String>,
}

impl RawValuePolicyRequest {
    pub fn compile(&self) -> Result<RawValuePolicy, String> {
        let mut policy = RawValuePolicy::new(
            self.allow_raw_values,
            self.allow_properties.clone(),
            self.allowed_patterns.clone(),
        )?;
        policy.require_properties = self.require_properties.clone();
        Ok(policy)
    }
}

#[derive(Debug, Clone, Default)]
pub struct RawValuePolicy {
    pub allow_raw_values: bool,
    pub allow_properties: Vec<String>,
    pub require_properties: Vec<String>,
    pub allowed_patterns: Vec<regex::Regex>,
}

impl RawValuePolicy {
    /// Shared class/native-declaration policy; callers supply syntactic segments.
    pub(crate) fn unapproved_value(&self, candidate: &RawValueCandidateIr) -> Option<String> {
        if self.allow_raw_values
            || (!self.require_properties.is_empty()
                && !candidate
                    .properties
                    .iter()
                    .any(|property| self.require_properties.contains(property)))
            || self.allow_properties.contains(&candidate.key)
            || candidate
                .properties
                .iter()
                .any(|property| self.allow_properties.contains(property))
        {
            return None;
        }
        let value = candidate
            .segments
            .iter()
            .filter(|segment| {
                !self
                    .allowed_patterns
                    .iter()
                    .any(|pattern| pattern.is_match(segment))
            })
            .map(String::as_str)
            .collect::<Vec<_>>()
            .join("_");
        (!value.is_empty()).then_some(value)
    }

    pub fn new(
        allow_raw_values: bool,
        allow_properties: Vec<String>,
        allowed_patterns: Vec<String>,
    ) -> Result<Self, String> {
        let allowed_patterns = allowed_patterns
            .into_iter()
            .map(|pattern| {
                regex::Regex::new(&pattern)
                    .map_err(|error| format!("Invalid lint allowed pattern {pattern:?}: {error}"))
            })
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Self {
            allow_raw_values,
            allow_properties,
            require_properties: Vec::new(),
            allowed_patterns,
        })
    }
}

/// Wire policy for `prefer-component-classes`: how many classes in one list may style other
/// elements through a combinator before the list should become a component class.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RemoteStylingPolicy {
    #[serde(default = "RemoteStylingPolicy::default_max")]
    pub max: u32,
}

impl RemoteStylingPolicy {
    pub const DEFAULT_MAX: u32 = 3;

    fn default_max() -> u32 {
        Self::DEFAULT_MAX
    }
}

impl Default for RemoteStylingPolicy {
    fn default() -> Self {
        Self {
            max: Self::DEFAULT_MAX,
        }
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct LintClassListPolicy<'a> {
    pub validation_errors: &'a [Vec<String>],
    pub disallow_unknown_class: bool,
    pub raw_value_policy: Option<&'a RawValuePolicy>,
    pub remote_styling_policy: Option<&'a RemoteStylingPolicy>,
    pub canonical_options: Option<&'a CanonicalClassNameOptions>,
    /// Classes the same element always receives from its other class lists,
    /// such as the static `class` beside a `:class` binding.
    pub element_class_names: &'a [String],
    /// Whether this class list only applies under a condition, such as an
    /// object key or a conditional array entry of a class binding.
    pub conditional: bool,
    /// Report pre-2.0 `property:value` classes with their 2.0 spelling.
    pub legacy_classes: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LintBatchIr {
    pub version: u32,
    pub sorted_class_names: Vec<String>,
    pub conflicts: Vec<ClassConflictIr>,
    pub partial_conflicts: Vec<PartialClassConflictIr>,
}

#[derive(Debug)]
pub struct LintSession {
    engine: EngineSession,
    canonical_index: CanonicalRecommendationIndex,
    correction_index: std::sync::OnceLock<corrections::CorrectionIndex>,
}

#[derive(Debug, Default)]
struct CanonicalRecommendationIndex {
    static_candidates_by_signature: HashMap<String, Vec<String>>,
}

#[derive(Debug)]
struct CanonicalClassParts {
    base: String,
    suffix: String,
    value: Option<String>,
}

#[derive(Debug)]
struct CanonicalCandidate {
    class_name: String,
    order: u8,
}

#[derive(Debug)]
struct CanonicalGroupEntry {
    index: usize,
    class_name: String,
    canonical_class_name: String,
    value: String,
    suffix: String,
    property: String,
    declarations: Vec<(String, String)>,
    rule: GeneratedRuleIr,
}

#[derive(Debug, Clone, Copy)]
struct CompositionRecipe {
    properties: [&'static str; 2],
    target_key: &'static str,
    equivalent_property: Option<(&'static str, [&'static str; 2])>,
}

const COMPOSITION_RECIPES: [CompositionRecipe; 7] = [
    CompositionRecipe {
        properties: ["width", "height"],
        target_key: "size",
        equivalent_property: None,
    },
    CompositionRecipe {
        properties: ["min-width", "min-height"],
        target_key: "min-size",
        equivalent_property: None,
    },
    CompositionRecipe {
        properties: ["max-width", "max-height"],
        target_key: "max-size",
        equivalent_property: None,
    },
    CompositionRecipe {
        properties: ["margin-top", "margin-bottom"],
        target_key: "my",
        equivalent_property: Some(("margin-block", ["margin-top", "margin-bottom"])),
    },
    CompositionRecipe {
        properties: ["margin-left", "margin-right"],
        target_key: "mx",
        equivalent_property: Some(("margin-inline", ["margin-left", "margin-right"])),
    },
    CompositionRecipe {
        properties: ["padding-top", "padding-bottom"],
        target_key: "py",
        equivalent_property: Some(("padding-block", ["padding-top", "padding-bottom"])),
    },
    CompositionRecipe {
        properties: ["padding-left", "padding-right"],
        target_key: "px",
        equivalent_property: Some(("padding-inline", ["padding-left", "padding-right"])),
    },
];

const fn default_true() -> bool {
    true
}

#[derive(Debug, Clone)]
struct ClassDescriptor {
    class_name: String,
    matched: bool,
    rule: Option<GeneratedRuleIr>,
    valid_for_conflicts: bool,
    /// Whether the rule's declarations are `!important`. A rule that mixes both
    /// wins and loses at once, so it is not valid for conflicts.
    important: bool,
    properties: Vec<String>,
    declarations: Vec<(String, String)>,
    group: u8,
    property_order: u8,
    type_order: u8,
}

mod composition;
mod conflicts;
mod legacy;
mod order;
mod partial_conflicts;
mod recommendation;
mod session;
mod session_canonical;
mod session_native;

pub(crate) use composition::{
    matching_composition_recipe, merge_group_declarations, normalize_composition_declarations,
    push_index_value,
};
pub(crate) use conflicts::{
    collect_rule_declarations, compare_cascade, equal_rule_scope, find_conflicts, sort_descriptors,
    split_top_level,
};
pub(crate) use order::{compare_condition_features, get_property_order};
pub(crate) use partial_conflicts::find_partial_conflicts;
pub(crate) use recommendation::{
    build_canonical_recommendation_index, canonical_class_parts, has_same_canonical_rule_shape,
    push_canonical_candidate, rules_declaration_signature,
};

#[cfg(test)]
mod tests;
