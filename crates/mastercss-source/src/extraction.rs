use super::*;
use html_class_values::Part;
use mastercss_lexer::Utf16Index;
use mastercss_schema::{Diagnostic, DiagnosticPhase, DiagnosticSeverity, ErrorCode, SourceRange};
use oxc_parser::Parser;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceOccurrenceIr {
    pub candidate: String,
    pub source: String,
    pub range: SourceRange,
    pub context_range: SourceRange,
    /// A transformed JS literal may map to its enclosing expression span.
    pub range_kind: String,
    pub extractor: String,
    pub content_kind: String,
    pub owner: String,
    pub included: bool,
    pub reason: String,
}

pub fn extract_source_result(input: &SourceExtractionInputIr) -> SourceExtractionIr {
    crate::with_source_stack(input.content.len(), || extract(input, false))
}

/// The candidates of a source of one kind. A script of a page that does not parse is
/// skipped, and the rest of the page still contributes.
pub(crate) fn extract_classes(
    source: &str,
    content: &str,
    kind: SourceExtractorKind,
) -> Vec<String> {
    let input = SourceExtractionInputIr {
        source: source.into(),
        content: content.into(),
        kind,
        owner: None,
    };
    crate::with_source_stack(content.len(), || extract(&input, true)).candidates
}

fn extract(input: &SourceExtractionInputIr, skip_invalid_scripts: bool) -> SourceExtractionIr {
    let mut output = SourceExtractionIr {
        source: input.source.clone(),
        candidates: Vec::new(),
        occurrences: Vec::new(),
        diagnostics: Vec::new(),
    };
    let offsets = Utf16Index::new(&input.content);
    let mut collector = Collector {
        input,
        offsets: &offsets,
        output: &mut output,
        seen: HashSet::new(),
        ranges: HashSet::new(),
        skip_invalid_scripts,
    };
    let path = input.source.split('?').next().unwrap_or(&input.source);
    let extension = Path::new(path)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    // Single-file components: script blocks are JavaScript, not template text.
    let component =
        input.kind == SourceExtractorKind::Auto && matches!(extension.as_str(), "svelte" | "vue");
    let kind = if input.kind == SourceExtractorKind::Auto {
        match extension.as_str() {
            "md" | "markdown" => SourceExtractorKind::Markdown,
            "mdx" => SourceExtractorKind::Mdx,
            "js" | "jsx" | "cjs" | "mjs" | "ts" | "tsx" | "cts" | "mts" => SourceExtractorKind::Oxc,
            "html" | "htm" => SourceExtractorKind::Html,
            "astro" => SourceExtractorKind::Astro,
            _ => SourceExtractorKind::Raw,
        }
    } else {
        input.kind
    };
    let result = match kind {
        _ if component => collector.component(&extension),
        SourceExtractorKind::Oxc => collector.javascript(&input.content, 0, 0, "javascript"),
        SourceExtractorKind::Html => collector.html(&input.content, 0),
        SourceExtractorKind::Markdown | SourceExtractorKind::Mdx => {
            collector.markdown(kind == SourceExtractorKind::Mdx)
        }
        SourceExtractorKind::Astro => collector.astro(),
        _ => {
            collector.text(0..input.content.len(), "text", false);
            Ok(())
        }
    };
    if let Err((message, range)) = result {
        // A failed parse is never a successful empty-file update.
        output.candidates.clear();
        output.occurrences.clear();
        output.diagnostics.push(Diagnostic { code: ErrorCode::SourceParseError, phase: DiagnosticPhase::Compiler, severity: DiagnosticSeverity::Error, message, source: Some(input.source.clone()), range: Some(utf16_range(&offsets, range)), notes: vec!["Previous successful source contributions must be retained; use kind: 'raw' only for deliberate text extraction.".into()] });
    }
    output
}

