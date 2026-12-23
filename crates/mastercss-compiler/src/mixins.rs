//! CSS mixin authoring to dependency-light, ordered execution IR.
use mastercss_lexer::{CssSyntaxKind as Kind, collect_css_syntax_statements, tokenize_css_syntax};
use mastercss_schema::{
    MixinDefinition, MixinNode, MixinParameter, MixinParameterSyntax, MixinValue, MixinValuePart,
};

pub(crate) fn value(source: &str) -> Result<MixinValue, String> {
    let tokens = tokenize_css_syntax(source);
    let mut output = Vec::new();
    let mut index = 0;
    let mut end = 0;
    while index < tokens.len() {
        let token = &tokens[index];
        if let Kind::Function(name) = &token.kind {
            let close = token.close.ok_or("Unclosed function in mixin value")?;
            // URL contents are not an interpolation surface.
            if name.eq_ignore_ascii_case("url") {
                index = close + 1;
                continue;
            }
            if token.bytes.start > end {
                output.push(MixinValuePart::Text {
                    value: source[end..token.bytes.start].into(),
                });
            }
            output.push(MixinValuePart::Function {
                name: name.to_string(),
                value: value(&source[token.bytes.end..tokens[close].bytes.start])?,
            });
            end = tokens[close].bytes.end;
            index = close + 1;
        } else {
            index += 1;
        }
    }
    if end < source.len() {
        output.push(MixinValuePart::Text {
            value: source[end..].into(),
        });
    }
    Ok(output)
}

fn arguments(source: &str) -> Result<Vec<&str>, String> {
    if source.trim().is_empty() {
        return Ok(Vec::new());
    }
    let tokens = tokenize_css_syntax(source);
    let mut result = Vec::new();
    let mut start = 0;
    let mut index = 0;
    while index < tokens.len() {
        let token = &tokens[index];
        match token.kind {
            Kind::Function(_) | Kind::Delim('(' | '[' | '{') => {
                index = token.close.ok_or("Unclosed argument")?
            }
            Kind::Delim(',') => {
                result.push(source[start..token.bytes.start].trim());
                start = token.bytes.end;
            }
            _ => {}
        }
        index += 1;
    }
    result.push(source[start..].trim());
    if result.iter().any(|value| value.is_empty()) {
        return Err("Empty mixin argument".into());
    }
    Ok(result)
}

fn header(source: &str) -> Result<(String, Option<&str>), String> {
    let tokens = tokenize_css_syntax(source);
    match tokens.first() {
        Some(token) => match &token.kind {
            Kind::Ident(name) if tokens.len() == 1 && name.starts_with("--") => {
                Ok((name.to_string(), None))
            }
            Kind::Function(name) if name.starts_with("--") => {
                let close = token.close.ok_or("Unclosed mixin parameter list")?;
                if close + 1 != tokens.len() {
                    return Err("Unexpected content after mixin argument list".into());
                }
                Ok((
                    name.to_string(),
                    Some(&source[token.bytes.end..tokens[close].bytes.start]),
                ))
            }
            _ => Err("Mixins require a dashed name, for example --grid-cols(3)".into()),
        },
        None => Err("Missing mixin name".into()),
    }
}

pub(crate) fn application(source: &str) -> Result<(String, Vec<MixinValue>), String> {
    let (name, arguments) = mastercss_lexer::parse_mixin_call(source)?;
    let args = arguments
        .iter()
        .map(|argument| value(argument))
        .collect::<Result<_, _>>()?;
    Ok((name, args))
}

/// Whether a prelude would need a parameter substituted: `ident()`, or `var()`
/// of a parameter. A native `var()`, such as `@supports (color: var(--x))`,
/// stays as authored.
fn substitutes_parameter(prelude: &str, parameters: &[MixinParameter]) -> bool {
    let tokens = tokenize_css_syntax(prelude);
    tokens
        .iter()
        .enumerate()
        .any(|(index, token)| match &token.kind {
            Kind::Function(name) if name.eq_ignore_ascii_case("ident") => true,
            Kind::Function(name) if name.eq_ignore_ascii_case("var") => {
                tokens.get(index + 1).is_some_and(|next| {
                    matches!(&next.kind, Kind::Ident(argument)
                    if parameters.iter().any(|parameter| parameter.name == argument.as_ref()))
                })
            }
            _ => false,
        })
}

