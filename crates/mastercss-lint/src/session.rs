use super::{
    CanonicalClassGroupSuggestionsIr, CanonicalClassNameOptions, CanonicalClassSuggestionIr,
    CanonicalClassSuggestionsIr, ClassConflictIr, ClassDescriptor, EngineError, EngineSession,
    HashSet, LINT_BATCH_VERSION, LintBatchIr, LintClassListIr, LintClassListPolicy, LintSession,
    NativeDeclarationCandidateIr, RawValueCandidatesIr, Value,
    build_canonical_recommendation_index, class_list, corrections::Corrector,
    corrections::intended_property, find_conflicts, find_partial_conflicts, sort_descriptors,
};

impl LintSession {
    pub fn create(manifest_json: &str) -> Result<Self, EngineError> {
        let engine = EngineSession::create(manifest_json)?;
        let manifest = serde_json::from_str::<Value>(manifest_json).unwrap_or(Value::Null);
        let canonical_index = build_canonical_recommendation_index(&manifest, &engine)?;
        Ok(Self {
            engine,
            canonical_index,
            correction_index: std::sync::OnceLock::new(),
        })
    }

    pub fn native_declaration_candidates<I, S>(
        &self,
        class_names: I,
    ) -> Result<Vec<NativeDeclarationCandidateIr>, EngineError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<str>,
    {
        self.engine.native_declaration_candidates(class_names)
    }

    pub fn analyze<I, S>(
        &mut self,
        class_names: I,
        native_support: Option<&[bool]>,
        invalid_generated_classes: &HashSet<String>,
    ) -> Result<LintBatchIr, EngineError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<str>,
    {
        let class_names = class_names
            .into_iter()
            .map(|class_name| class_name.as_ref().to_owned())
            .collect::<Vec<_>>();
        self.analyze_with_matches(class_names, native_support, invalid_generated_classes)
            .map(|(analysis, _)| analysis)
    }

    pub(crate) fn analyze_with_matches(
        &mut self,
        class_names: Vec<String>,
        native_support: Option<&[bool]>,
        invalid_generated_classes: &HashSet<String>,
    ) -> Result<(LintBatchIr, Vec<bool>), EngineError> {
        self.ensure_class_rules(&class_names, native_support)?;
        let descriptors = class_names
            .iter()
            .map(|class_name| {
                let inspection = self.engine.inspect(class_name)?;
                let rule_count = inspection.rules.len();
                Ok(ClassDescriptor::new(
                    class_name,
                    inspection.rules.first().cloned(),
                    rule_count,
                    !invalid_generated_classes.contains(class_name),
                ))
            })
            .collect::<Result<Vec<_>, EngineError>>()?;
        let sorted_class_names = sort_descriptors(&descriptors);
        let conflicts = find_conflicts(&descriptors);
        let partial_conflicts = find_partial_conflicts(&descriptors);
        let matches = descriptors
            .iter()
            .map(|descriptor| descriptor.matched)
            .collect();
        self.engine.delete_class_rules(&class_names)?;
        Ok((
            LintBatchIr {
                version: LINT_BATCH_VERSION,
                sorted_class_names,
                conflicts,
                partial_conflicts,
            },
            matches,
        ))
    }

