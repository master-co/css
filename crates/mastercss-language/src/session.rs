use super::*;
use crate::color::{color_expression, color_source_format};

impl LanguageSession {
    pub fn create(manifest_json: &str) -> Result<Self, LanguageError> {
        let engine = EngineSession::create(manifest_json)?;
        Ok(Self {
            engine,
            manifest_json: manifest_json.to_owned(),
            prepared_document: None,
            next_document_id: 0,
        })
    }

    pub fn native_declaration_candidates<I, S>(
        &self,
        class_names: I,
    ) -> Result<Vec<NativeDeclarationCandidateIr>, LanguageError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<str>,
    {
        Ok(self.engine.native_declaration_candidates(class_names)?)
    }

    pub fn format_directives(
        &self,
        request: &FormatDirectivesRequestIr,
    ) -> Result<LanguageFormatEditsIr, LanguageError> {
        let source_length = utf16_len(&request.source);
        let regions = if request.style_ranges.is_empty() {
            vec![crate::StyleRangeIr {
                start: 0,
                end: source_length,
                line_comments: request.line_comments,
            }]
        } else {
            request.style_ranges.clone()
        };
        let mut edits = Vec::new();
        for region in regions {
            let region_source = source_slice(
                &request.source,
                &SourceRange {
                    start: region.start,
                    end: region.end,
                },
            )
            .ok_or(LanguageError::InvalidRange)?;
            let directives = if region.line_comments {
                find_scss_directive_ranges(region_source)
            } else {
                find_css_directive_ranges(region_source)
            };
            for directive in directives {
                let directive_range = SourceRange {
                    start: region.start + directive.range.start,
                    end: region.start + directive.range.end,
                };
                let prelude_range = SourceRange {
                    start: region.start + directive.prelude_range.start,
                    end: region.start + directive.prelude_range.end,
                };
                if !range_within(&directive_range, request.range.as_ref())
                    && !ranges_equal(&prelude_range, request.range.as_ref())
                {
                    continue;
                }
                let Some(text) = formatted_directive_prelude(region_source, &directive) else {
                    continue;
                };
                if !range_within(&prelude_range, request.range.as_ref()) {
                    continue;
                }
                let current = source_slice(&request.source, &prelude_range)
                    .ok_or(LanguageError::InvalidRange)?;
                if current != text {
                    edits.push(LanguageFormatEditIr {
                        range: prelude_range,
                        text,
                    });
                }
            }
        }
        edits.sort_by_key(|edit| (edit.range.start, edit.range.end));
        edits.dedup_by(|left, right| left.range == right.range && left.text == right.text);
        Ok(LanguageFormatEditsIr {
            version: LANGUAGE_BATCH_VERSION,
            edits,
        })
    }