/// Why a definition does not compile, with where in its body when that is known.
pub(crate) struct DefinitionError {
    pub message: String,
    pub body_range: Option<std::ops::Range<usize>>,
}

impl<T: Into<String>> From<T> for DefinitionError {
    fn from(message: T) -> Self {
        Self {
            message: message.into(),
            body_range: None,
        }
    }
}

impl DefinitionError {
    /// The diagnostic of a directive that starts at `start`, whose body starts at `body_start`.
    pub fn into_diagnostic(
        self,
        source: &str,
        filename: &str,
        start: usize,
        body_start: Option<usize>,
    ) -> crate::CompilerError {
        match body_start.zip(self.body_range) {
            Some((body, range)) => crate::ranged_directive_diagnostic(
                source,
                filename,
                body + range.start,
                body + range.end,
                mastercss_schema::ErrorCode::CssDirectiveError,
                self.message,
            ),
            None => crate::directive_error(source, filename, start, self.message),
        }
    }
}

/// Whether a string token ends without its closing quote, at a line break or the end of
/// the source. Written out, it would take in the CSS after it.
fn is_unclosed_string(token: &mastercss_lexer::CssSyntaxToken<'_>, source: &str) -> bool {
    let text = &source[token.bytes.clone()];
    text.starts_with(['"', '\''])
        && (token.kind == Kind::Other || text.len() == 1 || !text.ends_with(&text[..1]))
}

