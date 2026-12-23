#![forbid(unsafe_code)]

mod component_blocks;
mod extraction;
pub use extraction::{SourceOccurrenceIr, extract_source_result};
mod html_attribute;
mod html_class_values;
mod html_entities;
pub use html_attribute::{
    DecodedHTMLAttribute, HTMLAttributeSpan, decode_with_spans as decode_html_attribute,
};

use std::collections::HashSet;
use std::ops::Range;
use std::path::Path;

use oxc_allocator::Allocator;
use oxc_ast::ast::{
    BinaryExpression, CallExpression, Directive, ExportAllDeclaration, ExportFromDeclaration,
    Expression, ImportDeclaration, ImportExpression, ObjectProperty, PropertyKey, StringLiteral,
    TemplateLiteral,
};
use oxc_ast_visit::{Visit, walk};
use oxc_span::SourceType;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SourceExtractorKind {
    #[default]
    Auto,
    Raw,
    Oxc,
    Html,
    Astro,
    Markdown,
    Mdx,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceExtractionInputIr {
    pub source: String,
    pub content: String,
    #[serde(default)]
    pub kind: SourceExtractorKind,
    #[serde(default)]
    pub owner: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceBatchRequestIr {
    pub files: Vec<SourceExtractionInputIr>,
    #[serde(default)]
    pub html_attributes: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceExtractionIr {
    pub source: String,
    pub candidates: Vec<String>,
    pub occurrences: Vec<SourceOccurrenceIr>,
    pub diagnostics: Vec<mastercss_schema::Diagnostic>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceBatchIr {
    pub version: u32,
    pub files: Vec<SourceExtractionIr>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub html_attributes: Vec<DecodedHTMLAttribute>,
}

pub fn extract_source(input: &SourceExtractionInputIr) -> Vec<String> {
    extract_source_result(input).candidates
}

pub fn extract_source_batch(request: &SourceBatchRequestIr) -> SourceBatchIr {
    SourceBatchIr {
        version: mastercss_schema::SOURCE_BATCH_VERSION,
        files: request.files.iter().map(extract_source_result).collect(),
        html_attributes: request
            .html_attributes
            .iter()
            .map(|value| decode_html_attribute(value))
            .collect(),
    }
}

/// Extracts unvalidated Master CSS class-like candidates from arbitrary source.
/// Validation and CSS generation intentionally remain outside this crate.
pub fn extract_class_candidates(content: &str) -> Vec<String> {
    extraction::extract_classes("", content, SourceExtractorKind::Raw)
}

pub fn extract_oxc_classes(source: &str, content: &str) -> Vec<String> {
    extraction::extract_classes(source, content, SourceExtractorKind::Oxc)
}

pub fn extract_html_classes(source: &str, content: &str) -> Vec<String> {
    extraction::extract_classes(source, content, SourceExtractorKind::Html)
}

pub fn extract_astro_classes(source: &str, content: &str) -> Vec<String> {
    extraction::extract_classes(source, content, SourceExtractorKind::Astro)
}

/// The class-like tokens of a text. Each is a slice of it, so an unchanged text gives
/// every candidate its source range. The text of a string that a parser already separated
/// from host code is class text: `/*`, `//` and `import(` belong to classes such as
/// `(color:red/*keep*/)` or `(background:url(https://a.test/b.png))`.
pub(crate) fn class_tokens(text: &str) -> Vec<Range<usize>> {
    let mut tokens = Vec::new();
    // Classes separate at ASCII whitespace only, as class lists do: a no-break
    // space belongs to a value such as `(content:'a\u{a0}b')`.
    for block in text
        .split(|character: char| character.is_ascii_whitespace())
        .filter(|block| !block.is_empty())
    {
        let start = block.as_ptr() as usize - text.as_ptr() as usize;
        let mut parts = Vec::from_iter(std::iter::once(start..start + block.len()));
        let mut index = 0;
        while let Some(part) = parts.get(index).cloned() {
            index += 1;
            // Quotes delimit classes, except in a complete string, which may be part of
            // one, as in `(content:"a")`. The string can also hold classes of its own.
            let mut start = part.start;
            let mut cursor = part.start;
            for string in complete_string_ranges(&text[part.clone()])
                .into_iter()
                .map(|(start, end)| part.start + start..part.start + end)
                .chain(std::iter::once(part.end..part.end))
            {
                for (quote, _) in text[cursor..string.start].match_indices(['\'', '"', '`']) {
                    push_token(&mut tokens, text, start..cursor + quote);
                    start = cursor + quote + 1;
                }
                cursor = string.end;
                if string.len() > 2 {
                    parts.push(string.start + 1..string.end - 1);
                }
            }
            push_token(&mut tokens, text, start..part.end);
        }
    }
    tokens
}

/// Runs a parse on a stack sized to its source. Parsers and AST visitors recurse once per
/// nesting level, and a stack overflow aborts the host process, so a few kilobytes of
/// nested brackets, JSX, arrow functions or Markdown quotes must not reach the caller's
/// stack. Wasm hosts have no threads and trap instead.
pub(crate) fn with_source_stack<T: Send>(
    content_len: usize,
    parse: impl FnOnce() -> T + Send,
) -> T {
    #[cfg(target_arch = "wasm32")]
    let _ = content_len;

    #[cfg(not(target_arch = "wasm32"))]
    {
        // Short sources cannot nest deeper than an ordinary stack allows.
        const INLINE_LEN: usize = 256;
        const STACK_PER_SOURCE_BYTE: usize = 4096;
        const MIN_STACK: usize = 16 << 20;
        const MAX_STACK: usize = 1 << 30;
        if content_len > INLINE_LEN {
            let stack_size = content_len
                .saturating_mul(STACK_PER_SOURCE_BYTE)
                .clamp(MIN_STACK, MAX_STACK);
            let mut parse = Some(parse);
            let spawned = std::thread::scope(|scope| {
                std::thread::Builder::new()
                    .stack_size(stack_size)
                    .spawn_scoped(scope, || parse.take().map(|parse| parse()))
                    .ok()
                    .map(|handle| {
                        handle
                            .join()
                            .unwrap_or_else(|panic| std::panic::resume_unwind(panic))
                    })
            });
            // A host that cannot reserve the stack still parses on its own.
            match (spawned, parse) {
                (Some(Some(result)), _) => return result,
                (_, Some(parse)) => return parse(),
                _ => unreachable!("the spawned parse returns its result"),
            }
        }
    }
    parse()
}

/// The class names of Svelte `class:name={condition}` and `class:name` directives.
pub(crate) fn svelte_class_directives(template: &str) -> Vec<Range<usize>> {
    let mut names = Vec::new();
    for (index, directive) in template.match_indices("class:") {
        if !template[..index].ends_with(|character: char| character.is_whitespace()) {
            continue;
        }
        let start = index + directive.len();
        let end = template[start..]
            .find(|character: char| {
                character.is_whitespace()
                    || matches!(character, '=' | '>' | '/' | '{' | '}' | '"' | '\'' | '`')
            })
            .map_or(template.len(), |length| start + length);
        if start < end {
            names.push(start..end);
        }
    }
    names
}

/// The source type of a script file. JavaScript files may hold JSX, as Next.js and
/// Create React App components in `.js` files do.
pub(crate) fn script_source_type(source: &str) -> Option<SourceType> {
    let normalized_source = source.split('?').next().unwrap_or(source);
    SourceType::from_path(Path::new(normalized_source))
        .ok()
        .map(|source_type| {
            if source_type.is_javascript() {
                source_type.with_jsx(true)
            } else {
                source_type
            }
        })
}

/// Split an Astro component into its frontmatter script and its markup, as Astro's
/// compiler does: the fences may follow a BOM or blank lines and carry trailing spaces,
/// the closing fence may end the file or precede markup on its own line, and a `---`
/// inside a string, template literal, regular expression or comment does not close the script.
pub(crate) fn extract_astro_frontmatter(content: &str) -> (&str, &str) {
    let open = content.len()
        - content
            .trim_start_matches(['\u{feff}', ' ', '\t', '\r', '\n'])
            .len();
    let Some(after) = content[open..].strip_prefix("---") else {
        return ("", content);
    };
    let fence_end = after.trim_start_matches([' ', '\t']);
    if !(fence_end.is_empty() || fence_end.starts_with('\n') || fence_end.starts_with("\r\n")) {
        return ("", content);
    }
    let bytes = content.as_bytes();
    let start = content.len() - fence_end.len();
    let mut cursor = start;
    while cursor < bytes.len() {
        match bytes[cursor] {
            b'\n' if bytes[cursor + 1..].starts_with(b"---") => {
                let script = &content[start..cursor + 1];
                let markup = &content[cursor + 4..];
                return (script, markup);
            }
            quote @ (b'\'' | b'"') => {
                cursor += 1;
                while cursor < bytes.len()
                    && !matches!(bytes[cursor], b'\n')
                    && bytes[cursor] != quote
                {
                    cursor += if bytes[cursor] == b'\\' { 2 } else { 1 };
                }
            }
            b'`' => {
                cursor += 1;
                while cursor < bytes.len() && bytes[cursor] != b'`' {
                    cursor += if bytes[cursor] == b'\\' { 2 } else { 1 };
                }
            }
            b'/' if bytes.get(cursor + 1) == Some(&b'/') => {
                cursor = content[cursor..]
                    .find('\n')
                    .map_or(bytes.len(), |end| cursor + end)
                    - 1;
            }
            b'/' if bytes.get(cursor + 1) == Some(&b'*') => {
                cursor = content[cursor + 2..]
                    .find("*/")
                    .map_or(bytes.len(), |end| cursor + 2 + end + 1);
            }
            b'/' => {
                cursor = component_blocks::regex_end(content, cursor).unwrap_or(cursor + 1) - 1;
            }
            _ => {}
        }
        cursor += 1;
    }
    ("", content)
}

/// The ranges of the `<script>` elements of an Astro template.
pub(crate) fn astro_script_elements(markup: &str) -> Vec<Range<usize>> {
    use component_blocks::{Template, closing_tag, opening_tag_end};
    let mut elements = Vec::new();
    let mut cursor = 0;
    while let Some(offset) = markup[cursor..].find('<') {
        let start = cursor + offset;
        cursor = start + 1;
        if !starts_tag(markup.as_bytes(), start, b"script") {
            continue;
        }
        let Some(tag_end) = opening_tag_end(markup, start, Template::Svelte) else {
            break;
        };
        if markup[..tag_end].ends_with('/') {
            cursor = tag_end + 1;
        } else if let Some((_, end)) = closing_tag(markup, tag_end + 1, "script") {
            cursor = end;
        } else {
            break;
        }
        elements.push(start..cursor);
    }
    elements
}

/// Whether `<name` starts at `start`; `<StyleProvider>` and `<styled-box>` are other
/// elements than `<style>`.
fn starts_tag(source: &[u8], start: usize, name: &[u8]) -> bool {
    let name_start = start + 1;
    let name_end = name_start + name.len();
    source
        .get(name_start..name_end)
        .is_some_and(|tag| tag.eq_ignore_ascii_case(name))
        && source
            .get(name_end)
            .is_some_and(|byte| byte.is_ascii_whitespace() || matches!(byte, b'>' | b'/'))
}

fn source_url_literal(value: &str) -> bool {
    value.split_once("://").is_some_and(|(scheme, rest)| {
        !rest.is_empty()
            && scheme.starts_with(|c: char| c.is_ascii_alphabetic())
            && scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
    })
}

/// Collects the string values of a script, with the source range of each and whether it is
/// an attribute whose character references the range still holds.
#[derive(Default)]
struct ClassCandidateVisitor {
    records: Vec<(String, Range<usize>, bool)>,
    /// The source is the value of a class binding, where an object key names a class.
    class_binding: bool,
}

impl ClassCandidateVisitor {
    fn add_complete_fragment(
        &mut self,
        value: &str,
        range: Range<usize>,
        open_start: bool,
        open_end: bool,
    ) {
        // A quote separates classes too: in `<p class="flex">${text}` the expression
        // follows the attribute, not the class.
        let start = if open_start {
            value
                .find(|c: char| c.is_ascii_whitespace() || matches!(c, '\'' | '"' | '`'))
                .unwrap_or(value.len())
        } else {
            0
        };
        let end = if open_end {
            let space = value.rfind(|c: char| c.is_ascii_whitespace());
            let string = complete_string_ranges(value).last().map(|(_, end)| *end);
            space.max(string).unwrap_or(0)
        } else {
            value.len()
        };
        if start < end {
            self.add_class_string(&value[start..end], range);
        }
    }

    /// A class runs on into the next operand of `+` unless whitespace separates them, as
    /// in `'flex' + ' ' + name`.
    fn concatenation(&mut self, binary: &BinaryExpression<'_>) {
        let mut operands = Vec::new();
        push_operands(&binary.left, &mut operands);
        push_operands(&binary.right, &mut operands);
        let mut open = false;
        let mut open_ends = operands
            .iter()
            .rev()
            .map(|operand| {
                let open_end = open;
                open = match static_text(operand) {
                    Some(("", _)) => open,
                    Some((text, _)) => !text.starts_with(|c: char| c.is_ascii_whitespace()),
                    None => true,
                };
                open_end
            })
            .collect::<Vec<_>>();
        let mut open_start = false;
        for operand in operands {
            let open_end = open_ends.pop().unwrap_or_default();
            if let Some((text, range)) = static_text(operand) {
                self.add_complete_fragment(text, range, open_start, open_end);
                if !text.is_empty() {
                    open_start = !text.ends_with(|c: char| c.is_ascii_whitespace());
                }
            } else {
                self.visit_expression(operand);
                open_start = true;
            }
        }
    }

    fn add_class_string(&mut self, value: &str, range: Range<usize>) {
        self.records.push((value.to_owned(), range, false));
    }
}

fn push_operands<'e, 'a>(expression: &'e Expression<'a>, operands: &mut Vec<&'e Expression<'a>>) {
    match expression {
        Expression::BinaryExpression(binary)
            if binary.operator == oxc_syntax::operator::BinaryOperator::Addition =>
        {
            push_operands(&binary.left, operands);
            push_operands(&binary.right, operands);
        }
        _ => operands.push(expression),
    }
}

/// The text of a string or of a template literal without expressions, and its range.
fn static_text<'e>(expression: &'e Expression<'_>) -> Option<(&'e str, Range<usize>)> {
    let (text, span) = match expression {
        Expression::StringLiteral(literal) => (literal.value.as_str(), literal.span),
        Expression::TemplateLiteral(literal) if literal.expressions.is_empty() => {
            let value = &literal.quasis.first()?.value;
            (
                value.cooked.as_ref().unwrap_or(&value.raw).as_str(),
                literal.span,
            )
        }
        _ => return None,
    };
    Some((text, span.start as usize + 1..span.end as usize - 1))
}

impl<'a> Visit<'a> for ClassCandidateVisitor {
    fn visit_jsx_attribute(&mut self, attribute: &oxc_ast::ast::JSXAttribute<'a>) {
        if let Some(oxc_ast::ast::JSXAttributeValue::StringLiteral(literal)) = &attribute.value {
            let decoded = decode_html_attribute(literal.value.as_str());
            self.add_class_string(
                &decoded.value,
                literal.span.start as usize + 1..literal.span.end as usize - 1,
            );
            self.records.last_mut().unwrap().2 = true;
        } else {
            walk::walk_jsx_attribute(self, attribute);
        }
    }

    fn visit_binary_expression(&mut self, binary: &BinaryExpression<'a>) {
        if binary.operator == oxc_syntax::operator::BinaryOperator::Addition {
            self.concatenation(binary);
        } else {
            walk::walk_binary_expression(self, binary);
        }
    }

    fn visit_object_property(&mut self, property: &ObjectProperty<'a>) {
        if self.class_binding
            && !property.computed
            && let PropertyKey::StaticIdentifier(key) = &property.key
        {
            self.add_class_string(
                key.name.as_str(),
                key.span.start as usize..key.span.end as usize,
            );
        }
        walk::walk_object_property(self, property);
    }

    fn visit_string_literal(&mut self, literal: &StringLiteral<'a>) {
        self.add_class_string(
            literal.value.as_str(),
            literal.span.start as usize + 1..literal.span.end as usize - 1,
        );
    }

    fn visit_template_literal(&mut self, literal: &TemplateLiteral<'a>) {
        if literal.expressions.is_empty()
            && literal.quasis.len() == 1
            && let Some(element) = literal.quasis.first()
        {
            self.add_class_string(
                element
                    .value
                    .cooked
                    .as_ref()
                    .unwrap_or(&element.value.raw)
                    .as_str(),
                literal.span.start as usize + 1..literal.span.end as usize - 1,
            );
        } else {
            for (index, element) in literal.quasis.iter().enumerate() {
                let value = element
                    .value
                    .cooked
                    .as_ref()
                    .unwrap_or(&element.value.raw)
                    .as_str();
                self.add_complete_fragment(
                    value,
                    element.span.start as usize..element.span.end as usize,
                    index > 0,
                    index < literal.expressions.len(),
                );
            }
            for expression in &literal.expressions {
                self.visit_expression(expression);
            }
        }
    }

    fn visit_directive(&mut self, _directive: &Directive<'a>) {}

    fn visit_import_declaration(&mut self, _declaration: &ImportDeclaration<'a>) {}

    fn visit_import_expression(&mut self, _expression: &ImportExpression<'a>) {}

    fn visit_export_all_declaration(&mut self, _declaration: &ExportAllDeclaration<'a>) {}

    fn visit_export_from_declaration(&mut self, _declaration: &ExportFromDeclaration<'a>) {}

    fn visit_call_expression(&mut self, expression: &CallExpression<'a>) {
        if matches!(
            &expression.callee,
            Expression::Identifier(identifier) if identifier.name == "require"
        ) {
            return;
        }
        walk::walk_call_expression(self, expression);
    }
}

fn push_token(tokens: &mut Vec<Range<usize>>, text: &str, part: Range<usize>) {
    let candidate = trim_candidate(&text[part]);
    if !candidate.is_empty() && !should_exclude(candidate) {
        let start = candidate.as_ptr() as usize - text.as_ptr() as usize;
        tokens.push(start..start + candidate.len());
    }
}

/// Blanks the parts of raw text that hold no class text: comments, `<style>` elements,
/// module specifiers, and the `${` and `}` of placeholders, so `class={`grid ${size}`}`
/// yields `grid` and `size`. The rest keeps its offsets.
fn pre_exclude(source: &str) -> String {
    let bytes = source.as_bytes();
    let mut text = bytes.to_vec();
    // In a start tag `//` and `/*` are attribute text, as in `accept="image/*"`, and a
    // value may run over several lines. The count is that of its open braces, since an
    // expression may hold `>` and has comments of its own.
    let mut tag: Option<usize> = None;
    let mut style = None;
    let mut quote = None;
    let mut line_start = true;
    let mut block_comments = true;
    let mut cursor = 0;
    while cursor < bytes.len() {
        let mut excluded = None;
        let code = tag != Some(0);
        if std::mem::take(&mut line_start) && tag.is_none() {
            let line = source[cursor..].lines().next().unwrap_or_default();
            if imports_module(line) {
                excluded = Some(cursor + line.len());
            }
        }
        match bytes[cursor] {
            _ if excluded.is_some() => {}
            b'\n' => {
                line_start = true;
                if tag.is_none() {
                    quote = None;
                }
            }
            b'\\' if code && bytes.get(cursor + 1) != Some(&b'\n') => cursor += 1,
            byte if quote == Some(byte) => quote = None,
            b'i' | b'r' => excluded = module_specifier_end(source, cursor),
            b'<' if tag.is_none() || quote.is_none() => {
                if bytes[cursor..].starts_with(b"<!--") {
                    // An unclosed comment hides the rest, as in HTML.
                    let end = source[cursor..].find("-->");
                    excluded = Some(end.map_or(bytes.len(), |end| cursor + end + 3));
                } else if bytes.get(cursor + 1).is_some_and(u8::is_ascii_alphabetic) {
                    tag = Some(0);
                    quote = None;
                    style = starts_tag(bytes, cursor, b"style").then_some(cursor);
                }
            }
            _ if quote.is_some() => {}
            byte @ (b'\'' | b'"' | b'`') => quote = Some(byte),
            b'{' => tag = tag.map(|braces| braces + 1),
            b'}' => tag = tag.map(|braces| braces.saturating_sub(1)),
            b'>' if tag == Some(0) => {
                tag = None;
                if let Some(start) = style.take() {
                    let end = if bytes[cursor - 1] == b'/' {
                        cursor + 1
                    } else {
                        component_blocks::closing_tag(source, cursor + 1, "style")
                            .map_or(bytes.len(), |(_, end)| end)
                    };
                    cursor = start;
                    excluded = Some(end);
                }
            }
            b'/' if code && bytes.get(cursor + 1) == Some(&b'*') && block_comments => {
                excluded = source[cursor + 2..]
                    .find("*/")
                    .map(|end| cursor + 2 + end + 2);
                // Without an end `/*` is text, as in a prose `image/*`.
                block_comments = excluded.is_some();
            }
            // `https://` and `url(//a.test)` in template text are URLs, not comments.
            b'/' if code
                && bytes.get(cursor + 1) == Some(&b'/')
                && !matches!(bytes[..cursor].last(), Some(b':' | b'(')) =>
            {
                excluded = Some(line_comment_end(bytes, cursor));
            }
            _ => {}
        }
        if let Some(end) = excluded {
            blank(&mut text[cursor..end]);
            cursor = end;
        } else {
            cursor += 1;
        }
    }
    blank_placeholders(&mut text);
    String::from_utf8(text).expect("excluded text ends at character boundaries")
}

/// Overwrites source bytes with spaces, so what follows keeps its offset and its line.
pub(crate) fn blank(source: &mut [u8]) {
    for byte in source {
        if !matches!(*byte, b'\r' | b'\n') {
            *byte = b' ';
        }
    }
}

/// A line comment ends at the next tag of its line: in markup `//` is text, and what it
/// would hide may be the rest of a one-line template.
fn line_comment_end(bytes: &[u8], start: usize) -> usize {
    (start..bytes.len())
        .find(|&index| match bytes[index] {
            b'\n' => true,
            b'<' => bytes
                .get(index + 1)
                .is_some_and(|next| next.is_ascii_alphabetic() || matches!(next, b'/' | b'!')),
            _ => false,
        })
        .unwrap_or(bytes.len())
}

/// Whether a line of code only names modules. A line of markup never does, whatever its
/// text says.
fn imports_module(line: &str) -> bool {
    let line = line.trim_start();
    !line.contains('<')
        && (line.starts_with("import ")
            || line.starts_with("export ") && line.contains(" from ")
            || line.contains("import(")
            || line.contains("require("))
}

/// The end of the quoted specifier of the `import(` or `require(` call at `start`. In a
/// template only that is not class text; the rest of the line, such as its attributes, is.
fn module_specifier_end(source: &str, start: usize) -> Option<usize> {
    let call = &source[start..];
    let argument = call
        .strip_prefix("import(")
        .or_else(|| call.strip_prefix("require("))?
        .trim_start();
    let quote = argument
        .chars()
        .next()
        .filter(|quote| matches!(quote, '\'' | '"' | '`'))?;
    let specifier = &argument[1..1 + argument[1..].find(quote)?];
    (!specifier.contains('\n')).then(|| source.len() - argument.len() + 1 + specifier.len() + 1)
}

/// Blanks the `${` and `}` of each template-literal placeholder and keeps its expression,
/// whose strings may be classes, as in `${on ? 'p:2px' : ''}`. An unclosed one is text.
fn blank_placeholders(text: &mut [u8]) {
    let mut open = Vec::new();
    for index in 0..text.len() {
        match text[index] {
            b'{' => open.push(index),
            b'}' => {
                if let Some(start) = open.pop()
                    && text[..start].ends_with(b"$")
                {
                    blank(&mut text[start - 1..=start]);
                    text[index] = b' ';
                }
            }
            _ => {}
        }
    }
}

fn complete_string_ranges(source: &str) -> Vec<(usize, usize)> {
    let characters = source.char_indices().collect::<Vec<_>>();
    let mut ranges = Vec::new();
    // Once a quote finds no closing quote, no later quote of its kind can: both
    // scans reach the same unescaped state right after that later quote.
    let mut unclosed = [false; 3];
    let mut position = 0;
    while position < characters.len() {
        let (start, quote) = characters[position];
        let Some(kind) = ['\'', '"', '`'].iter().position(|&kind| kind == quote) else {
            position += 1;
            continue;
        };
        if unclosed[kind] {
            position += 1;
            continue;
        }
        let mut end_position = position + 1;
        let mut escaped = false;
        let mut found = None;
        while end_position < characters.len() {
            let (end, character) = characters[end_position];
            if escaped {
                escaped = false;
            } else if character == '\\' {
                escaped = true;
            } else if character == quote {
                found = Some((end + character.len_utf8(), end_position + 1));
                break;
            }
            end_position += 1;
        }
        if let Some((end, next_position)) = found {
            ranges.push((start, end));
            position = next_position;
        } else {
            unclosed[kind] = true;
            position += 1;
        }
    }
    ranges
}

fn trim_candidate(source: &str) -> &str {
    // Every step only shortens the slice, so an unchanged length means no change.
    let mut candidate = source;
    loop {
        let before = candidate.len();
        if let Some(equal) = candidate.find('=') {
            let prefix = &candidate[..equal];
            // An `=` inside an attribute selector, as in `block[aria-expanded=true]`,
            // belongs to the class.
            if !prefix.contains([':', '@', '~', '(', '[']) && !prefix.ends_with('@') {
                candidate = &candidate[equal + 1..];
            }
        }
        candidate = candidate.trim_end_matches(|character| {
            matches!(character, '(' | '[' | '{' | '\\' | ':' | '#' | '=' | '.')
        });
        if candidate.len() == before || candidate.is_empty() {
            return candidate;
        }
    }
}

fn should_exclude(candidate: &str) -> bool {
    // A native declaration head is a complete CSS component-value structure: its
    // value may hold brackets, braces, quotes and `:[`, so only the suffix after it
    // takes the source heuristics. Other parenthesized code is never a candidate.
    let suffix = match mastercss_lexer::parse_native_declaration(candidate) {
        Some(Ok(head)) => &candidate[head.suffix_start..],
        Some(Err(_)) => return true,
        None => candidate,
    };
    if !balanced_brackets(suffix) {
        return true;
    }
    if candidate.starts_with("${") && candidate.ends_with('}') {
        return false;
    }
    if suffix.ends_with(';')
        || suffix.contains("</")
        || contains_tag_like_pair(suffix)
        || suffix.ends_with('>')
        || suffix.contains("{{")
        || suffix.contains(":[")
        || suffix.contains("**")
        || candidate.starts_with("http://")
        || candidate.starts_with("https://")
        || candidate.starts_with("~/")
        || candidate.starts_with("./")
        || candidate.starts_with("../")
    {
        return true;
    }
    suffix.len() == candidate.len()
        && candidate.chars().next().is_none_or(|character| {
            !(character.is_alphanumeric() || matches!(character, '-' | '_'))
        })
}

fn contains_tag_like_pair(source: &str) -> bool {
    let characters = source.chars().collect::<Vec<_>>();
    for (start, character) in characters.iter().enumerate() {
        if *character != '<'
            || characters
                .get(start + 1)
                .is_none_or(|next| !next.is_alphanumeric() && *next != '_')
        {
            continue;
        }
        let mut cursor = start + 1;
        while let Some(character) = characters.get(cursor) {
            if *character == '>' {
                return true;
            }
            if !character.is_alphanumeric() && !matches!(character, '_' | '-') {
                break;
            }
            cursor += 1;
        }
    }
    false
}

fn balanced_brackets(source: &str) -> bool {
    let mut stack = Vec::new();
    let mut quote = None;
    let mut escaped = false;
    for character in source.chars() {
        if escaped {
            escaped = false;
            continue;
        }
        if character == '\\' {
            escaped = true;
            continue;
        }
        if let Some(current) = quote {
            if character == current {
                quote = None;
            }
            continue;
        }
        if matches!(character, '\'' | '"' | '`') {
            quote = Some(character);
        } else if matches!(character, '(' | '[' | '{') {
            stack.push(character);
        } else if matches!(character, ')' | ']' | '}') {
            let Some(open) = stack.pop() else {
                return false;
            };
            if !matches!((open, character), ('(', ')') | ('[', ']') | ('{', '}')) {
                return false;
            }
        }
    }
    stack.is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_mixed_source_candidates_in_insertion_order() {
        let source = r#"
            import styles from './style.css'
            const cls = "fg-red flex:hover"
            const nested = { class: '(content:"a;b") (background:url("/logo.png"))' }
        "#;
        assert_eq!(
            extract_class_candidates(source),
            vec![
                "const",
                "cls",
                "fg-red",
                "flex:hover",
                "nested",
                "class",
                "(content:\"a;b\")",
                "a;b",
                "(background:url(\"/logo.png\"))",
            ]
        );
    }

    #[test]
    fn excludes_groups_and_interpolation_placeholders() {
        assert_eq!(
            extract_class_candidates(
                r#"<div class="{color:red;background:blue} (color:red;background:blue)" data-id="${id}"></div>"#
            ),
            vec!["id"]
        );
    }

    #[test]
    fn keeps_native_custom_properties_but_not_dollar_prefixed_words() {
        assert_eq!(
            extract_class_candidates(r#"<div class="(--token:1rem) $token:1rem"></div>"#),
            vec!["(--token:1rem)"]
        );
    }

    #[test]
    fn keeps_query_and_selector_suffixes_but_rejects_bracket_values_and_markup_tails() {
        assert_eq!(
            extract_class_candidates(
                r#"(font:1rem)@<789 (font:1rem)@<=789 (font:1rem)@>=789 (font:1rem)@>789 block>li:hover {color:red;block}>li .something{bg:white} font-size:[clamp(1rem,2vw,3rem)] document.querySelector<HTMLButtonElement>('#counter') html> {data}>"#
            ),
            vec![
                "(font:1rem)@<789",
                "(font:1rem)@<=789",
                "(font:1rem)@>=789",
                "(font:1rem)@>789",
                "block>li:hover",
            ]
        );
    }

    #[test]
    fn extracts_static_javascript_and_typescript_strings_with_oxc() {
        let source = r#"
            const classes = 'block mx-auto'
            const active = clsx('fg-red', { '(padding:4px)': ok })
            element.classList.add('flex')
            export function App() {
                return <div className="hidden (margin:2px)" />
            }
        "#;
        assert_eq!(
            extract_oxc_classes("component.tsx", source),
            vec![
                "block",
                "mx-auto",
                "fg-red",
                "(padding:4px)",
                "flex",
                "hidden",
                "(margin:2px)"
            ]
        );
    }

    #[test]
    fn ignores_module_specifiers_require_imports_and_directives_with_oxc() {
        let source = r#"
            'use client'
            import React from 'react'
            export { helper } from 'pkg'
            export { helper as "p-md" } from 'mx-auto'
            export * from 'hidden'
            async function load() { await import('lazy-module') }
            const fs = require('fs')
            const classes = 'block fg-red'
            export const exportedClasses = 'flex'
        "#;
        assert_eq!(
            extract_oxc_classes("component.tsx", source),
            vec!["block", "fg-red", "flex"]
        );
    }

    #[test]
    fn extracts_html_class_attributes_and_delegates_scripts_to_oxc() {
        let source = r#"
            <div class="block (margin:auto)"></div>
            <script>
                element.classList.add('fg-red', 'p-md')
                const classes = 'flex hidden'
            </script>
            <main class="grid"></main>
        "#;
        assert_eq!(
            extract_html_classes("index.html", source),
            vec![
                "block",
                "(margin:auto)",
                "fg-red",
                "p-md",
                "flex",
                "hidden",
                "grid"
            ]
        );
    }

    #[test]
    fn extracts_astro_frontmatter_scripts_and_markup_but_not_styles() {
        let classes = extract_astro_classes(
            "Page.astro",
            "---\nconst frontmatterClasses = 'fg-red'\n---\n<script>const scriptClasses = 'p-md'</script><style>.ignored { color: red; }</style><main class=\"block (margin:auto)\">Hello</main>",
        );
        assert_eq!(classes, ["fg-red", "p-md", "block", "(margin:auto)"]);
    }

    #[test]
    fn javascript_literals_keep_comments_and_urls_inside_classes() {
        let classes = [
            "(color:red/*keep*/)",
            "(background:url(https://a.test/b.png))",
            "(background:url('https://a.test/c.png'))",
        ];
        let list = classes.join(" ");
        let source = format!(
            "// fg-red\n/* p-md */\nconst a = <div className=\"{list}\" />;\nconst b = `{list}`; // m-md"
        );
        assert_eq!(extract_oxc_classes("component.tsx", &source), classes);
        let result = extract_source_result(&SourceExtractionInputIr {
            source: "component.tsx".into(),
            content: source.clone(),
            kind: SourceExtractorKind::default(),
            owner: None,
        });
        assert_eq!(result.candidates, classes);
    }

    #[test]
    fn extracts_native_declaration_heads_alike_in_every_source_kind() {
        let classes = [
            "(display:block)[aria-expanded=true]:hover@sm",
            "(grid-template-columns:[start]|1fr|[end])",
            "(content:')')::before",
            "(background-image:url(/a{b.svg))",
            "(--x:{a;b})",
            "(flex:1|1|auto):hover",
            "flex:hover",
        ];
        let list = classes.join(" ");
        let expected = classes.to_vec();
        assert_eq!(extract_class_candidates(&list), expected);
        assert_eq!(
            extract_html_classes("index.html", &format!(r#"<div class="{list}"></div>"#)),
            expected
        );
        assert_eq!(
            extract_oxc_classes(
                "component.tsx",
                &format!("const a = <div className=\"{list}\" />; el.classList.add(`{list}`)")
            ),
            expected
        );
        assert_eq!(
            extract_astro_classes("Page.astro", &format!("<main class=\"{list}\"></main>")),
            expected
        );
        // Parenthesized code is never a declaration head unless it is one.
        assert_eq!(
            extract_class_candidates("(a) (a,b) (x.y) (fn()) ({a:b}) (a?b:c) (display:block"),
            Vec::<String>::new()
        );
    }
}
