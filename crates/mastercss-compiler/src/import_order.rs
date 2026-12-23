//! Cascade order of the external imports left in an inlined import graph.
//!
//! A browser ignores an `@import` after the first rule, so an import that follows
//! inlined rules has to move above them. That is only done where the cascade cannot
//! tell: where the import and those rules are in different cascade layers, whose
//! order one `@layer` statement before the imports keeps.
use std::ops::Range;

use lightningcss::{stylesheet::PrinterOptions, traits::ToCss};
use mastercss_lexer::{
    CssSyntaxKind, CssSyntaxStatement, CssSyntaxToken, collect_css_syntax_statements,
    tokenize_css_syntax,
};

use crate::{CompilerError, source_spans::MappedSource};

/// Where a rule takes part in the cascade. An anonymous layer is known by where it is.
#[derive(Clone, PartialEq)]
enum Layer {
    None,
    Anonymous(usize),
    Named(String),
}

impl Layer {
    /// Whether an import in this layer cannot move above a rule in `rule`.
    fn follows(&self, rule: &Self) -> bool {
        match (self, rule) {
            (Self::None, Self::None) => true,
            (Self::None, _) | (_, Self::None) => false,
            // No statement can name the layer of the rule to keep it first.
            (_, Self::Anonymous(_)) => true,
            (Self::Anonymous(_), Self::Named(_)) => false,
            (Self::Named(import), Self::Named(rule)) => {
                let within = |outer: &str, inner: &str| {
                    inner
                        .strip_prefix(outer)
                        .is_some_and(|rest| rest.is_empty() || rest.starts_with('.'))
                };
                within(import, rule) || within(rule, import)
            }
        }
    }
}

struct Stylesheet<'a> {
    source: &'a str,
    tokens: Vec<CssSyntaxToken<'a>>,
    statements: Vec<CssSyntaxStatement>,
}

impl Stylesheet<'_> {
    fn at_rule(&self, statement: &CssSyntaxStatement) -> Option<String> {
        match &self.tokens.get(statement.tokens.start)?.kind {
            CssSyntaxKind::AtKeyword(name) => Some(name.to_ascii_lowercase()),
            _ => None,
        }
    }

    fn bytes(&self, statement: &CssSyntaxStatement) -> Range<usize> {
        let start = self.tokens[statement.tokens.start].bytes.start;
        let last = match self.tokens.get(statement.tokens.end) {
            Some(open) if statement.has_block => open.close.map(|close| &self.tokens[close]),
            last => last,
        };
        start..last.map_or(self.source.len(), |token| token.bytes.end)
    }

    /// The comma-separated names of an `@layer` prelude.
    fn layer_names(&self, statement: &CssSyntaxStatement) -> Vec<Layer> {
        self.tokens[statement.tokens.start + 1..statement.tokens.end]
            .split(|token| token.kind == CssSyntaxKind::Delim(','))
            .map(|name| {
                name.iter()
                    .map(|token| &self.source[token.bytes.clone()])
                    .collect::<String>()
            })
            .filter(|name| !name.is_empty())
            .map(Layer::Named)
            .collect()
    }

    /// Records the layers the statement at `index` declares, in order of appearance,
    /// and those its rules are in.
    fn layers(&self, index: usize, declared: &mut Vec<Layer>, rules: &mut Vec<Layer>) {
        let statement = &self.statements[index];
        let Some(name) = self.at_rule(statement) else {
            rules.push(Layer::None);
            return;
        };
        let mut children = self
            .statements
            .iter()
            .enumerate()
            .filter(|(_, child)| child.parent == Some(index))
            .map(|(child, _)| child);
        match name.as_str() {
            "charset" | "import" | "namespace" => {}
            "layer" => {
                let mut layers = self.layer_names(statement);
                if statement.has_block {
                    if layers.is_empty() {
                        layers.push(Layer::Anonymous(index));
                    }
                    if children.next().is_some() {
                        rules.push(layers[0].clone());
                    }
                }
                declared.extend(layers);
            }
            "media" | "supports" | "container" | "scope" | "starting-style" | "-moz-document" => {
                for child in children {
                    self.layers(child, declared, rules);
                }
            }
            name if mastercss_lexer::MASTER_CSS_DIRECTIVE_NAMES.contains(&name) => {}
            _ => rules.push(Layer::None),
        }
    }
}

fn import_layer(statement: &str, index: usize, filename: &str) -> Result<Layer, CompilerError> {
    let import = crate::stylesheet_graph::parse_import(statement, filename)?;
    Ok(match import.layer {
        None => Layer::None,
        Some(None) => Layer::Anonymous(index),
        Some(Some(name)) => Layer::Named(name.to_css_string(PrinterOptions::default()).map_err(
            |error| CompilerError::Print {
                message: error.to_string(),
                filename: filename.into(),
            },
        )?),
    })
}