impl Collector<'_> {
    /// Svelte and Vue components: each JavaScript block through Oxc like a module (or as
    /// text when it does not parse), styles skipped, and the template, whose syntax is not
    /// HTML, as text.
    fn component(&mut self, extension: &str) -> ExtractionResult {
        let input = self.input;
        let content = input.content.as_str();
        let mut cursor = 0;
        use crate::component_blocks::{ScriptLanguage, Template};
        let template = if extension == "vue" {
            Template::Vue
        } else {
            Template::Svelte
        };
        for block in crate::component_blocks::blocks(content, template) {
            self.component_text(cursor..block.range.start, template);
            if let Some((body, language)) = block.script {
                let source_type = match language {
                    ScriptLanguage::JavaScript => SourceType::mjs(),
                    ScriptLanguage::TypeScript => SourceType::ts(),
                    ScriptLanguage::Jsx => SourceType::jsx(),
                    ScriptLanguage::Tsx => SourceType::tsx(),
                };
                let parsed = self.javascript_as(
                    &content[body.clone()],
                    body.start,
                    0,
                    if extension == "vue" {
                        "vue-script"
                    } else {
                        "svelte-script"
                    },
                    Some(source_type),
                );
                // The framework compiler reports its own script errors. Read a script that
                // does not parse as text, as before script blocks were parsed, instead of
                // failing the build over a block this reader may have cut wrongly.
                if parsed.is_err() {
                    self.text(body, "template", false);
                }
            }
            cursor = block.range.end;
        }
        self.component_text(cursor..content.len(), template);
        Ok(())
    }

    /// Template text of a component. A Svelte `class:name={on}` directive, or its
    /// `class:name` shorthand, toggles the class `name`.
    fn component_text(&mut self, range: Range<usize>, template: crate::component_blocks::Template) {
        let svelte = template == crate::component_blocks::Template::Svelte;
        self.text(range.clone(), "template", svelte);
        if svelte {
            let input = self.input;
            let text = &input.content[range.clone()];
            let names = crate::svelte_class_directives(text);
            self.add(text, range, "svelte", "class-directive", true, names);
        }
    }

    /// Source read as text, not parsed: templates, and languages without a parser here. In
    /// a template that writes attribute values as `{expression}`, `expressions` is `true`.
    fn text(&mut self, range: Range<usize>, content_kind: &str, expressions: bool) {
        let text = crate::pre_exclude(&self.input.content[range.clone()]);
        let parts = if expressions {
            html_class_values::template_parts(&text)
        } else {
            html_class_values::parts(&text)
        };
        self.text_tokens(&text, range.clone(), "raw", content_kind, &parts);
        self.class_attributes(&text, range.start, parts);
    }

    /// The tokens of a text, except in its class attributes with character references:
    /// those are class lists only once decoded.
    fn text_tokens(
        &mut self,
        text: &str,
        range: Range<usize>,
        extractor: &str,
        content_kind: &str,
        parts: &[Part<'_>],
    ) {
        let mut readable = text.as_bytes().to_vec();
        for part in parts {
            if let Part::Class(raw) | Part::Binding(raw) = part
                && html_attribute::decode(raw) != *raw
            {
                let start = offset_in(text, raw);
                crate::blank(&mut readable[start..start + raw.len()]);
            }
        }
        let readable = String::from_utf8(readable).expect("attributes are whole characters");
        let tokens = crate::class_tokens(&readable);
        self.add(&readable, range, extractor, content_kind, true, tokens);
    }

    /// The classes of markup that its text does not spell out: unquoted attributes,
    /// attributes with character references, and bindings.
    fn class_attributes(&mut self, text: &str, offset: usize, parts: Vec<Part<'_>>) {
        for part in parts {
            match part {
                Part::Class(raw) => {
                    let start = offset_in(text, raw);
                    let quoted = text[..start].ends_with(['"', '\'']);
                    if !quoted || html_attribute::decode(raw) != raw {
                        self.html_attribute(raw, offset + start, true);
                    }
                }
                Part::Script(_) => {}
                part => self.class_binding(text, offset, part),
            }
        }
    }

    fn astro(&mut self) -> ExtractionResult {
        let input = self.input;
        let (frontmatter, markup) = extract_astro_frontmatter(&input.content);
        if input.content.starts_with("---")
            && markup.len() == input.content.len()
            && !self.skip_invalid_scripts
        {
            return Err(("Unclosed Astro frontmatter".into(), 0..input.content.len()));
        }
        if !frontmatter.is_empty() {
            let start = offset_in(&input.content, frontmatter);
            let parsed = self.javascript(frontmatter, start, 0, "astro-frontmatter");
            self.script_result(parsed)?;
        }
        let offset = input.content.len() - markup.len();
        self.html_parts(
            markup,
            offset,
            html_class_values::template_parts(markup),
            Some(SourceType::ts()),
        )?;
        // The rest of a template, such as component properties, is read as text.
        let mut text = markup.as_bytes().to_vec();
        for script in crate::astro_script_elements(markup) {
            crate::blank(&mut text[script]);
        }
        let text = String::from_utf8(text).expect("elements are whole characters");
        let text = crate::pre_exclude(&text);
        let parts = html_class_values::template_parts(&text);
        let range = offset..input.content.len();
        self.text_tokens(&text, range, "astro", "template", &parts);
        Ok(())
    }
}

type ExtractionResult = Result<(), (String, Range<usize>)>;
struct Collector<'a> {
    input: &'a SourceExtractionInputIr,
    offsets: &'a Utf16Index,
    output: &'a mut SourceExtractionIr,
    seen: HashSet<String>,
    /// The ranges already reported, as a template is read both by attribute and as text.
    ranges: HashSet<(u32, u32)>,
    skip_invalid_scripts: bool,
}

/// The offset of a slice in the text it was taken from.
fn offset_in(text: &str, slice: &str) -> usize {
    slice.as_ptr() as usize - text.as_ptr() as usize
}

