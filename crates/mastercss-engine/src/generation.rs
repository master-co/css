use super::{
    EngineCompositionRuleIr, EngineSession, GeneratedRuleIr, GeneratedRuleNodeIr, HashSet,
    RulePriorityIr, StateBranch, StoredRule, UtilityDefinition, UtilityLayerName, UtilityMatch,
    collect_css_variable_names, composition_conditions, composition_selector, create_selector_text,
    emit_declarations, parse_serialized_declarations, resolve_state_branches, selector_priority,
    wrap_raw_conditions, wrap_state_conditions,
};
use mastercss_lexer::concat_text;

/// One emitted state branch of a class, shared by rule and composition generation.
struct GeneratedBranch<'a> {
    utility: &'a UtilityDefinition,
    matched: &'a UtilityMatch,
    branch: StateBranch,
    key: String,
    layer: UtilityLayerName,
    emitted_rules: Vec<(usize, String, Option<String>, Vec<String>)>,
    sort_tier: i32,
    priority: RulePriorityIr,
}

impl EngineSession {
    pub(crate) fn generate_composition_rules(
        &self,
        class_name: &str,
    ) -> Vec<EngineCompositionRuleIr> {
        if let Some(result) = self.application_rules(class_name) {
            return result.unwrap_or_default();
        }
        let mut rules = self.generate_composition_rules_raw(class_name);
        for declaration in rules.iter_mut().flat_map(|rule| &mut rule.declarations) {
            if let Some(value) = declaration.value.as_str() {
                declaration.value = super::inline_theme::substitute(value, &self.compiled).into();
            }
        }
        rules
    }

    pub(crate) fn generate_composition_rules_raw(
        &self,
        class_name: &str,
    ) -> Vec<EngineCompositionRuleIr> {
        if let Some(result) = self.application_rules(class_name) {
            return result.unwrap_or_default();
        }
        if !super::valid_class_structure(class_name) {
            return Vec::new();
        }
        let mut generated = Vec::new();
        self.generated_branches(class_name, |generated_branch| {
            let GeneratedBranch {
                utility,
                branch,
                key,
                layer,
                emitted_rules,
                sort_tier,
                priority,
                ..
            } = generated_branch;
            let base_selector = composition_selector(&branch, &self.compiled);
            let branch_conditions = composition_conditions(&branch);
            for (_, declarations, rule_selector, rule_conditions) in emitted_rules {
                let selector = rule_selector
                    .as_deref()
                    .map(|template| {
                        mastercss_lexer::replace_nesting_selector(template, &base_selector)
                            .unwrap_or_else(|| template.to_owned())
                    })
                    .unwrap_or_else(|| base_selector.clone());
                let mut conditions = branch_conditions.clone();
                conditions.extend(rule_conditions);
                generated.push(EngineCompositionRuleIr {
                    class_name: class_name.to_owned(),
                    utility_name: utility.name.clone(),
                    key: key.clone(),
                    layer,
                    explicit_layer: branch.layer,
                    utility_type: utility.utility_type,
                    sort_tier,
                    priority: priority.clone(),
                    selector,
                    declarations: parse_serialized_declarations(&declarations),
                    conditions,
                });
            }
        });
        generated
    }

