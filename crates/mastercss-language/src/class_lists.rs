//! Finds the class lists a source document holds.
//!
//! One forward scan follows just enough of the host syntax — strings, comments,
//! templates, brackets, elements — to tell a class list from other text. It has
//! no parser to fall back on: editors send documents that are being typed.

use crate::LanguageDocumentSettingsIr;
use crate::matcher::Pattern;
use std::ops::Range;

/// A class list, as the bytes between its delimiters.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct ClassList {
    pub start: usize,
    pub end: usize,
    /// The quote a backslash escapes.
    pub quote: Option<char>,
    /// Whether the text holds HTML character references.
    pub references: bool,
}

#[derive(Debug, Default)]
pub(crate) struct ClassLists {
    pub lists: Vec<ClassList>,
    /// The content of each `<style>` element, and whether it has `//` comments.
    pub styles: Vec<(Range<usize>, bool)>,
}

/// How many unclosed templates, elements or braces one scan recovers from.
const MAX_RECOVERIES: usize = 16;

/// How many names at the end of a member chain can name a function.
const MAX_FUNCTION_NAMES: usize = 8;

/// How far a closing bracket looks for the one it closes past unclosed ones.
const MAX_UNCLOSED_BRACKETS: usize = 64;

/// What a document's settings add to the names that always hold class lists.
#[derive(Debug, Default)]
pub(crate) struct Names {
    attributes: Vec<Pattern>,
    functions: Vec<Pattern>,
    declarations: Vec<Pattern>,
    bindings: Vec<(String, Option<char>)>,
    known_calls_only: bool,
}

impl Names {
    pub(crate) fn new(settings: &LanguageDocumentSettingsIr) -> Self {
        let parse = |names: &[String]| {
            names
                .iter()
                .filter_map(|name| Pattern::parse(name))
                .collect()
        };
        Self {
            attributes: parse(&settings.class_attributes),
            functions: parse(&settings.class_functions),
            declarations: settings
                .class_declarations
                .iter()
                // `const styles` names the variable `styles`.
                .filter_map(|name| Pattern::parse(name.split_whitespace().next_back()?))
                .collect(),
            bindings: settings
                .class_attribute_bindings
                .iter()
                .map(|(name, delimiters)| {
                    let open = delimiters.open();
                    (name.to_ascii_lowercase(), open)
                })
                .collect(),
            known_calls_only: settings.known_calls_only,
        }
    }

    /// Whether an attribute's own value is a class list. A component names its
    /// class props `contentClass` or `wrapper-class-name`.
    fn static_attribute(&self, name: &str) -> bool {
        name.ends_with("class")
            || name.ends_with("classname")
            || name.ends_with("class:list")
            || self.attributes.iter().any(|pattern| pattern.matches(name))
    }

    /// The setting for a binding: its opening delimiter, or `None` when disabled.
    fn binding(&self, name: &str) -> Option<Option<char>> {
        self.bindings
            .iter()
            .find(|(binding, _)| binding == name)
            .map(|(_, open)| *open)
    }

    /// Whether the quoted value of an attribute is an expression of classes.
    fn bound_attribute(&self, name: &str) -> bool {
        if let Some(open) = self.binding(name)
            && (open.is_none() || !matches!(open, Some('{')))
        {
            return open.is_some();
        }
        if matches!(name, "[class]" | "[classname]" | "[ngclass]") {
            return true;
        }
        bound_attribute_name(name).is_some_and(|name| {
            name.ends_with("class") || self.attributes.iter().any(|pattern| pattern.matches(name))
        })
    }

    /// Whether the braced value of an attribute is an expression of classes.
    fn braced_attribute(&self, name: &str) -> bool {
        match self.binding(name) {
            Some(open) => open == Some('{'),
            None => self.static_attribute(name),
        }
    }

    /// Whether `callee`, a member chain such as `el.classList?.add`, takes classes.
    fn function(&self, callee: &str) -> bool {
        // What a call or an index returns starts a chain of its own.
        let chain = callee
            .rfind([')', ']'])
            .map_or(callee, |end| &callee[end + 1..]);
        let names = chain
            .split('.')
            .map(|part| {
                part.trim_matches(|character: char| {
                    character.is_whitespace() || matches!(character, '?' | '!' | '#')
                })
            })
            .filter(|part| !part.is_empty())
            .map(str::to_ascii_lowercase)
            .collect::<Vec<_>>();
        // A receiver such as `utils.` in `utils.cn(…)` does not matter.
        (names.len().saturating_sub(MAX_FUNCTION_NAMES)..names.len()).any(|start| {
            let name = names[start..].join(".");
            names[start] == "styled"
                || matches!(
                    name.as_str(),
                    "clsx"
                        | "classnames"
                        | "cva"
                        | "ctl"
                        | "classlist.add"
                        | "classlist.remove"
                        | "classlist.toggle"
                        | "classlist.replace"
                )
                || self.functions.iter().any(|pattern| pattern.matches(&name))
        })
    }

    fn declaration(&self, name: &str) -> bool {
        self.declarations
            .iter()
            .any(|pattern| pattern.matches(name))
    }
}