fn utf16_range(offsets: &Utf16Index, range: Range<usize>) -> SourceRange {
    SourceRange {
        start: offsets
            .byte_to_utf16(range.start)
            .expect("source range start is a character boundary"),
        end: offsets
            .byte_to_utf16(range.end)
            .expect("source range end is a character boundary"),
    }
}

impl Collector<'_> {
    /// Adds the `tokens` of `text`, which is the source at `range` or a value made from it.
    /// A token that is unchanged source has its own range; others report the expression.
    fn add(
        &mut self,
        text: &str,
        range: Range<usize>,
        extractor: &str,
        content_kind: &str,
        included: bool,
        tokens: Vec<Range<usize>>,
    ) {
        let input = self.input;
        let original = &input.content[range.clone()];
        let context_range = utf16_range(self.offsets, range.clone());
        let mut transformed = HashSet::new();
        for token in tokens {
            let candidate = &text[token.clone()];
            let precise =
                original.len() == text.len() && original.get(token.clone()) == Some(candidate);
            let source_range = if precise {
                range.start + token.start..range.start + token.end
            } else if transformed.insert(candidate) {
                range.clone()
            } else {
                continue;
            };
            let source_range = utf16_range(self.offsets, source_range);
            if precise && included && !self.ranges.insert((source_range.start, source_range.end)) {
                continue;
            }
            let url = source_url_literal(candidate);
            let included = included && !url;
            self.output.occurrences.push(SourceOccurrenceIr {
                candidate: candidate.into(),
                source: input.source.clone(),
                range: source_range,
                context_range: context_range.clone(),
                range_kind: if precise { "token" } else { "expression" }.into(),
                extractor: extractor.into(),
                content_kind: content_kind.into(),
                owner: input.owner.clone().unwrap_or_else(|| "project".into()),
                included,
                reason: if url {
                    "url-literal"
                } else if included {
                    "static-source"
                } else {
                    "markdown-display"
                }
                .into(),
            });
            if included && self.seen.insert(candidate.into()) {
                self.output.candidates.push(candidate.into());
            }
        }
    }

    fn javascript(
        &mut self,
        source: &str,
        offset: usize,
        prefix: usize,
        content_kind: &str,
    ) -> ExtractionResult {
        self.javascript_as(source, offset, prefix, content_kind, None)
    }

    fn javascript_as(
        &mut self,
        source: &str,
        offset: usize,
        prefix: usize,
        content_kind: &str,
        source_type: Option<SourceType>,
    ) -> ExtractionResult {
        let allocator = Allocator::default();
        let source_type = if let Some(source_type) = source_type {
            source_type
        } else if prefix == 0 && content_kind == "javascript" {
            crate::script_source_type(&self.input.source).unwrap_or(SourceType::tsx())
        } else if content_kind == "astro-frontmatter" {
            SourceType::ts()
        } else {
            SourceType::tsx()
        };
        // Astro frontmatter may end the component early, e.g. `return Astro.redirect(url)`.
        let options = oxc_parser::ParseOptions {
            allow_return_outside_function: content_kind == "astro-frontmatter",
            ..Default::default()
        };
        let parsed = Parser::new(&allocator, source, source_type)
            .with_options(options)
            .parse();
        if let Some(error) = parsed.diagnostics.first() {
            return Err((
                format!("Invalid {content_kind}: {error}"),
                offset
                    ..(offset + source.len().saturating_sub(prefix)).min(self.input.content.len()),
            ));
        }
        let mut visitor = ClassCandidateVisitor {
            class_binding: content_kind == "class-expression",
            ..Default::default()
        };
        visitor.visit_program(&parsed.program);
        let input = self.input;
        for (value, range, html) in visitor.records {
            let start = offset + range.start.saturating_sub(prefix);
            let end = (offset + range.end.saturating_sub(prefix)).min(input.content.len());
            let original = &input.content[start..end];
            if html {
                self.html_attribute(original, start, false);
            } else {
                let tokens = crate::class_tokens(&value);
                self.add(&value, start..end, "oxc", content_kind, true, tokens);
                // A string may hold markup, such as an inline Angular template.
                if original == value && value.contains('<') {
                    let parts = html_class_values::parts(original);
                    self.class_attributes(original, start, parts);
                }
            }
        }
        Ok(())
    }

    fn script_result(&self, result: ExtractionResult) -> ExtractionResult {
        if self.skip_invalid_scripts {
            Ok(())
        } else {
            result
        }
    }

    /// The classes of a `[class.name]` attribute, a `class={…}` expression or a binding
    /// such as `:class="{ flex: on }"`: strings and object keys, or, when the value is in
    /// another syntax than JavaScript, its text.
    fn class_binding(&mut self, source: &str, offset: usize, part: Part<'_>) {
        let (raw, value) = match part {
            Part::Name(name) => (name, name.into()),
            Part::Expression(expression) => (expression, expression.into()),
            Part::Binding(raw) => (raw, html_attribute::decode(raw)),
            Part::Class(_) | Part::Script(_) => return,
        };
        let start = offset + offset_in(source, raw);
        let range = start..start + raw.len();
        if let Part::Name(_) = part {
            let name = std::iter::once(0..raw.len()).collect();
            return self.add(raw, range, "html", "class-binding", true, name);
        }
        // Without character references the offsets of the value are those of the source.
        let expression = format!("({value})");
        if value != raw
            || self
                .javascript(&expression, start, 1, "class-expression")
                .is_err()
        {
            let text = crate::pre_exclude(&value);
            let tokens = crate::class_tokens(&text);
            self.add(&text, range, "html", "class-binding", true, tokens);
        }
    }

    /// The class list of an attribute. In `text` that no HTML parser would read as is,
    /// such as a PHP template, only class-like tokens of it are classes.
    fn html_attribute(&mut self, raw: &str, start: usize, text: bool) {
        let decoded = decode_html_attribute(raw);
        let context_range = utf16_range(self.offsets, start..start + raw.len());
        let base = context_range.start;
        for token in mastercss_lexer::collect_class_list_token_ranges(&decoded.value) {
            if text && crate::should_exclude(&token.token) {
                continue;
            }
            let included = !source_url_literal(&token.token);
            let spans = decoded
                .spans
                .iter()
                .filter(|span| {
                    span.range.start < token.range.end && span.range.end > token.range.start
                })
                .collect::<Vec<_>>();
            if let (Some(first), Some(last)) = (spans.first(), spans.last()) {
                let range = SourceRange {
                    start: base + first.source_range.start,
                    end: base + last.source_range.end,
                };
                if !self.ranges.insert((range.start, range.end)) {
                    continue;
                }
                self.output.occurrences.push(SourceOccurrenceIr {
                    candidate: token.token.clone(),
                    source: self.input.source.clone(),
                    range,
                    context_range: context_range.clone(),
                    range_kind: "token".into(),
                    extractor: "html".into(),
                    content_kind: "class-attribute".into(),
                    owner: self.input.owner.clone().unwrap_or_else(|| "project".into()),
                    included,
                    reason: if included {
                        "static-source"
                    } else {
                        "url-literal"
                    }
                    .into(),
                });
                if included && self.seen.insert(token.token.clone()) {
                    self.output.candidates.push(token.token);
                }
            }
        }
    }

    fn html(&mut self, source: &str, offset: usize) -> ExtractionResult {
        self.html_parts(source, offset, html_class_values::parts(source), None)
    }

    /// `script_type` overrides the source type of `<script>` bodies: Astro scripts are TypeScript.
    fn html_parts(
        &mut self,
        source: &str,
        offset: usize,
        parts: Vec<Part<'_>>,
        script_type: Option<SourceType>,
    ) -> ExtractionResult {
        for part in parts {
            match part {
                Part::Class(raw) => {
                    self.html_attribute(raw, offset + offset_in(source, raw), false);
                }
                Part::Script(script) => {
                    let start = offset + offset_in(source, script);
                    let parsed = self.javascript_as(script, start, 0, "script", script_type);
                    self.script_result(parsed)?;
                }
                part => self.class_binding(source, offset, part),
            }
        }
        Ok(())
    }

    fn markdown(&mut self, mdx: bool) -> ExtractionResult {
        let result = self.markdown_document(mdx, false);
        if !mdx || result.is_ok() {
            return result;
        }
        // Counting braces ends an expression early or late when a string, comment or regular
        // expression of it holds one. Parsing at every brace is exact, but too slow to do first.
        self.output.candidates.clear();
        self.output.occurrences.clear();
        self.seen.clear();
        self.ranges.clear();
        self.markdown_document(mdx, true)
    }

    fn markdown_document(&mut self, mdx: bool, parse_expressions: bool) -> ExtractionResult {
        let mut options = if mdx {
            markdown::ParseOptions::mdx()
        } else {
            markdown::ParseOptions::gfm()
        };
        options.constructs.frontmatter = true;
        if mdx {
            options.mdx_esm_parse = Some(Box::new(|value| {
                let allocator = Allocator::default();
                let parsed = Parser::new(&allocator, value, SourceType::tsx()).parse();
                if parsed.diagnostics.is_empty() {
                    markdown::MdxSignal::Ok
                } else {
                    markdown::MdxSignal::Eof(
                        "Invalid MDX ESM".into(),
                        Box::new("master-css".into()),
                        Box::new("SOURCE_PARSE_ERROR".into()),
                    )
                }
            }));
        }
        if parse_expressions {
            let budget = std::cell::Cell::new(MAX_MDX_EXPRESSION_BYTES);
            options.mdx_expression_parse = Some(Box::new(move |value, kind| {
                mdx_expression_signal(value, kind, &budget)
            }));
        }
        let tree = markdown_tree(&self.input.content, &options)
            .map_err(|message| (message, 0..self.input.content.len()))?;
        let mut masked = self.input.content.as_bytes().to_vec();
        mask_display(&tree, &mut masked);
        let masked = String::from_utf8(masked).expect("mask retains UTF-8 boundaries");
        self.markdown_node(&tree, &masked)
    }

    /// Text that a page shows, whose classes are reported but not included.
    fn display(&mut self, range: Range<usize>) {
        let text = crate::pre_exclude(&self.input.content[range.clone()]);
        let tokens = crate::class_tokens(&text);
        self.add(&text, range, "markdown-rs", "display", false, tokens);
    }

    fn record_nested_display(&mut self, node: &markdown::mdast::Node) {
        use markdown::mdast::Node;
        if matches!(
            node,
            Node::Code(_) | Node::InlineCode(_) | Node::Text(_) | Node::Yaml(_) | Node::Toml(_)
        ) {
            if let Some(position) = node.position() {
                let range = position.start.offset..position.end.offset;
                self.display(range);
            }
        } else if let Some(children) = node.children() {
            for child in children {
                self.record_nested_display(child);
            }
        }
    }

    fn markdown_node(&mut self, node: &markdown::mdast::Node, masked: &str) -> ExtractionResult {
        use markdown::mdast::Node;
        let range = node
            .position()
            .map(|position| position.start.offset..position.end.offset);
        if let Some(range) = range {
            match node {
                Node::MdxJsxFlowElement(_) | Node::MdxJsxTextElement(_) => {
                    self.javascript(
                        &format!("({})", &masked[range.clone()]),
                        range.start,
                        1,
                        "mdx-jsx",
                    )?;
                    self.record_nested_display(node);
                    return Ok(());
                }
                Node::MdxFlowExpression(_) | Node::MdxTextExpression(_) => {
                    return self.javascript(
                        &format!("[{}]", &self.input.content[range.start + 1..range.end - 1]),
                        range.start + 1,
                        1,
                        "mdx-expression",
                    );
                }
                Node::MdxjsEsm(_) => {
                    return self.javascript(
                        &self.input.content[range.clone()],
                        range.start,
                        0,
                        "mdx-esm",
                    );
                }
                Node::Html(_) => return self.html(&self.input.content[range.clone()], range.start),
                Node::Code(_)
                | Node::InlineCode(_)
                | Node::Text(_)
                | Node::Yaml(_)
                | Node::Toml(_) => {
                    self.display(range);
                    return Ok(());
                }
                _ => {}
            }
        }
        if let Some(children) = node.children() {
            for child in children {
                self.markdown_node(child, masked)?;
            }
        }
        Ok(())
    }
}