pub(crate) fn definition(prelude: &str, source: &str) -> Result<MixinDefinition, DefinitionError> {
    let (name, params) = header(prelude)?;
    if !mastercss_lexer::valid_utility_name(name.trim_start_matches("--")) {
        return Err("Mixin names cannot contain Master class delimiters".into());
    }
    let mut parameters = Vec::new();
    for param in arguments(params.unwrap_or_default())? {
        let tokens = tokenize_css_syntax(param);
        let first = tokens.first().ok_or("Missing parameter name")?;
        let Kind::Ident(parameter_name) = &first.kind else {
            return Err("Mixin parameters require custom property names".into());
        };
        if !parameter_name.starts_with("--") {
            return Err("Mixin parameter names must begin with --".into());
        }
        let rest = param[first.bytes.end..].trim();
        let (syntax, rest) = if let Some(rest) = rest.strip_prefix('<') {
            let (syntax, rest) = rest.split_once('>').ok_or("Unclosed parameter type")?;
            let syntax = match syntax {
                "integer" => MixinParameterSyntax::Integer,
                "number" => MixinParameterSyntax::Number,
                "string" => MixinParameterSyntax::String,
                "custom-ident" => MixinParameterSyntax::CustomIdent,
                _ => {
                    return Err(
                        format!("Unsupported static mixin parameter type <{syntax}>").into(),
                    );
                }
            };
            (Some(syntax), rest.trim())
        } else {
            (None, rest)
        };
        let default = if rest.is_empty() {
            None
        } else {
            Some(
                rest.strip_prefix(':')
                    .ok_or("Expected : before mixin parameter default")?
                    .trim()
                    .to_owned(),
            )
        };
        let parameter = MixinParameter {
            name: parameter_name.to_string(),
            syntax,
            default,
            source: None,
        };
        if parameters
            .iter()
            .any(|previous: &MixinParameter| previous.name == parameter.name)
        {
            return Err(format!("Duplicate parameter {}", parameter.name).into());
        }
        if let Some(default) = &parameter.default {
            mastercss_engine::validate_mixin_argument(&parameter, default)?;
        }
        parameters.push(parameter);
    }
    let wrapped = format!("x{{{source}}}");
    let tokens = tokenize_css_syntax(&wrapped);
    if let Some(token) = tokens
        .iter()
        .find(|token| is_unclosed_string(token, &wrapped))
    {
        return Err(DefinitionError {
            message: "Unclosed string".into(),
            body_range: Some(token.bytes.start - 2..token.bytes.end.min(source.len() + 2) - 2),
        });
    }
    let statements = collect_css_syntax_statements(&tokens);
    fn nodes(
        source: &str,
        tokens: &[mastercss_lexer::CssSyntaxToken<'_>],
        statements: &[mastercss_lexer::CssSyntaxStatement],
        parent: usize,
        parameters: &[MixinParameter],
    ) -> Result<Vec<MixinNode>, DefinitionError> {
        let mut children = statements
            .iter()
            .enumerate()
            .filter(|(_, statement)| statement.parent == Some(parent))
            .collect::<Vec<_>>();
        children.sort_by_key(|(_, statement)| statement.tokens.start);
        let mut output = Vec::new();
        for (index, statement) in children {
            if statement.tokens.is_empty() {
                return Err("A nested block requires a selector or a condition".into());
            }
            let first = &tokens[statement.tokens.start];
            let end = tokens[statement.tokens.end - 1].bytes.end;
            let prelude = source[first.bytes.start..end].trim();
            if statement.declaration {
                let Kind::Ident(property) = &first.kind else {
                    unreachable!()
                };
                if parameters
                    .iter()
                    .any(|parameter| parameter.name == property.as_ref())
                {
                    return Err(format!("Mixin parameter {property} cannot be reassigned").into());
                }
                let start = tokens[statement.tokens.start + 1].bytes.end;
                // A custom property keeps its authored escapes: `--gap-1\.5`
                // written out decoded is not an identifier.
                let property = if property.starts_with("--") {
                    source[first.bytes.clone()].to_owned()
                } else {
                    property.to_string()
                };
                output.push(MixinNode::Declaration {
                    property,
                    value: value(source[start..end].trim())?,
                    source: None,
                });
            } else if let Kind::AtKeyword(name) = &first.kind {
                // At-rule names are ASCII case-insensitive.
                match name.to_ascii_lowercase().as_str() {
                    "apply" => {
                        let (name, arguments) = application(source[first.bytes.end..end].trim())?;
                        output.push(MixinNode::Apply {
                            name,
                            arguments,
                            contents: statement
                                .has_block
                                .then(|| nodes(source, tokens, statements, index, parameters))
                                .transpose()?,
                            source: None,
                        });
                    }
                    "contents" if source[first.bytes.end..end].trim().is_empty() => {
                        output.push(MixinNode::Contents {
                            fallback: if statement.has_block {
                                nodes(source, tokens, statements, index, parameters)?
                            } else {
                                Vec::new()
                            },
                        });
                    }
                    "media" | "supports" | "container" | "starting-style"
                        if statement.has_block =>
                    {
                        if substitutes_parameter(prelude, parameters) {
                            return Err(
                                "Mixin parameters cannot be substituted into condition preludes"
                                    .into(),
                            );
                        }
                        // The condition names its at-rule in lowercase and one
                        // space before its query (`@media(--wide)` included), as
                        // the engine and custom media expansion read it.
                        let keyword = first.bytes.end - first.bytes.start;
                        let query = prelude.get(keyword..).unwrap_or_default().trim();
                        let name = name.to_ascii_lowercase();
                        output.push(MixinNode::Condition {
                            condition: if query.is_empty() {
                                format!("@{name}")
                            } else {
                                format!("@{name} {query}")
                            },
                            body: nodes(source, tokens, statements, index, parameters)?,
                        });
                    }
                    _ => {
                        return Err(
                            format!("@{name} is not supported in the static mixin subset").into(),
                        );
                    }
                }
            } else if statement.has_block {
                if substitutes_parameter(prelude, parameters) {
                    return Err("Mixin parameters cannot be substituted into selectors".into());
                }
                if !mastercss_lexer::valid_nested_selector_structure(prelude) {
                    return Err(DefinitionError {
                        message: format!("Invalid selector: {prelude}"),
                        body_range: Some(first.bytes.start - 2..end - 2),
                    });
                }
                output.push(MixinNode::Rule {
                    selector: prelude.into(),
                    body: nodes(source, tokens, statements, index, parameters)?,
                });
            } else {
                return Err(format!("Invalid mixin body statement: {prelude}").into());
            }
        }
        Ok(output)
    }
    let body = nodes(&wrapped, &tokens, &statements, 0, &parameters)?;
    Ok(MixinDefinition {
        name,
        parameters,
        body,
        source: None,
    })
}

/// Points an error without a range at the definition it is about.
fn at_definition(
    mut error: crate::CompilerError,
    definition: &MixinDefinition,
) -> crate::CompilerError {
    if let (
        crate::CompilerError::Directive {
            filename, range, ..
        },
        Some(source),
    ) = (&mut error, &definition.source)
        && range.is_none()
    {
        if let Some(file) = &source.file {
            filename.clone_from(file);
        }
        *range = Some(source.range.clone());
    }
    error
}

/// Resolve definition overrides and named conditions once, before shipping IR.
pub(crate) fn resolve_definitions(
    manifest: &mut mastercss_schema::MasterCssManifest,
    registry: &crate::custom_media::Registry,
) -> Result<(), crate::CompilerError> {
    // Validation names the definition a message is about.
    fn fail<'a>(
        message: String,
        mut definitions: impl Iterator<Item = &'a MixinDefinition>,
    ) -> crate::CompilerError {
        let definition = definitions
            .find(|definition| message.contains(&format!("; {} defined at ", definition.name)));
        let error = crate::manifest::definition_error(message);
        match definition {
            Some(definition) => at_definition(error, definition),
            None => error,
        }
    }
    let has_mixins = manifest.mixins.is_some();
    let mut definitions = manifest.mixins.take().unwrap_or_default();
    let mut seen = std::collections::HashSet::new();
    definitions.reverse();
    definitions.retain(|definition| seen.insert(definition.name.clone()));
    definitions.reverse();
    mastercss_engine::validate_mixins(&definitions)
        .map_err(|message| fail(message, definitions.iter()))?;
    fn resolve(
        nodes: &[MixinNode],
        registry: &crate::custom_media::Registry,
    ) -> Result<Vec<MixinNode>, crate::CompilerError> {
        let mut output = Vec::new();
        for node in nodes {
            match node {
                MixinNode::Rule { selector, body } => output.push(MixinNode::Rule {
                    selector: selector.clone(),
                    body: resolve(body, registry)?,
                }),
                MixinNode::Condition { condition, body } => {
                    let body = resolve(body, registry)?;
                    for path in
                        crate::custom_media::paths(std::slice::from_ref(condition), registry)?
                    {
                        let mut nodes = body.clone();
                        for condition in path.into_iter().rev() {
                            nodes = vec![MixinNode::Condition {
                                condition,
                                body: nodes,
                            }];
                        }
                        output.extend(nodes);
                    }
                }

                MixinNode::Apply {
                    name,
                    arguments,
                    contents,
                    source,
                } => output.push(MixinNode::Apply {
                    name: name.clone(),
                    arguments: arguments.clone(),
                    source: source.clone(),
                    contents: contents
                        .as_ref()
                        .map(|body| resolve(body, registry))
                        .transpose()?,
                }),
                MixinNode::Contents { fallback } => output.push(MixinNode::Contents {
                    fallback: resolve(fallback, registry)?,
                }),
                _ => output.push(node.clone()),
            }
        }
        Ok(output)
    }
    for definition in &mut definitions {
        definition.body = resolve(&definition.body, registry)
            .map_err(|error| at_definition(error, definition))?;
    }
    let has_utilities = manifest.utilities.is_some();
    let mut utilities = manifest.utilities.take().unwrap_or_default();
    seen.clear();
    utilities.reverse();
    utilities.retain(|definition| seen.insert(definition.identity()));
    utilities.reverse();
    mastercss_engine::validate_utilities(&definitions, &utilities)
        .and_then(|()| mastercss_engine::validate_utility_identifiers(&definitions, &utilities))
        .map_err(|message| {
            let recipes = utilities.iter().map(|definition| &definition.recipe);
            fail(message, recipes.chain(&definitions))
        })?;
    for definition in &mut utilities {
        definition.recipe.body = resolve(&definition.recipe.body, registry)
            .map_err(|error| at_definition(error, &definition.recipe))?;
    }
    manifest.mixins = has_mixins.then_some(definitions);
    manifest.utilities = has_utilities.then_some(utilities);
    Ok(())
}

