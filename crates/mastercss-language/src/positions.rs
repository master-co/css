use super::*;

#[derive(Debug, thiserror::Error)]
pub enum LanguageError {
    #[error(transparent)]
    Engine(#[from] EngineError),
    #[error("Language input contains a range outside the UTF-16 document boundary.")]
    InvalidRange,
    #[error("The prepared document is missing or expired.")]
    InvalidPreparedDocument,
}

pub fn collect_class_positions(
    source: &str,
    contexts: &[ClassListContextIr],
) -> Result<Vec<ClassPositionIr>, LanguageError> {
    collect_class_positions_indexed(source, contexts, &DocumentIndex::new(source))
}

pub(crate) fn collect_class_positions_indexed(
    source: &str,
    contexts: &[ClassListContextIr],
    index: &DocumentIndex,
) -> Result<Vec<ClassPositionIr>, LanguageError> {
    let mut positions = Vec::new();
    for context in contexts {
        let start = index
            .utf16_to_byte(context.start)
            .ok_or(LanguageError::InvalidRange)?;
        let end = index
            .utf16_to_byte(context.end)
            .ok_or(LanguageError::InvalidRange)?;
        if start > end {
            return Err(LanguageError::InvalidRange);
        }
        let class_list = &source[start..end];
        if class_list.is_empty() {
            positions.push(ClassPositionIr {
                range: SourceRange {
                    start: context.start,
                    end: context.start,
                },
                context_range: SourceRange {
                    start: context.start,
                    end: context.end,
                },
                token: String::new(),
                raw: String::new(),
            });
            continue;
        }
        if let Some(decoded) = decoded_references(class_list, &context.unescape) {
            for item in collect_class_list_token_ranges(&decoded.value) {
                let source_offset = |offset: u32, end: bool| {
                    let span = decoded.spans.partition_point(|span| {
                        if end {
                            span.range.end < offset
                        } else {
                            span.range.start < offset
                        }
                    });
                    decoded.spans.get(span).map(|span| {
                        context.start
                            + if end {
                                span.source_range.end
                            } else {
                                span.source_range.start
                            }
                    })
                };
                let (Some(start), Some(end)) = (
                    source_offset(item.range.start, false),
                    source_offset(item.range.end, true),
                ) else {
                    return Err(LanguageError::InvalidRange);
                };
                let bytes = index
                    .utf16_to_byte(start)
                    .zip(index.utf16_to_byte(end))
                    .ok_or(LanguageError::InvalidRange)?;
                positions.push(ClassPositionIr {
                    range: SourceRange { start, end },
                    context_range: SourceRange {
                        start: context.start,
                        end: context.end,
                    },
                    token: item.token,
                    raw: source[bytes.0..bytes.1].to_owned(),
                });
            }
            continue;
        }
        for range in collect_class_list_token_ranges(class_list) {
            let raw_start = index
                .utf16_to_byte(context.start + range.range.start)
                .ok_or(LanguageError::InvalidRange)?;
            let raw_end = index
                .utf16_to_byte(context.start + range.range.end)
                .ok_or(LanguageError::InvalidRange)?;
            let raw = source[raw_start..raw_end].to_owned();
            positions.push(ClassPositionIr {
                range: SourceRange {
                    start: context.start + range.range.start,
                    end: context.start + range.range.end,
                },
                context_range: SourceRange {
                    start: context.start,
                    end: context.end,
                },
                token: unescape_token(&raw, &context.unescape),
                raw,
            });
        }
    }
    positions.sort_by_key(|position| (position.range.start, position.range.end));
    positions.dedup_by(|left, right| left.range == right.range);
    Ok(positions)
}

pub fn encode_semantic_tokens(source: &str, tokens: &[SemanticTokenInputIr]) -> Vec<u32> {
    encode_semantic_tokens_indexed(&DocumentIndex::new(source), tokens)
}

pub(crate) fn encode_semantic_tokens_indexed(
    index: &DocumentIndex,
    tokens: &[SemanticTokenInputIr],
) -> Vec<u32> {
    let mut cursor = index.cursor();
    let mut tokens = tokens
        .iter()
        .filter(|token| token.end > token.start)
        .cloned()
        .collect::<Vec<_>>();
    tokens.sort_by_key(|token| (token.start, token.end));

    let mut data = Vec::new();
    let mut previous_line = 0;
    let mut previous_character = 0;
    let mut previous_end = None;
    for token in tokens {
        if previous_end.is_some_and(|end| token.start < end) {
            continue;
        }
        let Some((start_line, start_character)) = cursor.position(token.start) else {
            continue;
        };
        let Some((end_line, end_character)) = cursor.position(token.end) else {
            continue;
        };
        if start_line != end_line {
            continue;
        }
        let Some(type_index) = SEMANTIC_TOKEN_TYPES
            .iter()
            .position(|token_type| *token_type == token.token_type)
        else {
            continue;
        };
        data.extend([
            start_line - previous_line,
            if start_line == previous_line {
                start_character - previous_character
            } else {
                start_character
            },
            end_character - start_character,
            type_index as u32,
            modifier_bits(&token.modifiers),
        ]);
        previous_line = start_line;
        previous_character = start_character;
        previous_end = Some(token.end);
    }
    data
}

const SEMANTIC_TOKEN_TYPES: [&str; 11] = [
    "class",
    "enumMember",
    "property",
    "variable",
    "function",
    "number",
    "string",
    "keyword",
    "modifier",
    "operator",
    "type",
];

const SEMANTIC_TOKEN_MODIFIERS: [&str; 24] = [
    "declaration",
    "defaultLibrary",
    "component",
    "directive",
    "important",
    "pseudoClass",
    "pseudoElement",
    "query",
    "quoted",
    "selector",
    "unit",
    "blockBrace",
    "declarationSeparator",
    "declarationTerminator",
    "directiveTerminator",
    "functionPunctuation",
    "valueSeparator",
    "valueOperator",
    "queryOperator",
    "queryPunctuation",
    "selectorCombinator",
    "selectorPunctuation",
    "pseudoClassDelimiter",
    "pseudoElementDelimiter",
];

fn modifier_bits(modifiers: &[String]) -> u32 {
    modifiers.iter().fold(0, |bits, modifier| {
        SEMANTIC_TOKEN_MODIFIERS
            .iter()
            .position(|candidate| *candidate == modifier)
            .map_or(bits, |index| bits | (1 << index))
    })
}

fn unescape_token(raw: &str, characters: &[String]) -> String {
    characters.iter().fold(raw.to_owned(), |token, character| {
        token.replace(&format!("\\{character}"), character)
    })
}

/// `text` with its HTML character references decoded, when the context has them.
fn decoded_references(
    text: &str,
    characters: &[String],
) -> Option<mastercss_source::DecodedHTMLAttribute> {
    (characters.iter().any(|character| character == "&") && text.contains('&'))
        .then(|| mastercss_source::decode_html_attribute(text))
}

/// The offset in `raw` of each UTF-16 offset in the token it decodes to.
pub(super) fn unescape_offsets(raw: &str, characters: &[String]) -> Vec<u32> {
    if let Some(decoded) = decoded_references(raw, characters) {
        return decoded
            .spans
            .iter()
            .flat_map(|span| (span.range.start..span.range.end).map(|_| span.source_range.start))
            .chain([utf16_len(raw)])
            .collect();
    }
    let mut token = raw.to_owned();
    let mut offsets = (0..=utf16_len(raw)).collect::<Vec<_>>();
    for character in characters {
        let escaped = format!("\\{character}");
        let mut removed = Vec::new();
        let mut byte_cursor = 0;
        let mut utf16_cursor = 0;
        for (index, _) in token.match_indices(&escaped) {
            utf16_cursor += utf16_len(&token[byte_cursor..index]);
            // Keep the escape's starting boundary and the character's ending boundary.
            removed.push((utf16_cursor + 1) as usize);
            utf16_cursor += utf16_len(&escaped);
            byte_cursor = index + escaped.len();
        }
        if removed.is_empty() {
            continue;
        }
        let mut removed = removed.into_iter().peekable();
        offsets = offsets
            .into_iter()
            .enumerate()
            .filter_map(|(index, offset)| {
                if removed.peek() == Some(&index) {
                    removed.next();
                    None
                } else {
                    Some(offset)
                }
            })
            .collect();
        token = token.replace(&escaped, character);
    }
    offsets
}