/// The attribute name of a Vue or Alpine binding (`:name`, `v-bind:name`, `x-bind:name`).
fn bound_attribute_name(name: &str) -> Option<&str> {
    let base = ["v-bind:", "x-bind:", ":"]
        .iter()
        .find_map(|prefix| name.strip_prefix(prefix))?;
    (!base.is_empty() && !base.contains(':')).then_some(base)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
enum Base {
    #[default]
    Script,
    Markup,
}

/// The host syntax of one region.
#[derive(Debug, Clone, Copy, Default)]
struct Syntax {
    base: Base,
    /// `<a>` in an expression is an element.
    elements: bool,
    /// `{…}` in markup is an expression.
    braces: bool,
    /// `{…}` in a quoted attribute is an expression too.
    quoted_braces: bool,
    /// `:name="…"` and `{{ … }}` are expressions.
    bindings: bool,
    /// A void element such as `<br>` has no closing tag.
    void_elements: bool,
    /// The region is server code between `<?` and `?>`, which cannot nest.
    server: bool,
    /// The region is the text of a template literal, with `${…}` in it.
    interpolated: bool,
    markdown: bool,
    rust: bool,
    /// `name="…"` pairs belong to elements, as in Pug.
    pug: bool,
    /// A string may continue on the next line.
    multiline: bool,
    /// Not JavaScript: `.` and `~` may join strings.
    foreign: bool,
    /// Every string of the region is a class list.
    holds: bool,
    /// Return at the first `}` the region did not open.
    stops: bool,
    /// Return at the first blank line outside brackets.
    paragraph: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Parenthesis,
    Square,
    Brace,
    /// `${…}` of a template literal.
    Interpolation,
    /// `{…}` of markup.
    Container,
    Template,
    Tag,
    /// The content of an element inside an expression.
    Children,
}

#[derive(Debug, Clone)]
struct Frame {
    kind: Kind,
    /// Where the content starts.
    start: usize,
    /// Whether strings directly inside are class lists.
    holds: bool,
    /// How many object literals enclose the content within its class expression.
    objects: u8,
    /// The member chain the brackets belong to.
    chain: Option<usize>,
    /// A template literal's current static text, and whether it continues a value.
    segment: usize,
    joined: bool,
    /// A template literal whose tag takes classes: with `${…}` it may be a style sheet.
    tagged: bool,
    /// The variants cva's `compoundVariants` selects: only their `class` is a class list.
    selects: bool,
    /// Whether a template literal encloses the frame.
    templated: bool,
    name: Range<usize>,
}

impl Frame {
    fn new(kind: Kind, start: usize) -> Self {
        Self {
            kind,
            start,
            holds: false,
            objects: 0,
            chain: None,
            segment: start,
            joined: false,
            tagged: false,
            selects: false,
            templated: false,
            name: start..start,
        }
    }
}

/// The options of `cva` whose strings are the names of variants.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Variants {
    Default,
    Compound,
}

/// The parts of the previous token that decide how the next one reads.
#[derive(Debug, Clone, Default)]
struct Previous {
    /// A value ended, so `/` divides, `<` compares and `[` indexes.
    operand: bool,
    /// The start of the current member chain.
    chain: Option<usize>,
    dot: bool,
    identifier: Option<Range<usize>>,
    /// The next value holds classes, below this many object literals.
    expects: Option<u8>,
    variants: Option<Variants>,
}

pub(crate) fn document_class_lists(source: &str, language_id: &str, names: &Names) -> ClassLists {
    let markup = Syntax {
        base: Base::Markup,
        bindings: true,
        ..Syntax::default()
    };
    let syntax = match language_id {
        "javascript" | "javascriptreact" | "typescriptreact" => Syntax {
            elements: true,
            ..Syntax::default()
        },
        "typescript" => Syntax::default(),
        "rust" => Syntax {
            rust: true,
            multiline: true,
            ..Syntax::default()
        },
        "pug" | "jade" => Syntax {
            pug: true,
            ..Syntax::default()
        },
        "svelte" => Syntax {
            braces: true,
            quoted_braces: true,
            ..markup
        },
        "astro" => Syntax {
            braces: true,
            elements: true,
            void_elements: true,
            ..markup
        },
        "mdx" => Syntax {
            braces: true,
            elements: true,
            markdown: true,
            ..markup
        },
        "markdown" => Syntax {
            markdown: true,
            ..markup
        },
        _ => markup,
    };
    let mut scan = Scan::new(source, names);
    scan.examples = syntax.markdown;
    let mut start = 0;
    if matches!(language_id, "astro" | "markdown" | "mdx")
        && let Some(body) = source.strip_prefix("---")
        && let Some(end) = body.find("\n---")
    {
        let end = "---".len() + end;
        if language_id == "astro" {
            scan.region("---".len()..end, Syntax::default());
        }
        start = end + "\n---".len();
    }
    scan.region(start..source.len(), syntax);
    scan.finish()
}

/// The class lists of an expression such as the value of a `:class` attribute.
pub(crate) fn expression_class_lists(
    source: &str,
    range: Range<usize>,
    names: &Names,
) -> Vec<ClassList> {
    let mut scan = Scan::new(source, names);
    scan.region(
        range,
        Syntax {
            multiline: true,
            holds: true,
            ..Syntax::default()
        },
    );
    scan.finish().lists
}

struct Scan<'a> {
    source: &'a str,
    names: &'a Names,
    /// Markup in a string is an example with styles of its own, not markup of the document.
    examples: bool,
    result: ClassLists,
}

impl<'a> Scan<'a> {
    fn new(source: &'a str, names: &'a Names) -> Self {
        Self {
            source,
            names,
            examples: false,
            result: ClassLists::default(),
        }
    }

    fn finish(mut self) -> ClassLists {
        self.result.lists.sort();
        self.result
            .lists
            .dedup_by(|left, right| left.start == right.start && left.end == right.end);
        self.result
    }

    /// Scan a region and return where it ended.
    fn region(&mut self, range: Range<usize>, syntax: Syntax) -> usize {
        Region {
            start: range.start,
            end: range.end,
            index: range.start,
            syntax,
            stack: Vec::new(),
            previous: Previous::default(),
            recoveries: 0,
            missing: Vec::new(),
            scan: self,
        }
        .run()
    }
}

struct Region<'scan, 'a> {
    start: usize,
    end: usize,
    index: usize,
    syntax: Syntax,
    stack: Vec<Frame>,
    previous: Previous,
    recoveries: usize,
    /// Closing delimiters that do not occur in the rest of the region.
    missing: Vec<&'static str>,
    scan: &'scan mut Scan<'a>,
}

