use super::*;
use crate::class_lists::{ClassList, Names, document_class_lists};

#[cfg(test)]
pub(crate) fn collect_document_contexts(
    source: &str,
    language_id: &str,
    settings: &LanguageDocumentSettingsIr,
) -> Vec<ClassListContextIr> {
    collect_document_contexts_indexed(source, &DocumentIndex::new(source), language_id, settings)
}

pub(crate) fn collect_document_contexts_indexed(
    source: &str,
    positions: &DocumentIndex,
    language_id: &str,
    settings: &LanguageDocumentSettingsIr,
) -> Vec<ClassListContextIr> {
    let language_id = language_id.to_ascii_lowercase();
    if matches!(
        language_id.as_str(),
        "master-css" | "mcss" | "text" | "plaintext"
    ) {
        return vec![ClassListContextIr {
            start: 0,
            end: positions.utf16_len(),
            unescape: Vec::new(),
        }];
    }
    if matches!(language_id.as_str(), "markdown" | "mdx") {
        let extracted =
            mastercss_source::extract_source_result(&mastercss_source::SourceExtractionInputIr {
                source: format!(
                    "document.{}",
                    if language_id == "mdx" { "mdx" } else { "md" }
                ),
                content: source.into(),
                kind: mastercss_source::SourceExtractorKind::Auto,
                owner: None,
            });
        let allowed = markdown_class_contexts(source, positions, &language_id, settings);
        return extracted
            .occurrences
            .into_iter()
            .filter(|item| markdown_class_occurrence(item, &allowed))
            .map(|item| ClassListContextIr {
                start: item.context_range.start,
                end: item.context_range.end,
                unescape: Vec::new(),
            })
            .collect();
    }
    let mut contexts = Vec::new();
    if matches!(language_id.as_str(), "css" | "scss" | "less" | "postcss") {
        let line_comments = matches!(language_id.as_str(), "scss" | "less");
        collect_css_directive_contexts(
            source,
            positions,
            0..source.len(),
            line_comments,
            &mut contexts,
        );
        return contexts;
    }
    let found = document_class_lists(source, &language_id, &Names::new(settings));
    if matches!(language_id.as_str(), "vue" | "svelte" | "astro") {
        for (style, line_comments) in found.styles {
            collect_css_directive_contexts(source, positions, style, line_comments, &mut contexts);
        }
    }
    contexts.extend(
        found
            .lists
            .iter()
            .filter_map(|list| class_list_context(positions, list)),
    );
    contexts
}

pub(crate) fn class_list_context(
    positions: &DocumentIndex,
    list: &ClassList,
) -> Option<ClassListContextIr> {
    Some(ClassListContextIr {
        start: positions.byte_to_utf16(list.start)?,
        end: positions.byte_to_utf16(list.end)?,
        unescape: if list.references {
            vec!["&".into()]
        } else {
            list.quote.iter().map(char::to_string).collect()
        },
    })
}

// Extraction deliberately accepts all static strings. Editor diagnostics and
// fixes still require a configured class context; prose props are not class lists.
pub(crate) fn markdown_class_contexts(
    source: &str,
    positions: &DocumentIndex,
    language_id: &str,
    settings: &LanguageDocumentSettingsIr,
) -> Vec<ClassListContextIr> {
    document_class_lists(source, language_id, &Names::new(settings))
        .lists
        .iter()
        .filter_map(|list| class_list_context(positions, list))
        .collect()
}

pub(crate) fn markdown_class_occurrence(
    item: &mastercss_source::SourceOccurrenceIr,
    contexts: &[ClassListContextIr],
) -> bool {
    item.included
        && contexts
            .iter()
            .any(|context| context.start <= item.range.start && context.end >= item.range.end)
}

pub(crate) fn collect_css_directive_contexts(
    source: &str,
    positions: &DocumentIndex,
    region: std::ops::Range<usize>,
    line_comments: bool,
    contexts: &mut Vec<ClassListContextIr>,
) {
    let offset = positions.byte_to_utf16(region.start).unwrap();
    let directives = if line_comments {
        find_scss_directive_ranges(&source[region])
    } else {
        find_css_directive_ranges(&source[region])
    };
    for directive in directives {
        if directive.name == "safelist"
            && !mastercss_lexer::is_keyframe_safelist(
                &source[positions
                    .utf16_to_byte(offset + directive.range.start)
                    .unwrap_or_default()
                    ..positions
                        .utf16_to_byte(offset + directive.range.end)
                        .unwrap_or(source.len())],
            )
        {
            for quoted in directive.quoted_string_ranges {
                contexts.push(ClassListContextIr {
                    start: offset + quoted.content_range.start,
                    end: offset + quoted.content_range.end,
                    unescape: Vec::new(),
                });
            }
        }
    }
}