    pub(crate) fn push_class_semantic_tokens(
        &self,
        class_name: &str,
        token_start: u32,
        tokens: &mut Vec<SemanticTokenInputIr>,
    ) -> Result<(), LanguageError> {
        let semantics = self.engine.inspect_class_semantics(class_name)?;
        if semantics.kind == ClassSemanticKind::Unknown {
            if self
                .engine
                .inspect(class_name)?
                .diagnostics
                .iter()
                .any(|diagnostic| diagnostic.code == mastercss_schema::ErrorCode::ClassSyntaxError)
            {
                return Ok(());
            }
            for (index, character) in class_name.char_indices() {
                if !matches!(character, ':' | '_' | '>' | '+' | '~' | '@') || index == 0 {
                    continue;
                }
                let base = &class_name[..index];
                if self.engine.inspect_class_semantics(base)?.kind == ClassSemanticKind::Unknown {
                    continue;
                }
                self.push_class_semantic_tokens(base, token_start, tokens)?;
                push_state_semantic_tokens(
                    tokens,
                    &class_name[index..],
                    token_start + utf16_len(base),
                );
                return Ok(());
            }
            return Ok(());
        }
        let state_length = semantics
            .state_token
            .as_deref()
            .map(utf16_len)
            .unwrap_or_default();
        let declaration = (semantics.kind == ClassSemanticKind::Declaration)
            .then(|| {
                mastercss_lexer::parse_native_declaration(
                    class_name.strip_suffix('!').unwrap_or(class_name),
                )
            })
            .flatten()
            .and_then(Result::ok);
        // A native `!important` inside the parentheses is highlighted with the value.
        let suffix_important = declaration.as_ref().map_or(semantics.important, |head| {
            class_name.ends_with('!') || class_name[head.suffix_start..].starts_with('!')
        });
        let important_length = u32::from(suffix_important);
        let base_end = token_start
            .saturating_add(utf16_len(class_name))
            .saturating_sub(state_length + important_length);
        match semantics.kind {
            ClassSemanticKind::Component => push_semantic_token(
                tokens,
                token_start,
                base_end,
                "class",
                &["declaration", "component"],
            ),
            ClassSemanticKind::Utility => {
                if let (Some(key), Some(value)) = (
                    semantics.key_token.as_deref(),
                    semantics.value_token.as_deref(),
                ) {
                    let end = token_start + utf16_len(key);
                    push_semantic_token(tokens, token_start, end, "function", &[]);
                    push_semantic_token(tokens, end, end + 1, "operator", &["functionPunctuation"]);
                    push_value_semantic_tokens(tokens, value, end + 1);
                    push_semantic_token(
                        tokens,
                        base_end - 1,
                        base_end,
                        "operator",
                        &["functionPunctuation"],
                    );
                }
            }
            ClassSemanticKind::Semantic => {
                push_semantic_token(tokens, token_start, base_end, "enumMember", &[])
            }
            ClassSemanticKind::Token => {
                if let (Some(key), Some(value)) = (
                    semantics.key_token.as_deref(),
                    semantics.value_token.as_deref(),
                ) {
                    let (name, opacity) = value
                        .split_once('/')
                        .map_or((value, None), |(name, alpha)| (name, Some(alpha)));
                    let name_end = token_start + utf16_len(key) + utf16_len(name);
                    push_semantic_token(tokens, token_start, name_end, "enumMember", &[]);
                    if let Some(alpha) = opacity {
                        push_semantic_token(
                            tokens,
                            name_end,
                            name_end + 1,
                            "operator",
                            &["valueSeparator"],
                        );
                        push_semantic_token(
                            tokens,
                            name_end + 1,
                            name_end + 1 + utf16_len(alpha),
                            "number",
                            &[],
                        );
                    }
                }
            }
            ClassSemanticKind::Declaration => {
                if let Some(head) = &declaration {
                    let at = |byte: usize| token_start + utf16_len(&class_name[..byte]);
                    push_semantic_token(tokens, at(0), at(1), "operator", &["blockBrace"]);
                    push_semantic_token(
                        tokens,
                        at(head.property.start),
                        at(head.property.end),
                        "property",
                        &[],
                    );
                    push_semantic_token(
                        tokens,
                        at(head.property.end),
                        at(head.body.start),
                        "operator",
                        &["declarationSeparator"],
                    );
                    push_value_semantic_tokens(
                        tokens,
                        &class_name[head.body.clone()],
                        at(head.body.start),
                    );
                    push_semantic_token(
                        tokens,
                        at(head.body.end),
                        at(head.suffix_start),
                        "operator",
                        &["blockBrace"],
                    );
                }
            }
            ClassSemanticKind::Unknown => {}
        }
        if suffix_important {
            push_semantic_token(tokens, base_end, base_end + 1, "operator", &["important"]);
        }
        if let Some(state) = semantics.state_token.as_deref() {
            push_state_semantic_tokens(
                tokens,
                state,
                token_start + utf16_len(class_name) - state_length,
            );
        }
        Ok(())
    }