/// The order `layers` sets: that of their first appearances.
fn layer_order<'a>(layers: impl IntoIterator<Item = &'a Layer>) -> Vec<&'a Layer> {
    let mut order = Vec::new();
    for layer in layers {
        if !matches!(layer, Layer::None) && !order.contains(&layer) {
            order.push(layer);
        }
    }
    order
}

/// Moves the external imports of `inlined` above its rules, keeping the cascade.
pub(crate) fn lead_with_external_imports(
    inlined: MappedSource,
    filename: &str,
) -> Result<MappedSource, CompilerError> {
    let tokens = tokenize_css_syntax(&inlined.text);
    let sheet = Stylesheet {
        source: &inlined.text,
        statements: collect_css_syntax_statements(&tokens),
        tokens,
    };
    let error = |statement: &str| CompilerError::Import {
        filename: filename.into(),
        message: format!(
            "Cannot inline the CSS imports before {statement}: its rules have to follow theirs, and an import cannot follow rules. Import it first, give it a cascade layer of its own, or keep the stylesheets separate."
        ),
    };
    // `@charset` and `@layer` statements, imports, then the rest: an import may follow
    // neither rules nor an `@layer` statement that follows an import.
    let (mut statements_end, mut leading_end) = (0, 0);
    let mut leading = true;
    let mut moved = Vec::new();
    let mut authored = Vec::new();
    let (mut before, mut imported, mut after) = (Vec::new(), Vec::new(), Vec::new());
    let mut rules = Vec::new();
    for (index, statement) in sheet.statements.iter().enumerate() {
        if statement.parent.is_some() {
            continue;
        }
        let name = sheet.at_rule(statement);
        let bytes = sheet.bytes(statement);
        if name.as_deref() == Some("import") {
            let text = &sheet.source[bytes.clone()];
            let layer = import_layer(text, index, filename)?;
            if rules.iter().any(|rule| layer.follows(rule)) {
                return Err(error(text));
            }
            authored.push(layer.clone());
            imported.push(layer);
            if leading {
                leading_end = bytes.end;
            } else {
                moved.push(bytes);
            }
            continue;
        }
        let mut declared = Vec::new();
        sheet.layers(index, &mut declared, &mut rules);
        authored.extend(declared.iter().cloned());
        leading &= imported.is_empty()
            && !statement.has_block
            && matches!(name.as_deref(), Some("charset" | "layer"));
        if leading {
            (statements_end, leading_end) = (bytes.end, bytes.end);
            before.extend(declared);
        } else {
            after.extend(declared);
        }
    }
    let Some(last) = moved.last() else {
        return Ok(inlined);
    };
    let authored = layer_order(&authored);
    let mut stated = Vec::new();
    if layer_order(before.iter().chain(&imported).chain(&after)) != authored {
        // The layers up to the last one an import names, as they first appear.
        let end = authored.iter().rposition(|layer| imported.contains(layer));
        stated.extend(
            authored[..end.map_or(0, |end| end + 1)]
                .iter()
                .filter(|layer| matches!(layer, Layer::Named(_)) && !before.contains(layer))
                .map(|&layer| layer.clone()),
        );
        if layer_order(before.iter().chain(&stated).chain(&imported).chain(&after)) != authored {
            return Err(error(&sheet.source[last.clone()]));
        }
    }
    let mut output = inlined.slice(0, statements_end);
    if statements_end > 0 {
        output.push_unmapped("\n");
    }
    if !stated.is_empty() {
        let names = stated
            .iter()
            .filter_map(|layer| match layer {
                Layer::Named(name) => Some(name.as_str()),
                _ => None,
            })
            .collect::<Vec<_>>();
        output.push_unmapped(&format!("@layer {};\n", names.join(", ")));
    }
    if leading_end > statements_end {
        output.push(inlined.slice(statements_end, leading_end));
        output.push_unmapped("\n");
    }
    let mut rest = MappedSource::default();
    let mut cursor = leading_end;
    for bytes in &moved {
        rest.push(inlined.slice(cursor, bytes.start));
        cursor = bytes.end;
        output.push(inlined.slice(bytes.start, bytes.end));
        let closed = inlined.text[bytes.clone()].ends_with(';');
        output.push_unmapped(if closed { "\n" } else { ";\n" });
    }
    rest.push(inlined.slice(cursor, inlined.text.len()));
    output.push(rest);
    Ok(output)
}