/// The most expression source one document may parse to find closing braces. Each brace
/// parses its expression again, so a long unfinished one would take quadratic time.
const MAX_MDX_EXPRESSION_BYTES: usize = 8 << 20;

/// Whether an MDX expression is complete at a closing brace.
fn mdx_expression_signal(
    value: &str,
    kind: &markdown::MdxExpressionKind,
    budget: &std::cell::Cell<usize>,
) -> markdown::MdxSignal {
    let wrapped = match kind {
        markdown::MdxExpressionKind::AttributeExpression => format!("({{{value}}})"),
        // An expression may be empty or hold only a comment.
        _ => format!("[{value}]"),
    };
    let remaining = budget.get().checked_sub(wrapped.len());
    budget.set(remaining.unwrap_or(0));
    let allocator = Allocator::default();
    if remaining.is_none()
        || Parser::new(&allocator, &wrapped, SourceType::tsx())
            .parse()
            .diagnostics
            .is_empty()
    {
        markdown::MdxSignal::Ok
    } else {
        markdown::MdxSignal::Eof(
            "Invalid MDX expression".into(),
            Box::new("master-css".into()),
            Box::new("SOURCE_PARSE_ERROR".into()),
        )
    }
}

/// Parses Markdown. The parser panics on some unfinished documents, such as `1. <p` after
/// a thematic break, and a panic that reaches the binding aborts its host. Wasm hosts
/// cannot unwind and trap instead.
fn markdown_tree(
    content: &str,
    options: &markdown::ParseOptions,
) -> Result<markdown::mdast::Node, String> {
    thread_local! {
        static PARSING: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
    }
    static QUIET: std::sync::Once = std::sync::Once::new();
    // The failure is reported as a diagnostic, not as a crash.
    QUIET.call_once(|| {
        let report = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |panic| {
            if !PARSING.get() {
                report(panic);
            }
        }));
    });
    PARSING.set(true);
    let parsed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        markdown::to_mdast(content, options)
    }));
    PARSING.set(false);
    match parsed {
        Ok(tree) => tree.map_err(|error| error.to_string()),
        Err(_) => Err("The Markdown parser failed on this document".into()),
    }
}