    pub(crate) fn semantic_tokens_for_positions(
        &self,
        positions: &[ClassPositionIr],
        contexts: &[ClassListContextIr],
    ) -> Result<Vec<SemanticTokenInputIr>, LanguageError> {
        let mut tokens = Vec::new();
        for position in positions {
            if position.raw == position.token {
                self.push_class_semantic_tokens(
                    &position.token,
                    position.range.start,
                    &mut tokens,
                )?;
                continue;
            }
            let context = contexts
                .iter()
                .find(|context| {
                    context.start == position.context_range.start
                        && context.end == position.context_range.end
                })
                .ok_or(LanguageError::InvalidRange)?;
            if context.unescape.is_empty() {
                // Decoded entities and JS expressions have a source span, not an
                // offset-preserving character mapping. Highlight that span only.
                tokens.push(SemanticTokenInputIr {
                    start: position.range.start,
                    end: position.range.end,
                    token_type: "class".into(),
                    modifiers: Vec::new(),
                });
                continue;
            }
            let offsets = crate::positions::unescape_offsets(&position.raw, &context.unescape);
            let first = tokens.len();
            self.push_class_semantic_tokens(&position.token, 0, &mut tokens)?;
            for token in &mut tokens[first..] {
                token.start = position.range.start
                    + offsets
                        .get(token.start as usize)
                        .ok_or(LanguageError::InvalidRange)?;
                token.end = position.range.start
                    + offsets
                        .get(token.end as usize)
                        .ok_or(LanguageError::InvalidRange)?;
            }
        }
        Ok(tokens)
    }

    pub fn classify_class_names<I, S>(
        &mut self,
        class_names: I,
        _native_support: Option<&[bool]>,
    ) -> Result<LanguageClassificationsIr, LanguageError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<str>,
    {
        let class_names = class_names
            .into_iter()
            .map(|class_name| class_name.as_ref().to_owned())
            .collect::<Vec<_>>();
        let classes = class_names
            .iter()
            .map(|class_name| self.engine.inspect_class_semantics(class_name))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(LanguageClassificationsIr {
            version: LANGUAGE_BATCH_VERSION,
            variable_names: self.engine.variable_names()?,
            classes,
        })
    }

    pub fn inspect_class_name(
        &self,
        class_name: &str,
        _native_support: Option<&[bool]>,
    ) -> Result<LanguageInspectionIr, LanguageError> {
        let mut engine = EngineSession::create(&self.manifest_json)?;
        engine.ensure_class_rules([class_name])?;
        let semantics = engine.inspect_class_semantics(class_name)?;
        let inspection = engine.inspect(class_name)?;
        let (fallback_base, fallback_suffix, fallback_key, fallback_value) =
            inspect_class_name_parts(class_name);
        let (base, suffix, key, value) =
            if inspection.match_status == mastercss_schema::MatchStatus::Matched {
                // The suffix is authored text after the head: a native `!important`
                // inside the parentheses stays in the base.
                let semantic = class_name.strip_suffix('!').unwrap_or(class_name);
                let state = semantics.state_token.as_deref().unwrap_or_default();
                let mut base_end = semantic
                    .strip_suffix(state)
                    .map_or(semantic.len(), str::len);
                if !state.is_empty() || base_end < class_name.len() {
                    base_end -= usize::from(semantic[..base_end].ends_with('!'));
                }
                let base = class_name[..base_end].to_owned();
                let suffix = class_name[base_end..].to_owned();
                let (key, value) = if semantics.kind == ClassSemanticKind::Declaration {
                    (fallback_key, fallback_value)
                } else {
                    semantics
                        .key_token
                        .as_deref()
                        .and_then(|key| key.strip_suffix('-'))
                        .zip(semantics.value_token.as_deref())
                        .map(|(key, value)| (Some(key.to_owned()), Some(value.to_owned())))
                        .unwrap_or_default()
                };
                (base, suffix, key, value)
            } else {
                (fallback_base, fallback_suffix, fallback_key, fallback_value)
            };
        let mut variables = engine.class_variable_entries(class_name)?;
        if semantics.kind == ClassSemanticKind::Token {
            let token_key = semantics
                .value_token
                .as_deref()
                .unwrap_or_default()
                .split('/')
                .next()
                .unwrap_or_default();
            variables.retain(|entry| entry.key == token_key);
        }
        let text = engine
            .render_class_names_isolated([class_name])?
            .into_iter()
            .next()
            .unwrap_or_default();
        let (css_syntax_status, diagnostics) = pseudo_diagnostics(class_name, &inspection);
        Ok(LanguageInspectionIr {
            version: LANGUAGE_BATCH_VERSION,
            class_name: class_name.to_owned(),
            match_status: inspection.match_status,
            css_syntax_status,
            css_value_status: inspection.css_value_status,
            browser_support: inspection.browser_support,
            kind: semantics.kind,
            base,
            suffix,
            key,
            value,
            key_token: semantics.key_token,
            value_token: semantics.value_token,
            state_token: semantics.state_token,
            important: semantics.important,
            matcher_types: semantics.matcher_types,
            definition_source: engine
                .class_utility_definition(class_name)?
                .and_then(|definition| definition.recipe.source)
                .or(engine
                    .class_keyframe_definition(class_name)?
                    .and_then(|definition| definition.source)),
            variables,
            rules: inspection.rules,
            diagnostics,
            text,
        })
    }