    pub fn analyze_class_list(
        &mut self,
        class_list: &str,
        class_names: &[String],
        native_support: Option<&[bool]>,
        invalid_generated_classes: &HashSet<String>,
        policy: LintClassListPolicy<'_>,
    ) -> Result<LintClassListIr, EngineError> {
        let (analysis, matches) = self.analyze_with_matches(
            class_names.to_vec(),
            native_support,
            invalid_generated_classes,
        )?;
        let raw_value_candidates = if policy
            .raw_value_policy
            .is_some_and(|policy| !policy.allow_raw_values)
        {
            self.collect_raw_value_candidates(class_names, invalid_generated_classes)?
        } else {
            Vec::new()
        };
        let remote_classes = match policy.remote_styling_policy {
            Some(_) => self.collect_remote_classes(class_names)?,
            None => Vec::new(),
        };
        let mut result = class_list::create_class_list_ir(
            class_list,
            class_names,
            analysis,
            class_list::ClassListPolicy {
                token_families: self.engine.token_families()?,
                matches: &matches,
                validation_errors: policy.validation_errors,
                disallow_unknown_class: policy.disallow_unknown_class,
                raw_value_candidates: &raw_value_candidates,
                raw_value_policy: policy.raw_value_policy,
                remote_classes: &remote_classes,
                remote_styling_policy: policy.remote_styling_policy,
            },
        );
        for item in mastercss_lexer::collect_class_list_token_ranges(class_list) {
            let inspection = self.engine.inspect(&item.token)?;
            for diagnostic in inspection.diagnostics {
                // Unregistered names can belong to author CSS. Keep the existing
                // unknown-class policy; actual token ambiguities remain errors.
                let unknown_token = diagnostic.code == mastercss_schema::ErrorCode::UnknownToken;
                if unknown_token && !policy.disallow_unknown_class {
                    continue;
                }
                result.diagnostics.retain(|existing| {
                    existing.range != item.range || existing.code != "unknown-class"
                });
                result.diagnostics.push(crate::LintDiagnosticIr {
                    rule_id: "no-invalid-classes".into(),
                    code: serde_json::to_value(diagnostic.code)
                        .expect("diagnostic code is serializable")
                        .as_str()
                        .expect("diagnostic code is a string")
                        .into(),
                    message: diagnostic.message,
                    range: item.range.clone(),
                    data: serde_json::Map::from_iter([
                        ("className".into(), Value::String(item.token.clone())),
                        ("kind".into(), Value::String("syntax".into())),
                        ("phase".into(), serde_json::json!(diagnostic.phase)),
                        ("severity".into(), serde_json::json!(diagnostic.severity)),
                        ("alternatives".into(), serde_json::json!(diagnostic.notes)),
                    ]),
                    fix: None,
                });
            }
        }
        self.add_dropped_rule_diagnostics(&mut result, class_list)?;
        self.add_corrections(&mut result, invalid_generated_classes)?;
        if !policy.element_class_names.is_empty() {
            let element_conflicts = self.element_conflicts(
                class_names,
                policy.element_class_names,
                invalid_generated_classes,
            )?;
            class_list::add_element_conflict_diagnostics(
                &mut result,
                class_list,
                class_names,
                &element_conflicts,
                policy.conditional,
            );
        }
        if policy.legacy_classes {
            let legacy = self.legacy_classes(class_names, invalid_generated_classes)?;
            class_list::add_legacy_class_diagnostics(&mut result, class_list, class_names, &legacy);
        }
        if let Some(options) = policy.canonical_options {
            let groups = self.canonical_class_groups(class_names, native_support, options)?;
            let names = self.canonical_class_names(class_names, native_support, options)?;
            class_list::add_canonical_class_diagnostics(
                &mut result,
                class_list,
                class_names,
                &groups.suggestions,
                &names.suggestions,
            );
        }
        Ok(result)
    }

    /// Pseudos in the selectors of a class that no standard defines.
    pub(crate) fn unknown_pseudos(&self, class_name: &str) -> Result<Vec<String>, EngineError> {
        let mut unknown = Vec::new();
        for rule in self.engine.inspect(class_name)?.rules {
            for pseudo in rule
                .selector_text
                .as_deref()
                .map(mastercss_lexer::unknown_pseudos)
                .unwrap_or_default()
            {
                if !unknown.contains(&pseudo) {
                    unknown.push(pseudo);
                }
            }
        }
        Ok(unknown)
    }

    /// Classes that generate a rule browsers drop: `flex:col` selects a pseudo
    /// and `(widht:50%)` declares a property that do not exist.
    fn add_dropped_rule_diagnostics(
        &self,
        result: &mut LintClassListIr,
        class_list: &str,
    ) -> Result<(), EngineError> {
        for item in mastercss_lexer::collect_class_list_token_ranges(class_list) {
            let class_name = &item.token;
            if !class_name.contains(':') {
                continue;
            }
            let property = class_name
                .strip_prefix('(')
                .and_then(|declaration| declaration.split_once(':'))
                .and_then(|(name, _)| intended_property(name).map(|intended| (name, intended)))
                .map(|(name, intended)| {
                    (
                        "unknown-property",
                        name.to_owned(),
                        format!(
                            "Class \"{class_name}\" declares unknown property {name}; use {intended}."
                        ),
                    )
                });
            let pseudos = self.unknown_pseudos(class_name)?.into_iter().map(|pseudo| {
                let message = format!(
                    "Class \"{class_name}\" selects unknown pseudo {pseudo}; browsers drop the whole rule."
                );
                ("unknown-pseudo", pseudo, message)
            });
            for (code, name, message) in property.into_iter().chain(pseudos) {
                result.diagnostics.push(crate::LintDiagnosticIr {
                    rule_id: "no-invalid-classes".into(),
                    code: code.into(),
                    message,
                    range: item.range.clone(),
                    data: serde_json::Map::from_iter([
                        ("className".into(), Value::String(class_name.clone())),
                        ("kind".into(), Value::String("unknown".into())),
                        ("name".into(), Value::String(name)),
                    ]),
                    fix: None,
                });
            }
        }
        Ok(())
    }