fn mask_display(node: &markdown::mdast::Node, source: &mut [u8]) {
    use markdown::mdast::Node;
    if matches!(
        node,
        Node::Code(_) | Node::InlineCode(_) | Node::Text(_) | Node::Yaml(_) | Node::Toml(_)
    ) {
        if let Some(position) = node.position() {
            crate::blank(&mut source[position.start.offset..position.end.offset]);
        }
    } else if let Some(children) = node.children() {
        for child in children {
            mask_display(child, source);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn occurrences_are_tokens_not_substrings() {
        for (source, content, expected) in [
            (
                "a.vue",
                "<template><p class=\"flex inline-flex a\">flexible area</p><b class=\"flex\"/></template>",
                vec![("flex", vec![20, 67]), ("a", vec![37])],
            ),
            (
                "a.tsx",
                "const b = <p className={'flex inline-flex flex'} />",
                vec![("flex", vec![25, 42])],
            ),
            (
                "a.astro",
                "---\n// flex\n---\n<!-- flex --><p class=\"flex\">{'flex'}</p><style>.flex{}</style>",
                vec![("flex", vec![39, 47])],
            ),
        ] {
            let result = extract(source, content);
            for (candidate, starts) in expected {
                let found = result
                    .occurrences
                    .iter()
                    .filter(|entry| entry.candidate == candidate)
                    .map(|entry| (entry.range.start, entry.range_kind.as_str()))
                    .collect::<Vec<_>>();
                let starts = starts.into_iter().map(|start| (start, "token"));
                assert_eq!(found, starts.collect::<Vec<_>>(), "{source}: {candidate}");
            }
        }
    }

    fn extract(source: &str, content: &str) -> SourceExtractionIr {
        extract_source_result(&SourceExtractionInputIr {
            source: source.into(),
            content: content.into(),
            kind: SourceExtractorKind::Auto,
            owner: Some("docs".into()),
        })
    }

    #[test]
    fn valueless_class_attributes_preserve_source_offsets() {
        for content in [
            "<div class></div><p class=\"block\">中文</p>",
            "中文<div class hidden></div><p class='block'></p>",
            "<div class=\"\"></div><p class='block'></p>",
            "<div class=></div><p class='block'></p>",
        ] {
            for source in ["a.html", "a.astro"] {
                let result = extract(source, content);
                assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
                assert!(
                    result
                        .candidates
                        .iter()
                        .any(|candidate| candidate == "block")
                );
                let occurrence = result
                    .occurrences
                    .iter()
                    .find(|entry| entry.candidate == "block" && entry.extractor == "html")
                    .unwrap();
                let start = content[..content.find("block").unwrap()]
                    .encode_utf16()
                    .count() as u32;
                assert_eq!(
                    occurrence.range,
                    SourceRange {
                        start,
                        end: start + 5
                    }
                );
            }
        }
    }

    #[test]
    fn empty_and_comment_only_mdx_expressions_are_valid() {
        let result = extract(
            "a.mdx",
            "{/* explanation */}\n\n{}\n\n<div className=\"p:2px\" />",
        );
        assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
        assert_eq!(result.candidates, ["p:2px"]);
    }

    #[test]
    fn markdown_display_is_not_a_class_source() {
        let result = extract(
            "a.mdx",
            "---\nlabel: p:1px\n---\n\nProse `p:2px`.\n\n```html\n<div class=\"p:3px\" />\n```\n\n<div className=\"p:4px\">p:5px</div>\n\nexport const variants = {small: 'p:6px'}\n\n{true ? 'p:7px' : 'p:8px'}\n",
        );
        assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
        assert_eq!(result.candidates, ["p:4px", "p:6px", "p:7px", "p:8px"]);
        assert!(
            result
                .occurrences
                .iter()
                .any(|o| !o.included && o.candidate == "p:2px")
        );
        assert!(result.occurrences.iter().all(|o| o.owner == "docs"));
        assert!(
            result
                .occurrences
                .iter()
                .any(|o| !o.included && o.candidate == "p:5px")
        );
    }

    #[test]
    fn complete_urls_are_not_native_declaration_candidates() {
        let result = extract(
            "page.tsx",
            "const page = <a href=\"https://css.master.co\" className=\"future-property:future(2qu)\">Link</a>",
        );
        assert_eq!(result.candidates, ["future-property:future(2qu)"]);
        assert!(
            result
                .occurrences
                .iter()
                .any(|item| !item.included && item.reason == "url-literal")
        );
    }

    #[test]
    fn dynamic_fragments_only_keep_independently_complete_classes() {
        let result = extract(
            "a.tsx",
            "const a = `block p:${size} ${active ? 'flex' : 'grid'} hidden`; const b = 'fg-' + color; const c = 'inline ' + rest + ' p:2px';",
        );
        assert!(result.diagnostics.is_empty());
        assert_eq!(
            result.candidates,
            ["block", "hidden", "flex", "grid", "inline", "p:2px"]
        );
        assert!(!result.candidates.contains(&"fg-".into()));
    }

    #[test]
    fn whitespace_and_quotes_complete_the_classes_of_dynamic_strings() {
        for (content, expected) in [
            ("a = 'flex' + ' ' + b", vec!["flex"]),
            ("a = 'flex' + ' ' + 'grid'", vec!["flex", "grid"]),
            ("a = 'flex' + ' block'", vec!["flex", "block"]),
            (
                "a = x + ' flex' + '' + ' grid' + ` block`",
                vec!["flex", "grid", "block"],
            ),
            ("a = x + 'flex ' + 'grid'", vec!["grid"]),
            ("a = 'fg-' + '' + b + '-60' + ' ' + b", vec![]),
            ("a = `fg-` + b", vec![]),
            ("html`<p class=\"flex\">${x}</p>`", vec!["flex"]),
            ("html`<p class=\"p-md flex\">${x}`", vec!["p-md", "flex"]),
            ("html`<p id=${x} class=\"flex\"${y}>`", vec!["flex"]),
            ("'<p class=\"flex\">' + name + '</p>'", vec!["flex"]),
            ("html`<p class=\"fg-${x}-60\">${y}`", vec![]),
        ] {
            let result = extract("a.js", content);
            assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
            assert_eq!(result.candidates, expected, "{content}");
        }
    }

    #[test]
    fn unfinished_markdown_that_the_parser_rejects_is_a_parse_error() {
        for (source, content) in [
            ("a.md", "---\n\n1. <p"),
            ("a.mdx", "1. ```\n*"),
            ("a.mdx", "a<>\n-\n"),
            ("a.mdx", "---\n\n>"),
        ] {
            let result = extract(source, content);
            assert!(result.candidates.is_empty());
            assert_eq!(
                result.diagnostics[0].code,
                ErrorCode::SourceParseError,
                "{content:?}"
            );
        }
    }

    #[test]
    fn deeply_nested_sources_do_not_overflow_the_caller_stack() {
        let depth = 20_000;
        let sources = [
            (
                "a.js",
                format!("x={}'block'{}", "[".repeat(depth), "]".repeat(depth)),
            ),
            ("a.js", format!("x={}'block'", "a=>".repeat(depth))),
            ("a.js", format!("x={}'block'", "a?b:".repeat(depth))),
            (
                "a.tsx",
                format!("x={}{}", "<a>".repeat(depth), "</a>".repeat(depth)),
            ),
            (
                "a.ts",
                format!("let x:{}B{}='block'", "A<".repeat(depth), ">".repeat(depth)),
            ),
            ("a.md", ">".repeat(depth)),
        ];
        // An ordinary caller stack, far smaller than these sources would need.
        std::thread::Builder::new()
            .stack_size(1 << 20)
            .spawn(move || {
                for (source, content) in &sources {
                    extract(source, content);
                    crate::extract_oxc_classes(source, content);
                }
            })
            .unwrap()
            .join()
            .unwrap();
    }

    #[test]
    fn component_scripts_are_javascript_not_template_text() {
        let svelte = r#"<script lang="ts">
  const count = hidden.length, active = grid.current
  const tone: string = open ? 'block' : 'inline'
  const sum = a.block+b
</script>
<div class="hidden p-md">{count}</div>
<style>.card > .title { color: red }</style>
<script type="application/ld+json">{"@context": "https://schema.org"}</script>
"#;
        let result = extract("Card.svelte", svelte);
        assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
        for candidate in ["block", "inline", "hidden", "p-md"] {
            assert!(
                result.candidates.iter().any(|c| c == candidate),
                "{candidate}: {:?}",
                result.candidates
            );
        }
        for candidate in [
            "hidden.length,",
            "grid.current",
            "a.block+b",
            ".card",
            "color:",
        ] {
            assert!(
                !result.candidates.iter().any(|c| c == candidate),
                "{candidate}: {:?}",
                result.candidates
            );
        }
        let block = result
            .occurrences
            .iter()
            .find(|occurrence| occurrence.candidate == "block")
            .unwrap();
        assert_eq!(block.extractor, "oxc");
        assert_eq!(
            &svelte[block.range.start as usize..block.range.end as usize],
            "block"
        );

        let vue = r#"<template>
  <div class="flex" :class="{ active: isActive }"></div>
</template>
<script setup lang="ts">
const props = defineProps<{ size: string }>()
const width = grid.current + 'px'
const tone = 'fg-red'
</script>
"#;
        let result = extract("Card.vue", vue);
        assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
        assert!(result.candidates.iter().any(|c| c == "flex"));
        assert!(result.candidates.iter().any(|c| c == "fg-red"));
        assert!(!result.candidates.iter().any(|c| c == "grid.current"));
        assert!(!result.candidates.iter().any(|c| c == "defineProps<{"));

        // A script that does not parse is read as text; the framework reports the error.
        let result = extract("Broken.svelte", "<script>const x = 'p:1px' +</script>");
        assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
        assert!(result.candidates.iter().any(|c| c == "p:1px"));
    }

    #[test]
    fn component_script_tags_in_template_expressions_are_text() {
        let svelte = r#"<script lang="ts">
  const x = "a";
</script>
<div class="mb-lg">{@html '<script>' + x + '</scr' + 'ipt>'}</div>
<p title="<script>" class="mt-xl">{`<script>${x}`}</p>
<button onclick={() => count > 1 && go('<script>')} class="p-md">{x}</button>
<!-- <script> -->
<span class="hidden">好辦 { { a: '}', b: "中文" }.a } 中文</span>
<script context="module">export const tone = 'fg-red'</script>
"#;
        let result = extract("Page.svelte", svelte);
        assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
        for candidate in ["mb-lg", "mt-xl", "p-md", "hidden", "fg-red"] {
            assert!(
                result.candidates.iter().any(|c| c == candidate),
                "{candidate}: {:?}",
                result.candidates
            );
        }
        let tone = result
            .occurrences
            .iter()
            .find(|occurrence| occurrence.candidate == "fg-red")
            .unwrap();
        assert_eq!(tone.extractor, "oxc");

        let vue = r#"<template>
  <div class="mb-lg" :title="'<script>'">中文 {{ '<script>' + x }} 中文</div>
</template>
<script setup lang="ts">
const tone = 'fg-red'
</script>
"#;
        let result = extract("Card.vue", vue);
        assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
        assert!(result.candidates.iter().any(|c| c == "mb-lg"));
        let tone = result
            .occurrences
            .iter()
            .find(|occurrence| occurrence.candidate == "fg-red")
            .unwrap();
        assert_eq!(tone.extractor, "oxc");
    }

    #[test]
    fn braces_in_mdx_strings_and_comments_do_not_end_expressions() {
        for (content, expected) in [
            ("<A b={['/a{b']} className=\"p:1px\" />", "p:1px"),
            ("<A b={'}'} className=\"p:2px\" />\n\ntext", "p:2px"),
            ("{/* { */ 'p:3px'}", "p:3px"),
            ("{[ // }\n 'p:4px']}", "p:4px"),
            ("a {/[}]/.test(x) && 'p:5px'} b", "p:5px"),
            ("<A {...{ '{': 1, className: 'p:6px' }} />", "p:6px"),
        ] {
            let output = extract("a.mdx", content);
            assert!(
                output.diagnostics.is_empty(),
                "{content}: {:?}",
                output.diagnostics
            );
            assert!(
                output.candidates.iter().any(|class| class == expected),
                "{content}: {:?}",
                output.candidates
            );
        }
        // An expression that never ends is still an error, and found in bounded time.
        let unfinished = format!("{{'{{' + [{}", "{a:'b'},".repeat(20_000));
        assert_eq!(extract("a.mdx", &unfinished).diagnostics.len(), 1);
    }

    #[test]
    fn invalid_js_and_mdx_do_not_fall_back_to_raw_extraction() {
        for (source, content) in [
            ("a.tsx", "const x = 'p:1px' +"),
            ("a.mdx", "<Box className={oops />"),
        ] {
            let result = extract(source, content);
            assert!(result.candidates.is_empty());
            assert_eq!(result.diagnostics[0].code, ErrorCode::SourceParseError);
        }
    }

    #[test]
    fn html_entity_ranges_and_unicode_refer_to_authored_utf16() {
        let content = "😀 <div class=\"p&#58;2px\"></div>";
        let result = extract("a.html", content);
        assert_eq!(result.candidates, ["p:2px"]);
        let occurrence = &result.occurrences[0];
        assert_eq!(
            occurrence.range.start,
            content[..content.find("p&#").unwrap()]
                .encode_utf16()
                .count() as u32
        );
        assert_eq!(
            occurrence.range.end - occurrence.range.start,
            "p&#58;2px".len() as u32
        );
        let mdx = extract("a.mdx", "😀\n\n<div className=\"p:2px\" />");
        assert!(mdx.diagnostics.is_empty());
        assert_eq!(mdx.candidates, ["p:2px"]);
    }
}

#[test]
fn astro_script_failures_do_not_fall_back_to_raw_source() {
    for content in [
        "---\nconst invalid =\n---\n<div class=\"p:2px\" />",
        "<script>const invalid =</script><div class=\"p:2px\" />",
        "---\nconst invalid =",
    ] {
        let result = extract_source_result(&SourceExtractionInputIr {
            source: "page.astro".into(),
            content: content.into(),
            kind: SourceExtractorKind::Auto,
            owner: None,
        });
        assert!(result.candidates.is_empty());
        assert_eq!(result.diagnostics[0].code, ErrorCode::SourceParseError);
    }
}

#[test]
fn astro_frontmatter_may_return_early() {
    let result = extract_source_result(&SourceExtractionInputIr {
        source: "page.astro".into(),
        content: "---\nif (Astro.props.moved) return Astro.redirect('/next')\nconst size = 'p:1px'\n---\n<div class=\"p:2px\" />".into(),
        kind: SourceExtractorKind::Auto,
        owner: None,
    });
    assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
    assert_eq!(result.candidates, ["p:1px", "p:2px"]);
}