    pub fn token_families(&self) -> Result<LanguageTokenFamiliesIr, LanguageError> {
        Ok(LanguageTokenFamiliesIr {
            version: LANGUAGE_BATCH_VERSION,
            families: self.engine.token_families()?.to_vec(),
        })
    }

    pub fn completion_index(&self) -> Result<LanguageCompletionIndexIr, LanguageError> {
        let candidates = self.engine.class_completion_candidates()?;
        let documentation_class_names = candidates
            .iter()
            .filter_map(|candidate| candidate.documentation_class_name.clone())
            .collect::<Vec<_>>();
        let documentation_texts = self
            .engine
            .render_class_names_isolated(&documentation_class_names)?;
        let documentation_by_class = documentation_class_names
            .into_iter()
            .zip(documentation_texts)
            .collect::<HashMap<_, _>>();
        let mut class_entries = candidates
            .into_iter()
            .map(|candidate| LanguageCompletionEntryIr {
                insert_text: if candidate.kind == EngineClassCompletionKind::Function {
                    self.engine
                        .class_utility_definition(&candidate.label)
                        .ok()
                        .flatten()
                        .map(|definition| {
                            let arguments = definition
                                .recipe
                                .parameters
                                .iter()
                                .enumerate()
                                .map(|(index, parameter)| {
                                    let value = parameter.default.as_deref().unwrap_or(
                                        match parameter.syntax {
                                            Some(
                                                mastercss_schema::MixinParameterSyntax::Integer
                                                | mastercss_schema::MixinParameterSyntax::Number,
                                            ) => "1",
                                            Some(
                                                mastercss_schema::MixinParameterSyntax::String,
                                            ) => "\"\"",
                                            _ => "value",
                                        },
                                    );
                                    format!(
                                        "${{{}:{}}}",
                                        index + 1,
                                        value
                                            .replace('\\', "\\\\")
                                            .replace('$', "\\$")
                                            .replace('}', "\\}")
                                    )
                                })
                                .collect::<Vec<_>>()
                                .join(",");
                            format!("{}({arguments})$0", definition.recipe.name)
                        })
                } else {
                    None
                },
                label: candidate.label,
                kind: match candidate.kind {
                    EngineClassCompletionKind::Function => LanguageCompletionKind::Function,
                    EngineClassCompletionKind::Property => LanguageCompletionKind::Property,
                    EngineClassCompletionKind::Value => LanguageCompletionKind::Value,
                },
                detail: candidate.detail,
                documentation_text: candidate
                    .documentation_class_name
                    .as_deref()
                    .and_then(|class_name| documentation_by_class.get(class_name))
                    .cloned(),
                sort_text: candidate.sort_text,
                trigger_suggest: candidate.trigger_suggest,
            })
            .collect();
        augment_completion_entries(&mut class_entries);
        Ok(LanguageCompletionIndexIr {
            version: LANGUAGE_BATCH_VERSION,
            class_entries,
            keyframes: keyframes::completions(self.engine.keyframe_definitions()?),
        })
    }

