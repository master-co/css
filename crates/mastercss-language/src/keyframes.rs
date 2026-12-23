use super::*;
use mastercss_lexer::{
    CssSyntaxKind as Kind, CssWithoutLineComments, collect_css_syntax_statements,
    remove_css_line_comments, tokenize_css_syntax,
};

/// The style sheets of a document that can name keyframes to keep, and whether they
/// have the `//` comments of Sass and Less.
pub(crate) fn regions(
    source: &str,
    language: &str,
    settings: &LanguageDocumentSettingsIr,
) -> Vec<(std::ops::Range<usize>, bool)> {
    let named = b"safelist";
    if !source
        .as_bytes()
        .windows(named.len())
        .any(|name| name.eq_ignore_ascii_case(named))
    {
        return Vec::new();
    }
    match language {
        "css" | "postcss" => vec![(0..source.len(), false)],
        "scss" | "less" => vec![(0..source.len(), true)],
        "vue" | "svelte" | "astro" | "html" => {
            let names = crate::class_lists::Names::new(settings);
            crate::class_lists::document_class_lists(source, language, &names).styles
        }
        _ => Vec::new(),
    }
}

fn region_css(source: &str, line_comments: bool) -> CssWithoutLineComments<'_> {
    if line_comments {
        remove_css_line_comments(source)
    } else {
        CssWithoutLineComments::from(source)
    }
}

pub(crate) fn positions(
    source: &str,
    regions: &[(std::ops::Range<usize>, bool)],
    index: &DocumentIndex,
) -> Vec<ClassPositionIr> {
    let mut result = Vec::new();
    for (region, line_comments) in regions {
        let css = region_css(&source[region.clone()], *line_comments);
        let bytes = |range: std::ops::Range<usize>| {
            region.start + css.byte_offset(range.start, false)
                ..region.start + css.byte_offset(range.end, true)
        };
        let utf16 = |range: std::ops::Range<usize>| {
            let range = bytes(range);
            SourceRange {
                start: index.byte_to_utf16(range.start).unwrap(),
                end: index.byte_to_utf16(range.end).unwrap(),
            }
        };
        let tokens = tokenize_css_syntax(&css.text);
        for statement in collect_css_syntax_statements(&tokens) {
            let head = &tokens[statement.tokens.clone()];
            if !matches!(head.first().map(|t| &t.kind), Some(Kind::AtKeyword(name)) if name.eq_ignore_ascii_case("safelist"))
                || !matches!(head.get(1).map(|t| &t.kind), Some(Kind::Ident(name)) if name.eq_ignore_ascii_case("keyframes"))
            {
                continue;
            }
            let end = tokens
                .get(statement.tokens.end)
                .map_or(css.text.len(), |t| t.bytes.start);
            let context_range = utf16(head[1].bytes.end..end);
            let mut previous = head[1].bytes.end;
            let gap = |start: usize, end: usize| {
                let range = utf16(start..end);
                (range.start < range.end).then(|| ClassPositionIr {
                    range,
                    context_range: context_range.clone(),
                    raw: String::new(),
                    token: String::new(),
                })
            };
            for token in &head[2..] {
                if let Kind::String(name) = &token.kind {
                    result.extend(gap(previous, token.bytes.start));
                    result.push(ClassPositionIr {
                        range: utf16(token.bytes.clone()),
                        context_range: context_range.clone(),
                        raw: source[bytes(token.bytes.clone())].into(),
                        token: name.to_string(),
                    });
                    previous = token.bytes.end;
                }
            }
            result.extend(gap(previous, end));
        }
    }
    result.sort_by_key(|position| (position.raw.is_empty(), position.range.start));
    result
}

pub(crate) fn completions(
    definitions: &[mastercss_schema::KeyframeDefinition],
) -> Vec<KeyframeCompletionIr> {
    let mut result: Vec<KeyframeCompletionIr> = Vec::new();
    for definition in definitions {
        let entry = if let Some(index) = result
            .iter()
            .position(|entry| entry.name == definition.name)
        {
            &mut result[index]
        } else {
            let escaped = definition
                .name
                .chars()
                .map(|ch| match ch {
                    '\\' => "\\\\".into(),
                    '"' => "\\\"".into(),
                    ch if ch.is_control() => format!("\\{:x} ", ch as u32),
                    ch => ch.to_string(),
                })
                .collect::<String>();
            result.push(KeyframeCompletionIr {
                name: definition.name.clone(),
                insert_text: format!("\"{escaped}\""),
                text: String::new(),
                sources: Vec::new(),
            });
            result.last_mut().unwrap()
        };
        if !entry.text.is_empty() {
            entry.text.push('\n');
        }
        for container in &definition.containers {
            entry.text.push_str(&container.prelude);
            entry.text.push('{');
        }
        entry.text.push_str(&definition.text);
        entry
            .text
            .extend(std::iter::repeat_n('}', definition.containers.len()));
        if let Some(source) = &definition.source {
            entry.sources.push(source.clone());
        }
    }
    result
}