    pub(crate) fn generate_class_rules(&self, class_name: &str) -> Vec<StoredRule> {
        if let Some(result) = self.application_groups(class_name) {
            return self.store_application(class_name, result.unwrap_or_default());
        }
        if !super::valid_class_structure(class_name) {
            return Vec::new();
        }
        let mut generated = Vec::new();
        self.generated_branches(class_name, |generated_branch| {
            let GeneratedBranch {
                utility,
                matched,
                branch,
                key,
                layer,
                emitted_rules,
                sort_tier,
                priority,
            } = generated_branch;
            let selector_text = create_selector_text(class_name, None, &branch, &self.compiled);
            let mut node_texts = Vec::with_capacity(emitted_rules.len());
            let mut declaration_texts = Vec::with_capacity(emitted_rules.len());
            for (_, declarations, selector, rule_conditions) in emitted_rules {
                let declarations = super::inline_theme::substitute(&declarations, &self.compiled);
                let rule_selector_text = match selector.as_deref() {
                    Some(selector) => {
                        create_selector_text(class_name, Some(selector), &branch, &self.compiled)
                    }
                    None => selector_text.clone(),
                };
                let mut text = concat_text!(rule_selector_text, "{", declarations, "}");
                text = wrap_raw_conditions(text, &rule_conditions);
                text = wrap_state_conditions(text, &branch.condition_wrappers);
                node_texts.push(text);
                declaration_texts.push(declarations);
            }
            let text = node_texts.concat();
            let declarations = declaration_texts.join(";");
            let mut variable_names = matched
                .variable_names
                .iter()
                .filter(|name| {
                    self.compiled
                        .compiled_variables
                        .get(*name)
                        .is_none_or(|variable| variable.inline_value.is_none())
                })
                .cloned()
                .collect::<Vec<_>>();
            for name in collect_css_variable_names(&declarations) {
                if self.compiled.compiled_variables.contains_key(&name)
                    && !variable_names.contains(&name)
                {
                    variable_names.push(name);
                }
            }
            let animation = self.declaration_animation_references(&declarations);
            generated.push(StoredRule {
                ir: GeneratedRuleIr {
                    class_name: class_name.to_owned(),
                    key,
                    layer,
                    utility_type: utility.utility_type,
                    sort_tier,
                    priority,
                    text,
                    nodes: if node_texts.len() > 1 {
                        node_texts
                            .into_iter()
                            .map(|text| GeneratedRuleNodeIr { text })
                            .collect()
                    } else {
                        Vec::new()
                    },
                    selector_text: Some(selector_text),
                    variable_names,
                    keyframe_names: animation.names,
                    retain_all_keyframes: animation.retain_all,
                },
                matcher_type: Some(matched.matcher_type),
                state_token: matched.state_token.clone(),
                families: Default::default(),
            });
        });
        generated
    }

    /// Matches a class and visits each state branch that emits declarations. A
    /// `(property:value)` head is a native declaration and never a utility.
    fn generated_branches(&self, class_name: &str, mut visit: impl FnMut(GeneratedBranch<'_>)) {
        let (semantic_class_name, important) = class_name
            .strip_suffix('!')
            .map_or((class_name, false), |name| (name, true));
        let native = self.native_declaration(semantic_class_name);
        let matches = super::named::matching_utilities(semantic_class_name, &self.compiled);
        let mut seen = HashSet::default();
        for (utility, matched, important, native) in matches
            .iter()
            .map(|(index, matched)| (&self.compiled.utilities[*index], matched, important, false))
            .chain(
                native
                    .as_ref()
                    .map(|(utility, matched, inner)| (utility, matched, important || *inner, true)),
            )
        {
            // The shape and sort key ignore the branch; compute them once.
            let shape = if native {
                super::ordering::RuleShape::native()
            } else {
                super::ordering::utility_shape(utility, matched, &self.compiled)
            };
            let mut sort_key = shape.content.clone();
            for (branch_index, branch) in
                resolve_state_branches(&matched.state_token, important, &self.compiled)
                    .into_iter()
                    .enumerate()
            {
                let emitted_rules =
                    emit_declarations(utility, matched, branch.important, &self.compiled);
                if emitted_rules.is_empty() {
                    continue;
                }
                let key = if branch_index == 0 && branch.key.is_empty() {
                    class_name.to_owned()
                } else {
                    concat_text!(class_name, "\0", branch.key)
                };
                let layer = branch.layer.unwrap_or(UtilityLayerName::Utilities);
                if !seen.insert((key.clone(), layer)) {
                    continue;
                }
                let sort_tier = if !branch.condition_wrappers.is_empty() {
                    3
                } else if branch.selector_template.is_some() {
                    1
                } else {
                    0
                };
                let (features, conditions) =
                    super::condition::condition_priority(&branch.condition_wrappers);
                let priority = RulePriorityIr {
                    value_priority: if matched.matcher_type == super::UtilityMatcherType::Token {
                        -1
                    } else {
                        0
                    },
                    sort_key: sort_key
                        .get_or_insert_with(|| {
                            super::named::sort_key(utility, matched, &self.compiled)
                        })
                        .clone(),
                    features,
                    conditions,
                    selector: selector_priority(branch.selector_template.as_deref()),
                    category: shape.category,
                    family: shape.family.clone(),
                    coverage: shape.coverage,
                    property: shape.property.clone(),
                };
                visit(GeneratedBranch {
                    utility,
                    matched,
                    branch,
                    key,
                    layer,
                    emitted_rules,
                    sort_tier,
                    priority,
                });
            }
        }
    }
}