    pub fn color_presentation(
        &self,
        color_token: &str,
    ) -> Result<LanguageColorPresentationIr, LanguageError> {
        let semantic = self.engine.inspect_class_semantics(color_token)?;
        let named = semantic.kind == mastercss_engine::ClassSemanticKind::Token;
        let rules = if named {
            self.engine.composition_rules(color_token)?
        } else {
            Vec::new()
        };
        // A named color becomes the one native declaration it emits.
        let replacement_prefix = (rules.len() == 1 && rules[0].declarations.len() == 1)
            .then(|| format!("({}:", rules[0].declarations.first().unwrap().property));
        Ok(LanguageColorPresentationIr {
            version: LANGUAGE_BATCH_VERSION,
            editable: !named || replacement_prefix.is_some(),
            replacement_suffix: replacement_prefix.as_ref().map(|_| ")".to_owned()),
            replacement_prefix,
            color_token: color_token.to_owned(),
            source_format: color_source_format(&self.engine, color_token)?,
        })
    }

    pub fn color_tokens(
        &self,
        candidates: &[LanguageColorCandidateInputIr],
    ) -> Result<LanguageColorTokensIr, LanguageError> {
        let mut tokens = Vec::new();
        for candidate in candidates {
            for token in self.engine.color_tokens(&candidate.class_name)? {
                // `red` in `(color:red)` is a color, but in `(grid-area:red)` a name.
                if token.bare_identifier
                    && mastercss_lexer::parse_native_declaration(
                        candidate
                            .class_name
                            .strip_suffix('!')
                            .unwrap_or(&candidate.class_name),
                    )
                    .and_then(Result::ok)
                    .is_some_and(|head| {
                        !crate::accepts_named_color(&candidate.class_name[head.property.clone()])
                    })
                {
                    continue;
                }
                let start = candidate
                    .start
                    .checked_add(token.start)
                    .ok_or(LanguageError::InvalidRange)?;
                let end = candidate
                    .start
                    .checked_add(token.end)
                    .ok_or(LanguageError::InvalidRange)?;
                if let Some(expression) = color_expression(
                    &self.engine,
                    &candidate.class_name,
                    &token.value,
                    token.alpha,
                )? {
                    tokens.push(LanguageColorTokenIr {
                        range: SourceRange { start, end },
                        expression,
                    });
                }
            }
        }
        Ok(LanguageColorTokensIr {
            version: LANGUAGE_BATCH_VERSION,
            tokens,
        })
    }

    pub fn dispose(&mut self) {
        self.prepared_document = None;
        self.engine.dispose();
    }
}

/// A pseudo no standard defines makes browsers drop the whole rule, so
/// `flex:col` never applies even though it generates.
fn pseudo_diagnostics(
    class_name: &str,
    inspection: &mastercss_schema::EngineInspectionIr,
) -> (
    mastercss_schema::CssSyntaxStatus,
    Vec<mastercss_schema::Diagnostic>,
) {
    let mut status = inspection.css_syntax_status;
    let mut diagnostics = inspection.diagnostics.clone();
    let mut reported = Vec::new();
    for selector in inspection
        .rules
        .iter()
        .filter_map(|rule| rule.selector_text.as_deref())
    {
        for pseudo in mastercss_lexer::unknown_pseudos(selector) {
            if reported.contains(&pseudo) {
                continue;
            }
            status = mastercss_schema::CssSyntaxStatus::Unknown;
            diagnostics.push(mastercss_schema::Diagnostic {
                code: mastercss_schema::ErrorCode::CssParseError,
                phase: mastercss_schema::DiagnosticPhase::CssSyntax,
                severity: mastercss_schema::DiagnosticSeverity::Warning,
                message: format!(
                    "Unknown pseudo {pseudo}: browsers drop a rule whose selector they cannot parse"
                ),
                source: Some(class_name.into()),
                range: None,
                notes: Vec::new(),
            });
            reported.push(pseudo);
        }
    }
    (status, diagnostics)
}