impl<'a> Region<'_, 'a> {
    fn source(&self) -> &'a str {
        self.scan.source
    }

    fn byte(&self, index: usize) -> Option<u8> {
        (index < self.end).then(|| self.source().as_bytes()[index])
    }

    fn rest(&self, index: usize) -> &'a str {
        self.source().get(index..self.end).unwrap_or_default()
    }

    /// The position after `text` at or after `index`, or the end of the region.
    fn after(&self, index: usize, text: &str) -> usize {
        self.rest(index)
            .find(text)
            .map_or(self.end, |offset| index + offset + text.len())
    }

    /// The position of a closing delimiter. A failed search is not repeated, so
    /// that unclosed delimiters cannot make the scan quadratic.
    fn find(&mut self, index: usize, close: &'static str) -> Option<usize> {
        if self.missing.contains(&close) {
            return None;
        }
        let found = self.rest(index).find(close).map(|offset| index + offset);
        if found.is_none() {
            self.missing.push(close);
        }
        found
    }

    fn enter(&mut self, mut frame: Frame) {
        frame.templated = self
            .stack
            .last()
            .is_some_and(|parent| parent.templated || parent.kind == Kind::Template);
        self.stack.push(frame);
    }

    fn skip_whitespace(&self, mut index: usize) -> usize {
        while self
            .byte(index)
            .is_some_and(|byte| byte.is_ascii_whitespace())
        {
            index += 1;
        }
        index
    }

    /// The length of the character at `index`, so that no step ends inside one.
    fn character(&self, index: usize) -> usize {
        self.rest(index).chars().next().map_or(1, char::len_utf8)
    }

    fn run(mut self) -> usize {
        loop {
            while self.index < self.end {
                let kind = self.stack.last().map(|frame| frame.kind);
                match kind {
                    Some(Kind::Template) => self.template(),
                    Some(Kind::Tag) => self.tag(),
                    Some(Kind::Children) => self.text(),
                    None if self.syntax.base == Base::Markup => self.text(),
                    _ => {
                        if let Some(end) = self.script() {
                            return end;
                        }
                    }
                }
            }
            if !self.recover() {
                return self.end;
            }
        }
    }

    /// Continue after the opening delimiter of the first construct that the region
    /// left unclosed. It may be unfinished, or it was never one.
    fn recover(&mut self) -> bool {
        let base = self.syntax.base;
        let Some(depth) =
            self.stack
                .iter()
                .enumerate()
                .position(|(depth, frame)| match frame.kind {
                    Kind::Template | Kind::Children | Kind::Container => true,
                    Kind::Tag => depth > 0 || base == Base::Script,
                    _ => false,
                })
        else {
            return false;
        };
        if self.recoveries == MAX_RECOVERIES {
            return false;
        }
        self.recoveries += 1;
        self.index = self.stack[depth].start;
        self.stack.truncate(depth);
        self.previous = Previous {
            operand: true,
            ..Previous::default()
        };
        true
    }

    fn holds(&self) -> bool {
        self.stack
            .last()
            .map_or(self.syntax.holds, |frame| frame.holds)
    }

    fn objects(&self) -> u8 {
        self.stack.last().map_or(0, |frame| frame.objects)
    }

    /// Whether the current position is inside an expression.
    fn in_expression(&self) -> bool {
        self.syntax.base == Base::Script || !self.stack.is_empty()
    }

    // Class lists

    fn push(&mut self, start: usize, end: usize, quote: Option<char>, references: bool) {
        self.scan.result.lists.push(ClassList {
            start,
            end,
            quote,
            references,
        });
    }

    /// Static text next to a dynamic part: the class it touches is not complete.
    fn push_segment(
        &mut self,
        range: Range<usize>,
        joined: (bool, bool),
        quote: Option<char>,
        references: bool,
    ) {
        let text = &self.source()[range.clone()];
        let (mut start, mut end) = (range.start, range.end);
        if joined.0 {
            start = text
                .find(|character: char| character.is_ascii_whitespace())
                .map_or(end, |offset| range.start + offset);
        }
        if joined.1 {
            end = self.source()[start..end]
                .rfind(|character: char| character.is_ascii_whitespace())
                .map_or(start, |offset| start + offset + 1);
        }
        if start < end || range.is_empty() && joined == (false, false) {
            let references = references && self.source()[start..end].contains('&');
            self.push(start, end, quote, references);
        }
    }

    /// Whether the literal between `open` and `close` is joined to its neighbors
    /// without a space, or `None` when it is no class list.
    fn literal_context(&self, open: usize, close: usize) -> Option<(bool, bool)> {
        let before = self.source()[self.start..open].trim_end();
        let after = self.rest(close).trim_start();
        // A comparison controls its branch; its operands must never receive fixes.
        if ["==", "!="]
            .iter()
            .any(|operator| before.ends_with(operator) || after.starts_with(operator))
        {
            return None;
        }
        if let Some(rest) = before.strip_suffix("case")
            && !rest
                .ends_with(|character: char| identifier_character(character) || character == '.')
        {
            return None;
        }
        // The keys of an object in an object, as cva's `variants: { size: { '2xl': … } }`,
        // are names.
        if self
            .stack
            .last()
            .is_some_and(|frame| frame.kind == Kind::Brace && frame.objects > 1)
            && before.ends_with(['{', ','])
            && after.starts_with(':')
        {
            return None;
        }
        let joins =
            |character: char| character == '+' || self.syntax.foreign && ".~".contains(character);
        let joined_before = before.strip_suffix(joins).is_some_and(|rest| {
            let mut left = rest.trim_end().chars().rev();
            !(left.next().is_some_and(|quote| "'\"`".contains(quote))
                && left
                    .next()
                    .is_some_and(|character| character.is_ascii_whitespace()))
        });
        let joined_after = after.strip_prefix(joins).is_some_and(|rest| {
            let mut right = rest.trim_start().chars();
            !(right.next().is_some_and(|quote| "'\"`".contains(quote))
                && right
                    .next()
                    .is_some_and(|character| character.is_ascii_whitespace()))
        });
        Some((joined_before, joined_after))
    }

    fn embedded_markup(&mut self, start: usize, end: usize, interpolated: bool) {
        // The outermost template covers the literals inside it.
        let templated = self
            .stack
            .last()
            .is_some_and(|frame| frame.templated || frame.kind == Kind::Template);
        if !self.scan.examples && !templated && self.source()[start..end].contains('<') {
            self.scan.region(
                start..end,
                Syntax {
                    base: Base::Markup,
                    bindings: true,
                    interpolated,
                    ..Syntax::default()
                },
            );
        }
    }

    // Expressions

    fn script(&mut self) -> Option<usize> {
        let index = self.index;
        let byte = self.source().as_bytes()[index];
        match byte {
            b'\n' if self.syntax.paragraph && self.stack.is_empty() => {
                let line = self.rest(index + 1);
                let line = &line[..line.find('\n').unwrap_or(line.len())];
                if line.trim().is_empty() {
                    return Some(index);
                }
                self.index += 1;
            }
            byte if byte.is_ascii_whitespace() => self.index += 1,
            b'/' => self.slash(),
            b'\'' if self.syntax.rust => self.rust_quote(),
            b'\'' | b'"' => self.string(byte),
            b'`' if !self.syntax.rust => self.open_template(),
            b'(' | b'[' | b'{' => self.open(byte),
            b')' | b']' | b'}' => {
                if !self.close(byte) {
                    if byte == b'}' && self.syntax.stops {
                        return Some(index);
                    }
                    self.index += 1;
                }
            }
            b'<' => self.less_than(),
            b'.' => {
                if self.rest(index).starts_with("...") {
                    self.index += 3;
                    self.operator();
                } else {
                    self.index += 1;
                    self.previous.dot = true;
                    self.previous.identifier = None;
                }
            }
            b'?' if self.byte(index + 1) == Some(b'.')
                && !self
                    .byte(index + 2)
                    .is_some_and(|byte| byte.is_ascii_digit()) =>
            {
                self.index += 2;
                self.previous.dot = true;
                self.previous.identifier = None;
            }
            // `el!.classList`, or a Rust macro.
            b'!' if self.previous.operand && self.byte(index + 1) != Some(b'=') => self.index += 1,
            b'#' if !self.syntax.rust => self.index += 1,
            b'+' | b'-' if self.byte(index + 1) == Some(byte) => self.index += 2,
            b'=' => {
                if matches!(self.byte(index + 1), Some(b'=' | b'>')) {
                    self.index += 2;
                    self.operator();
                } else {
                    self.assignment();
                }
            }
            b':' => {
                let name = self
                    .previous
                    .identifier
                    .take()
                    .map(|range| self.lowercase(range));
                self.index += 1;
                self.operator();
                let name = name?;
                let selects = self.stack.last().is_some_and(|frame| frame.selects);
                if self.scan.names.declaration(&name)
                    || self.syntax.rust && name.ends_with("class")
                    || selects && matches!(name.as_str(), "class" | "classname")
                {
                    self.previous.expects = Some(1);
                } else if self.holds() {
                    self.previous.variants = match name.as_str() {
                        "defaultvariants" => Some(Variants::Default),
                        "compoundvariants" => Some(Variants::Compound),
                        _ => None,
                    };
                }
            }
            b'\\' => self.index += 1 + self.character(index + 1),
            byte if byte.is_ascii_digit() => {
                while self
                    .byte(self.index)
                    .is_some_and(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_'))
                {
                    self.index += 1;
                }
                self.previous = Previous {
                    operand: true,
                    ..Previous::default()
                };
            }
            byte if byte.is_ascii_alphabetic()
                || matches!(byte, b'_' | b'$')
                || !byte.is_ascii() =>
            {
                self.identifier();
            }
            _ => {
                self.index += 1;
                self.operator();
            }
        }
        self.index = self.index.min(self.end);
        None
    }

    fn operator(&mut self) {
        self.previous = Previous::default();
    }

    fn lowercase(&self, range: Range<usize>) -> String {
        self.source()[range].to_ascii_lowercase()
    }

    fn identifier(&mut self) {
        let start = self.index;
        let length = self
            .rest(start)
            .find(|character: char| {
                !identifier_character(character) && !(self.syntax.pug && character == '-')
            })
            .unwrap_or(self.end - start);
        // Punctuation outside ASCII is no identifier, but it is one character.
        self.index = start
            + if length == 0 {
                self.character(start)
            } else {
                length
            };
        let word = &self.source()[start..self.index];
        if self.syntax.rust && matches!(word, "r" | "br") && self.raw_string() {
            return;
        }
        let member = self.previous.dot && self.previous.chain.is_some();
        if !member
            && matches!(
                word,
                "return"
                    | "typeof"
                    | "instanceof"
                    | "in"
                    | "of"
                    | "new"
                    | "delete"
                    | "void"
                    | "throw"
                    | "case"
                    | "do"
                    | "else"
                    | "yield"
                    | "await"
                    | "default"
                    | "extends"
                    | "if"
                    | "while"
                    | "for"
                    | "switch"
            )
        {
            self.operator();
            return;
        }
        self.previous = Previous {
            operand: true,
            chain: if member {
                self.previous.chain
            } else {
                Some(start)
            },
            dot: false,
            identifier: Some(start..self.index),
            ..Previous::default()
        };
    }

    /// `r"…"` and `r#"…"#`.
    fn raw_string(&mut self) -> bool {
        let hashes = self
            .rest(self.index)
            .bytes()
            .take_while(|byte| *byte == b'#')
            .count();
        let open = self.index + hashes;
        if self.byte(open) != Some(b'"') {
            return false;
        }
        let end = self.after(open + 1, &format!("\"{}", "#".repeat(hashes)));
        self.index = end;
        self.previous = Previous {
            operand: true,
            ..Previous::default()
        };
        true
    }

    /// A Rust character, or the start of a lifetime.
    fn rust_quote(&mut self) {
        let next = self.index + 1;
        self.index = if self.byte(next) == Some(b'\\') {
            self.after(next + 2, "'")
        } else {
            let end = next + self.character(next);
            if self.byte(end) == Some(b'\'') {
                end + 1
            } else {
                next
            }
        };
    }

    fn assignment(&mut self) {
        let name = self.previous.identifier.take();
        self.index += 1;
        self.operator();
        let Some(name) = name else {
            return;
        };
        let lowercase = self.lowercase(name.clone());
        if self.syntax.pug
            && self.source()[..name.start].ends_with(':')
            && self.scan.names.bound_attribute(&format!(":{lowercase}"))
        {
            let open = self.skip_whitespace(self.index);
            let quote = match self.byte(open) {
                Some(b'"') => "\"",
                Some(b'\'') => "'",
                _ => return,
            };
            if let Some(end) = self.find(open + 1, quote) {
                self.expression(open + 1..end, true);
                self.index = end + 1;
            }
            return;
        }
        // `el.className = '…'` and `const buttonClass = { sm: '…' }`.
        self.previous.expects = if self.scan.names.declaration(&lowercase) {
            Some(1)
        } else {
            self.scan.names.static_attribute(&lowercase).then_some(0)
        };
    }

    fn string(&mut self, quote: u8) {
        let open = self.index;
        let mut end = open + 1;
        loop {
            match self.byte(end) {
                None => break,
                Some(b'\\') => end += 1 + self.character(end + 1),
                Some(b'\n' | b'\r') if !self.syntax.multiline => break,
                Some(byte) if byte == quote => break,
                Some(_) => end += 1,
            }
        }
        let holds = self.previous.expects.is_some() || self.holds();
        self.previous = Previous {
            operand: true,
            ..Previous::default()
        };
        self.index = (end + 1).min(self.end);
        if self.byte(end) != Some(quote) {
            // The line ends before the string does.
            self.index = end.min(self.end);
            return;
        }
        if holds {
            if let Some(joined) = self.literal_context(open, end + 1) {
                self.push_segment(open + 1..end, joined, Some(quote as char), false);
            }
        } else {
            self.embedded_markup(open + 1, end, false);
        }
    }

    fn slash(&mut self) {
        let index = self.index;
        match self.byte(index + 1) {
            Some(b'/') => {
                self.index = self
                    .rest(index)
                    .find(['\n', '\r', '\u{2028}', '\u{2029}'])
                    .map_or(self.end, |offset| index + offset);
            }
            Some(b'*') => self.index = self.after(index + 2, "*/"),
            _ => {
                if !self.previous.operand
                    && !self.syntax.rust
                    && let Some(end) = self.regular_expression_end()
                {
                    self.index = end;
                    self.previous = Previous {
                        operand: true,
                        ..Previous::default()
                    };
                } else {
                    self.index += 1;
                    self.operator();
                }
            }
        }
    }

    fn regular_expression_end(&self) -> Option<usize> {
        let mut index = self.index + 1;
        let mut set = false;
        loop {
            match self.byte(index)? {
                b'\n' | b'\r' => return None,
                b'\\' => index += 1 + self.character(index + 1),
                b'[' => {
                    set = true;
                    index += 1;
                }
                b']' => {
                    set = false;
                    index += 1;
                }
                b'/' if !set => return Some(index + 1),
                _ => index += 1,
            }
        }
    }

    fn open(&mut self, byte: u8) {
        self.index += 1;
        let previous = std::mem::take(&mut self.previous);
        let mut frame = Frame::new(
            match byte {
                b'(' => Kind::Parenthesis,
                b'[' => Kind::Square,
                _ => Kind::Brace,
            },
            self.index,
        );
        frame.holds = previous.expects.is_some() || self.holds();
        frame.objects = previous.expects.unwrap_or_else(|| self.objects());
        frame.selects =
            previous.expects.is_none() && self.stack.last().is_some_and(|parent| parent.selects);
        if let Some(variants) = previous.variants {
            frame.holds = false;
            frame.selects = variants == Variants::Compound;
        }
        match byte {
            b'{' => frame.objects = frame.objects.saturating_add(1),
            // A computed key names a member; it is no class list.
            b'[' if previous.operand => {
                frame.holds = false;
                frame.chain = previous.chain;
            }
            b'(' if previous.operand && previous.chain.is_some() => {
                frame.chain = previous.chain;
                if self.takes_classes(&previous) {
                    frame.holds = true;
                    frame.objects = 0;
                } else if self.scan.names.known_calls_only {
                    frame.holds = false;
                }
            }
            _ => {}
        }
        self.enter(frame);
    }

    fn takes_classes(&self, previous: &Previous) -> bool {
        previous.chain.is_some_and(|chain| {
            self.scan
                .names
                .function(&self.source()[chain..self.index - 1])
        })
    }

    /// Close the nearest bracket of this kind in the current expression.
    fn close(&mut self, byte: u8) -> bool {
        let closes = |kind| match kind {
            Kind::Parenthesis => byte == b')',
            Kind::Square => byte == b']',
            Kind::Brace | Kind::Interpolation | Kind::Container => byte == b'}',
            _ => false,
        };
        let Some(found) = self
            .stack
            .iter()
            .enumerate()
            .rev()
            .take(MAX_UNCLOSED_BRACKETS)
            .take_while(|(_, frame)| {
                closes(frame.kind)
                    || matches!(frame.kind, Kind::Parenthesis | Kind::Square | Kind::Brace)
            })
            .find(|(_, frame)| closes(frame.kind))
            .map(|(depth, _)| depth)
        else {
            return false;
        };
        let frame = self.stack[found].clone();
        self.stack.truncate(found);
        self.index += 1;
        self.previous = Previous {
            operand: true,
            chain: frame.chain,
            ..Previous::default()
        };
        if frame.kind == Kind::Interpolation
            && let Some(template) = self.stack.last_mut()
        {
            template.segment = self.index;
            template.joined = true;
        }
        true
    }

    fn open_template(&mut self) {
        let open = self.index;
        self.index += 1;
        let previous = std::mem::take(&mut self.previous);
        let mut frame = Frame::new(Kind::Template, self.index);
        frame.holds = previous.expects.is_some() || self.holds();
        frame.objects = previous.expects.unwrap_or_else(|| self.objects());
        if previous.operand
            && let Some(chain) = previous.chain
        {
            // `styled(Button)`…`` is tagged by the function it calls.
            let tag = &self.source()[chain..open];
            let tag = tag.find('(').map_or(tag, |end| &tag[..end]);
            frame.tagged = !frame.holds && self.scan.names.function(tag);
            frame.holds |= frame.tagged;
        }
        if frame.holds
            && let Some(joined) = self.literal_context(open, self.end)
        {
            frame.joined = joined.0;
        } else {
            frame.holds = false;
        }
        self.enter(frame);
    }

    fn template(&mut self) {
        let index = self.index;
        match self.source().as_bytes()[index] {
            b'\\' => self.index = (index + 1 + self.character(index + 1)).min(self.end),
            b'`' => {
                self.index += 1;
                let Some(frame) = self.stack.pop() else {
                    return;
                };
                self.previous = Previous {
                    operand: true,
                    ..Previous::default()
                };
                if !frame.holds {
                    self.embedded_markup(frame.start, index, true);
                } else if let Some(joined) = self.literal_context(frame.start - 1, index + 1) {
                    self.push_segment(
                        frame.segment..index,
                        (frame.joined, joined.1),
                        Some('`'),
                        false,
                    );
                }
            }
            b'$' if self.byte(index + 1) == Some(b'{') => {
                self.index += 2;
                let Some(frame) = self.stack.last_mut() else {
                    return;
                };
                if frame.tagged {
                    frame.holds = false;
                }
                let frame = frame.clone();
                if frame.holds {
                    self.push_segment(frame.segment..index, (frame.joined, true), Some('`'), false);
                }
                let mut interpolation = Frame::new(Kind::Interpolation, self.index);
                interpolation.holds = frame.holds;
                interpolation.objects = frame.objects;
                self.enter(interpolation);
                self.operator();
            }
            _ => self.index += 1,
        }
    }

    fn less_than(&mut self) {
        let next = self.index + 1;
        if self.syntax.elements {
            if self.byte(next) == Some(b'/')
                && self
                    .byte(next + 1)
                    .is_some_and(|byte| byte.is_ascii_alphabetic() || byte == b'>')
            {
                // A closing tag whose element was never recognized.
                self.index = self.after(next, ">");
                self.previous = Previous {
                    operand: true,
                    ..Previous::default()
                };
                return;
            }
            if self.rest(next).starts_with("!--") {
                self.index = self.after(next, "-->");
                return;
            }
            if !self.previous.operand && self.starts_element(next) {
                self.open_tag();
                return;
            }
        }
        self.index += 1;
        self.operator();
    }

    /// Whether `<` before `index` opens an element, not type parameters.
    fn starts_element(&self, index: usize) -> bool {
        let rest = self.rest(index);
        if rest.starts_with('>') {
            return true;
        }
        if !rest.starts_with(|character: char| {
            character.is_alphabetic() || matches!(character, '_' | '$')
        }) {
            return false;
        }
        let end = rest
            .find(|character| !identifier_character(character))
            .unwrap_or(rest.len());
        let (name, after) = rest.split_at(end);
        let after = after.trim_start();
        name != "const"
            && !after.starts_with(',')
            && !after.strip_prefix("extends").is_some_and(|rest| {
                rest.starts_with(|character: char| character.is_ascii_whitespace())
            })
    }

    // Markup

    fn text(&mut self) {
        let index = self.index;
        let rest = self.rest(index);
        match rest.as_bytes()[0] {
            b'<' => self.markup_tag(rest),
            b'{' if self.syntax.bindings && !self.syntax.braces => {
                self.index += 1;
                if rest.starts_with("{{") {
                    if let Some(end) = self.find(index + 2, "}}") {
                        self.expression(index + 2..end, false);
                        self.index = end + 2;
                    }
                } else if rest.starts_with("{%")
                    && let Some(end) = self.find(index, "%}")
                {
                    self.index = end + 2;
                }
            }
            b'{' if self.syntax.braces || !self.stack.is_empty() => {
                self.index += 1;
                // Svelte's `{#if …}`, `{:else}`, `{/if}` and `{@html …}`.
                if self.syntax.quoted_braces
                    && matches!(self.byte(index + 1), Some(b'#' | b':' | b'/' | b'@'))
                    && !matches!(self.byte(index + 2), Some(b'*' | b'/'))
                {
                    self.index += 1;
                }
                self.enter(Frame::new(Kind::Container, self.index));
                self.operator();
            }
            b'`' if self.syntax.markdown => {
                // Code spans and fences are literal.
                let length = rest.bytes().take_while(|byte| *byte == b'`').count();
                self.index += length;
                self.index = code_end(rest, length).map_or(self.index, |end| index + end);
            }
            b'\\' if self.syntax.markdown => self.index += 1 + self.character(index + 1),
            b'i' | b'e'
                if self.syntax.markdown
                    && self.syntax.elements
                    && self.stack.is_empty()
                    && (index == 0 || self.source().as_bytes()[index - 1] == b'\n')
                    && (rest.starts_with("import ") || rest.starts_with("export ")) =>
            {
                self.index = self.scan.region(
                    index..self.end,
                    Syntax {
                        elements: true,
                        paragraph: true,
                        ..Syntax::default()
                    },
                );
            }
            _ => self.index += self.character(index),
        }
        self.index = self.index.min(self.end);
    }

    fn markup_tag(&mut self, rest: &str) {
        let index = self.index;
        if rest.starts_with("<!--") {
            self.index = self.after(index + "<!--".len(), "-->");
        } else if rest.starts_with("</") {
            self.index = self.after(index, ">");
            if self
                .stack
                .last()
                .is_some_and(|frame| frame.kind == Kind::Children)
            {
                self.stack.pop();
                self.previous = Previous {
                    operand: true,
                    ..Previous::default()
                };
            }
        } else if !self.syntax.server && (rest.starts_with("<?") || rest.starts_with("<%")) {
            // A PHP file may leave its last block open.
            let end = if rest.starts_with("<?") {
                self.find(index, "?>").unwrap_or(self.end)
            } else {
                self.find(index, "%>").unwrap_or(index + 2)
            };
            self.index = (end + 2).min(self.end);
            // Server code prints markup from its strings.
            self.scan.region(
                index + 2..end,
                Syntax {
                    base: Base::Markup,
                    bindings: true,
                    server: true,
                    ..Syntax::default()
                },
            );
        } else if rest.starts_with("<!") {
            self.index = self.after(index, ">");
        } else if self.starts_element(index + 1) && !rest.starts_with("<>")
            || rest.starts_with("<>") && self.in_expression()
        {
            self.open_tag();
        } else {
            self.index += 1;
        }
    }

    fn open_tag(&mut self) {
        let start = self.index + 1;
        let length = self
            .rest(start)
            .find(|character: char| {
                !(identifier_character(character) || matches!(character, '-' | '.' | ':'))
            })
            .unwrap_or(self.end - start);
        self.index = start + length;
        let mut frame = Frame::new(Kind::Tag, self.index);
        frame.name = start..self.index;
        if self.byte(self.index) == Some(b'<') {
            // `<List<Item> className="…">`
            let mut depth = 0;
            for (offset, byte) in self.rest(self.index).bytes().enumerate() {
                match byte {
                    b'<' => depth += 1,
                    b'>' => depth -= 1,
                    b'"' | b'\'' | b'\n' => break,
                    _ => {}
                }
                if depth == 0 {
                    self.index += offset + 1;
                    break;
                }
            }
        }
        self.enter(frame);
    }

    fn tag(&mut self) {
        let index = self.index;
        let rest = self.rest(index);
        match rest.as_bytes()[0] {
            byte if byte.is_ascii_whitespace() => self.index += 1,
            b'>' => self.close_tag(false),
            b'/' if rest.starts_with("/>") => self.close_tag(true),
            b'/' if self.syntax.elements && rest.starts_with("/*") => {
                self.index = self.after(index + 2, "*/");
            }
            b'/' if self.syntax.elements && rest.starts_with("//") => {
                self.index = rest.find('\n').map_or(self.end, |offset| index + offset);
            }
            // The next element starts before this tag is finished.
            b'<' if self.starts_element(index + 1) => {
                self.stack.pop();
                self.operator();
            }
            b'<' if rest.starts_with("<?") => self.skip_past("?>"),
            b'<' if rest.starts_with("<%") => self.skip_past("%>"),
            b'{' if self.expression_braces() => {
                self.index += 1;
                self.enter(Frame::new(Kind::Container, self.index));
                self.operator();
            }
            b'{' if rest.starts_with("{{") => self.skip_past("}}"),
            b'{' if rest.starts_with("{%") => self.skip_past("%}"),
            b'"' | b'\'' | b'/' | b'=' | b'<' | b'{' | b'`' => self.index += 1,
            _ => self.attribute(rest),
        }
        self.index = self.index.min(self.end);
    }

    fn skip_past(&mut self, close: &'static str) {
        self.index = self
            .find(self.index, close)
            .map_or(self.index + 1, |end| end + close.len());
    }

    /// Whether `{…}` in a tag is an expression: always in JSX, whose elements are
    /// themselves part of one.
    fn expression_braces(&self) -> bool {
        self.syntax.braces || self.syntax.base == Base::Script || self.stack.len() > 1
    }

    fn close_tag(&mut self, empty: bool) {
        self.index += if empty { 2 } else { 1 };
        let Some(frame) = self.stack.pop() else {
            return;
        };
        self.previous = Previous {
            operand: true,
            ..Previous::default()
        };
        if empty {
            return;
        }
        let name = self.lowercase(frame.name.clone());
        if self.in_expression() {
            if !(self.syntax.void_elements && void_element(&name)) {
                self.enter(Frame::new(Kind::Children, self.index));
            }
        } else if matches!(name.as_str(), "script" | "style") {
            self.raw_text(&name, frame.name.end);
        } else if name == "template" && self.attributes(frame.name.end).contains("pug") {
            let end = self.raw_text_end(&name);
            self.scan.region(
                self.index..end,
                Syntax {
                    pug: true,
                    ..Syntax::default()
                },
            );
            self.index = end;
        }
    }

    fn attributes(&self, start: usize) -> String {
        self.lowercase(start..self.index)
    }

    fn raw_text_end(&self, name: &str) -> usize {
        let close = format!("</{name}");
        self.rest(self.index)
            .as_bytes()
            .windows(close.len())
            .position(|window| window.eq_ignore_ascii_case(close.as_bytes()))
            .map_or(self.end, |offset| self.index + offset)
    }

    fn raw_text(&mut self, name: &str, attributes: usize) {
        let start = self.index;
        let end = self.raw_text_end(name);
        let attributes = self.attributes(attributes);
        self.index = end;
        if name == "style" {
            let line_comments = ["scss", "less"]
                .iter()
                .any(|language| attributes.contains(language));
            self.scan.result.styles.push((start..end, line_comments));
        } else if !attributes.contains("json") {
            self.scan.region(
                start..end,
                Syntax {
                    elements: ["jsx", "tsx", "babel"]
                        .iter()
                        .any(|kind| attributes.contains(kind)),
                    ..Syntax::default()
                },
            );
        }
    }

    fn attribute(&mut self, rest: &str) {
        let start = self.index;
        let length = rest
            .find(|character: char| {
                character.is_ascii_whitespace() || "=></\"'`{".contains(character)
            })
            .unwrap_or(rest.len());
        if length == 0 {
            self.index += self.character(start);
            return;
        }
        let name = self.lowercase(start..start + length);
        self.index = start + length;
        let equals = self.skip_whitespace(self.index);
        if self.byte(equals) != Some(b'=') {
            return;
        }
        let value = self.skip_whitespace(equals + 1);
        self.index = value;
        // Hosts of an unknown language may still write JSX.
        let expression = self.expression_braces() || self.scan.names.braced_attribute(&name);
        match self.byte(value) {
            Some(quote @ (b'"' | b'\'')) => {
                let end = self
                    .rest(value + 1)
                    .find(quote as char)
                    .map(|offset| value + 1 + offset);
                self.index = end.map_or(self.end, |end| end + 1);
                if let Some(end) = end {
                    self.attribute_value(&name, value + 1..end, Some(quote as char));
                }
            }
            Some(b'{') if expression => {
                self.index += 1;
                let mut frame = Frame::new(Kind::Container, self.index);
                frame.holds = self.scan.names.braced_attribute(&name);
                self.enter(frame);
                self.operator();
            }
            Some(b'`') if expression => {
                self.index += 1;
                let mut frame = Frame::new(Kind::Template, self.index);
                frame.holds = self.scan.names.static_attribute(&name);
                self.enter(frame);
            }
            Some(b'>') | None => {}
            Some(_) => {
                let length = self
                    .rest(value)
                    .find(|character: char| character.is_ascii_whitespace() || character == '>')
                    .unwrap_or(self.end - value);
                self.index = value + length;
                self.attribute_value(&name, value..self.index, None);
            }
        }
    }

    /// A value between quotes, or without any.
    fn attribute_value(&mut self, name: &str, range: Range<usize>, quote: Option<char>) {
        if self.syntax.bindings && self.scan.names.bound_attribute(name) {
            self.expression(range, true);
        } else if !name.starts_with([':', '@', '[', '(', '*', '#', '.'])
            && self.scan.names.static_attribute(name)
        {
            self.static_class_list(range, quote);
        } else if self.syntax.bindings && self.source()[range.clone()].contains(['(', '`']) {
            self.expression(range, false);
        }
    }

    /// An expression with delimiters of its own.
    fn expression(&mut self, range: Range<usize>, holds: bool) {
        self.scan.region(
            range,
            Syntax {
                multiline: true,
                holds,
                ..Syntax::default()
            },
        );
    }

    /// A class list as markup writes it: template syntax may supply parts of it.
    fn static_class_list(&mut self, range: Range<usize>, quote: Option<char>) {
        let source = self.source();
        let mut start = range.start;
        let mut cursor = range.start;
        let mut joined = false;
        while let Some(open) = self.dynamic_part(cursor..range.end) {
            let foreign = Syntax {
                multiline: true,
                foreign: true,
                holds: true,
                ..Syntax::default()
            };
            let text = &source[open..range.end];
            let end = if text.starts_with("{{") || text.starts_with("<?") || text.starts_with("<%")
            {
                let close = match &text[..2] {
                    "{{" => "}}",
                    "<?" => "?>",
                    _ => "%>",
                };
                let body = text.find(close).unwrap_or(text.len());
                if body >= 2 {
                    self.scan.region(open + 2..open + body, foreign);
                }
                open + body + close.len()
            } else if text.starts_with("{%") {
                open + text.find("%}").map_or(text.len(), |offset| offset + 2)
            } else {
                let body = if text.starts_with("${") { 2 } else { 1 };
                self.scan.region(
                    open + body..range.end,
                    Syntax {
                        multiline: true,
                        holds: true,
                        stops: true,
                        ..Syntax::default()
                    },
                ) + 1
            };
            self.push_segment(start..open, (joined, true), quote, true);
            joined = true;
            start = end.min(range.end);
            cursor = start;
        }
        let empty = start == range.end && joined;
        if !empty {
            self.push_segment(start..range.end, (joined, false), quote, true);
        }
    }

    /// Where the next template expression of an attribute opens.
    fn dynamic_part(&self, range: Range<usize>) -> Option<usize> {
        let text = &self.source()[range.clone()];
        let offset = if self.syntax.quoted_braces {
            text.find('{')
        } else if self.syntax.interpolated {
            text.find("${")
        } else if self.syntax.bindings {
            ["{{", "{%", "<?", "<%"]
                .iter()
                .filter_map(|open| text.find(open))
                .min()
        } else {
            None
        }?;
        Some(range.start + offset)
    }
}

fn identifier_character(character: char) -> bool {
    character.is_alphanumeric() || matches!(character, '_' | '$')
}

/// The end of a Markdown code span or fence that a run of `length` backticks opens.
fn code_end(text: &str, length: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut index = length;
    while index < bytes.len() {
        if bytes[index] != b'`' {
            index += 1;
            continue;
        }
        let run = bytes[index..]
            .iter()
            .take_while(|byte| **byte == b'`')
            .count();
        index += run;
        if run == length {
            return Some(index);
        }
    }
    None
}

fn void_element(name: &str) -> bool {
    matches!(
        name,
        "area"
            | "base"
            | "br"
            | "col"
            | "embed"
            | "hr"
            | "img"
            | "input"
            | "link"
            | "meta"
            | "source"
            | "track"
            | "wbr"
    )
}