    /// Adds verified spellings to the classes that generate nothing usable.
    fn add_corrections(
        &self,
        result: &mut LintClassListIr,
        invalid_generated_classes: &HashSet<String>,
    ) -> Result<(), EngineError> {
        for diagnostic in &mut result.diagnostics {
            if diagnostic.rule_id != "no-invalid-classes"
                || diagnostic
                    .data
                    .get("severity")
                    .is_some_and(|severity| severity != "error")
            {
                continue;
            }
            let Some(class_name) = diagnostic.data.get("className").and_then(Value::as_str) else {
                continue;
            };
            let suggestions =
                Corrector::new(self, invalid_generated_classes)?.corrections(class_name)?;
            if !suggestions.is_empty() {
                diagnostic
                    .data
                    .insert("suggestions".into(), serde_json::json!(suggestions));
            }
        }
        Ok(())
    }

    /// Classes of this list that a class the element always receives from
    /// another list overrides in generated CSS.
    fn element_conflicts(
        &mut self,
        class_names: &[String],
        element_class_names: &[String],
        invalid_generated_classes: &HashSet<String>,
    ) -> Result<Vec<ClassConflictIr>, EngineError> {
        let own = class_names.iter().collect::<HashSet<_>>();
        let element = element_class_names.iter().collect::<HashSet<_>>();
        let mut combined = Vec::new();
        let mut seen = HashSet::new();
        for class_name in element_class_names.iter().chain(class_names) {
            if seen.insert(class_name) {
                combined.push(class_name.clone());
            }
        }
        let (analysis, _) = self.analyze_with_matches(combined, None, invalid_generated_classes)?;
        Ok(analysis
            .conflicts
            .into_iter()
            .filter(|conflict| {
                own.contains(&conflict.class_name)
                    && !element.contains(&conflict.class_name)
                    && conflict
                        .conflicts
                        .iter()
                        .all(|winner| element.contains(winner) && !own.contains(winner))
            })
            .collect())
    }

    pub fn raw_value_candidates(
        &mut self,
        class_names: &[String],
        native_support: Option<&[bool]>,
        invalid_generated_classes: &HashSet<String>,
    ) -> Result<RawValueCandidatesIr, EngineError> {
        self.ensure_class_rules(class_names, native_support)?;
        let candidates =
            self.collect_raw_value_candidates(class_names, invalid_generated_classes)?;
        self.engine.delete_class_rules(class_names)?;
        Ok(RawValueCandidatesIr {
            version: LINT_BATCH_VERSION,
            candidates,
        })
    }

    pub fn canonical_class_names(
        &mut self,
        class_names: &[String],
        native_support: Option<&[bool]>,
        options: &CanonicalClassNameOptions,
    ) -> Result<CanonicalClassSuggestionsIr, EngineError> {
        self.ensure_class_rules(class_names, native_support)?;
        let result = (|| {
            let mut suggestions = Vec::new();
            for class_name in class_names {
                if let Some(recommended) = self.suggest_canonical_class_name(class_name, options)? {
                    suggestions.push(CanonicalClassSuggestionIr {
                        class_name: class_name.clone(),
                        recommended,
                    });
                }
            }
            Ok(CanonicalClassSuggestionsIr {
                version: LINT_BATCH_VERSION,
                suggestions,
            })
        })();
        let cleanup = self.engine.delete_class_rules(class_names);
        match result {
            Ok(result) => {
                cleanup?;
                Ok(result)
            }
            Err(error) => {
                let _ = cleanup;
                Err(error)
            }
        }
    }

    pub fn canonical_class_groups(
        &mut self,
        class_names: &[String],
        native_support: Option<&[bool]>,
        options: &CanonicalClassNameOptions,
    ) -> Result<CanonicalClassGroupSuggestionsIr, EngineError> {
        if !options.prefer_composition_utilities {
            return Ok(CanonicalClassGroupSuggestionsIr {
                version: LINT_BATCH_VERSION,
                suggestions: Vec::new(),
            });
        }
        self.ensure_class_rules(class_names, native_support)?;
        let result = self.suggest_canonical_class_groups(class_names, options);
        let cleanup = self.engine.delete_class_rules(class_names);
        match result {
            Ok(suggestions) => {
                cleanup?;
                Ok(CanonicalClassGroupSuggestionsIr {
                    version: LINT_BATCH_VERSION,
                    suggestions,
                })
            }
            Err(error) => {
                let _ = cleanup;
                Err(error)
            }
        }
    }
}