/// Attach original UTF-16 declaration and parameter spans without leaking CSS
/// parser structures into execution IR. Used before URL relocation restoration.
pub(crate) fn attach_sources(
    definition: &mut MixinDefinition,
    index: &crate::source_index::SourceIndex<'_>,
    filename: &str,
    start: usize,
    body_start: usize,
    body: &str,
) {
    let source = index.text();
    let reference = |start, end| index.reference(filename, start, end);
    definition.source = reference(start, body_start + body.len() + 1);
    let header = &source[start..body_start];
    let tokens = tokenize_css_syntax(header);
    for parameter in &mut definition.parameters {
        if let Some(token) = tokens
            .iter()
            .find(|token| matches!(&token.kind, Kind::Ident(name) if name == &parameter.name))
        {
            parameter.source = reference(start + token.bytes.start, start + token.bytes.end);
        }
    }
    let wrapped = format!("x{{{body}}}");
    let tokens = tokenize_css_syntax(&wrapped);
    let statements = collect_css_syntax_statements(&tokens);
    fn attach(
        nodes: &mut [MixinNode],
        tokens: &[mastercss_lexer::CssSyntaxToken<'_>],
        statements: &[mastercss_lexer::CssSyntaxStatement],
        parent: usize,
        body_start: usize,
        reference: &impl Fn(usize, usize) -> Option<mastercss_schema::CssDirectiveSourceReference>,
    ) {
        let children = statements
            .iter()
            .enumerate()
            .filter(|(_, statement)| statement.parent == Some(parent));
        for (node, (index, statement)) in nodes.iter_mut().zip(children) {
            let start = body_start + tokens[statement.tokens.start].bytes.start - 2;
            let end = body_start + tokens[statement.tokens.end - 1].bytes.end - 2;
            match node {
                MixinNode::Declaration { source, .. } => {
                    *source = reference(start, end);
                }
                MixinNode::Apply {
                    source, contents, ..
                } => {
                    *source = reference(start, end);
                    if let Some(body) = contents {
                        attach(body, tokens, statements, index, body_start, reference);
                    }
                }
                MixinNode::Rule { body, .. }
                | MixinNode::Condition { body, .. }
                | MixinNode::Contents { fallback: body } => {
                    attach(body, tokens, statements, index, body_start, reference)
                }
            }
        }
    }
    attach(
        &mut definition.body,
        &tokens,
        &statements,
        0,
        body_start,
        &reference,
    );
}

pub(crate) fn visit_sources(
    definition: &mut MixinDefinition,
    visit: &mut impl FnMut(&mut Option<mastercss_schema::CssDirectiveSourceReference>),
) {
    visit(&mut definition.source);
    for parameter in &mut definition.parameters {
        visit(&mut parameter.source);
    }
    visit_node_sources(&mut definition.body, visit);
}

pub(crate) fn visit_node_sources(
    body: &mut [MixinNode],
    visit: &mut impl FnMut(&mut Option<mastercss_schema::CssDirectiveSourceReference>),
) {
    for node in body {
        match node {
            MixinNode::Declaration { source, .. } => visit(source),
            MixinNode::Apply {
                source, contents, ..
            } => {
                visit(source);
                if let Some(body) = contents {
                    visit_node_sources(body, visit);
                }
            }
            MixinNode::Rule { body, .. }
            | MixinNode::Condition { body, .. }
            | MixinNode::Contents { fallback: body } => visit_node_sources(body, visit),
        }
    }
}

/// Parse a call-site contents block using the same ordered body grammar as a mixin.
pub(crate) fn contents(source: &str) -> Result<Vec<MixinNode>, DefinitionError> {
    let definition = definition("--contents-block", source)?;
    fn validate(nodes: &[MixinNode]) -> Result<(), String> {
        for node in nodes {
            match node {
                MixinNode::Contents { .. } => {
                    return Err("@contents is only valid inside @mixin".into());
                }
                MixinNode::Rule { body, .. } | MixinNode::Condition { body, .. } => validate(body)?,
                MixinNode::Apply {
                    contents: Some(body),
                    ..
                } => validate(body)?,
                _ => {}
            }
        }
        Ok(())
    }
    validate(&definition.body)?;
    Ok(definition.body)
}