pub(crate) fn diagnostics(
    source: &str,
    regions: &[(std::ops::Range<usize>, bool)],
    index: &DocumentIndex,
) -> Vec<mastercss_schema::Diagnostic> {
    regions
        .iter()
        .flat_map(|(region, line_comments)| {
            let offset = index.byte_to_utf16(region.start).unwrap();
            let css = region_css(&source[region.clone()], *line_comments);
            mastercss_lexer::keyframe_safelist_diagnostics(&css.text)
                .into_iter()
                .map(move |mut diagnostic| {
                    if let Some(range) = &mut diagnostic.range {
                        *range = css.utf16_range(range);
                        range.start += offset;
                        range.end += offset;
                    }
                    diagnostic
                })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typed_names_are_not_classes_and_keep_utf16_ranges_and_escapes() {
        let session = LanguageSession::create(&serde_json::json!({
            "version": mastercss_schema::MANIFEST_VERSION,
            "languageVersion": mastercss_schema::LANGUAGE_VERSION,
            "keyframes": [
                {"id":"a", "name":"with space", "text":"@keyframes \"with space\"{to{opacity:1}}"},
                {"id":"b", "name":"fade", "text":"@keyframes fade{to{opacity:.5}}"},
                {"id":"c", "name":"fade", "text":"@keyframes fade{to{opacity:1}}"}
            ]
        }).to_string()).unwrap();
        let source =
            "/* 😀 */@safelist keyframes \"with space\" \"\\66 ade\";@safelist \"(opacity:1)\";";
        let result = session
            .analyze_document(&AnalyzeDocumentRequestIr {
                source: source.into(),
                language_id: "css".into(),
                host_ranges: Vec::new(),
                settings: Default::default(),
            })
            .unwrap();
        assert_eq!(
            result
                .class_positions
                .iter()
                .map(|position| position.token.as_str())
                .collect::<Vec<_>>(),
            ["(opacity:1)"]
        );
        let names = result
            .keyframe_positions
            .iter()
            .filter(|position| !position.raw.is_empty())
            .collect::<Vec<_>>();
        assert_eq!(
            names
                .iter()
                .map(|position| position.token.as_str())
                .collect::<Vec<_>>(),
            ["with space", "fade"]
        );
        assert_eq!(
            source_slice(source, &names[1].range).unwrap(),
            "\"\\66 ade\""
        );
        let entries = session.completion_index().unwrap().keyframes;
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].insert_text, "\"with space\"");
        assert_eq!(entries[1].text.matches("@keyframes").count(), 2);
        assert!(result.diagnostics.is_empty());
    }

    #[test]
    fn malformed_typed_safelists_have_editor_diagnostics_without_class_diagnostics() {
        let source = "<style>/* 😀 */@safelist keyframes fade;</style>";
        let diagnostics = |source: &str, language: &str| {
            let regions = regions(source, language, &Default::default());
            diagnostics(source, &regions, &DocumentIndex::new(source))
        };
        let errors = diagnostics(source, "vue");
        assert_eq!(errors.len(), 1);
        assert_eq!(
            errors[0].code,
            mastercss_schema::ErrorCode::CssDirectiveError
        );
        assert!(
            source_slice(source, errors[0].range.as_ref().unwrap())
                .unwrap()
                .starts_with("@safelist")
        );
        assert!(diagnostics("const text = '@safelist keyframes fade;'", "typescript").is_empty());
    }
    #[test]
    fn line_comments_and_commented_elements_hold_no_names() {
        let source = "<!-- <style>@safelist keyframes a;</style> -->\
                      <style lang=\"scss\" title=\">\">// it's 😀\n\
                      @safelist keyframes 'fade' // 'no'\n 'spin'; // x\n\
                      @safelist keyframes b;</style>";
        let index = DocumentIndex::new(source);
        let regions = regions(source, "vue", &Default::default());
        assert_eq!(regions.len(), 1);
        let positions = positions(source, &regions, &index);
        assert_eq!(
            positions
                .iter()
                .filter(|position| !position.raw.is_empty())
                .map(|position| (
                    position.token.as_str(),
                    source_slice(source, &position.range).unwrap()
                ))
                .collect::<Vec<_>>(),
            [("fade", "'fade'"), ("spin", "'spin'")]
        );
        let errors = diagnostics(source, &regions, &index);
        assert_eq!(
            errors
                .iter()
                .map(|error| source_slice(source, error.range.as_ref().unwrap()).unwrap())
                .collect::<Vec<_>>(),
            ["@safelist keyframes b"]
        );
    }
}
