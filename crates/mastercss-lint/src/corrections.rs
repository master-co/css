//! Verified spellings for classes that generate nothing or fail validation.
//! Authors carry `md:flex`, `rounded-lg`, `p-4`, `w(50%)` or `flex:col` over
//! from other systems, and Master CSS leaves unmatched names alone because they
//! can belong to author CSS. A correction is a spelling, not an equivalence:
//! token names resolve to this project's values. Each one generates with the
//! active manifest before it is offered.

mod tables;

use super::legacy::{KEY_ALIASES, legacy_parts, sizing_property, top_level_suffix_start};
use super::{EngineError, HashSet, LintSession};
use mastercss_schema::{
    UtilityDefinition, is_listed_native_css_property, is_listed_pseudo_class,
    is_listed_pseudo_element,
};
use std::collections::HashMap;

const MAX_CORRECTIONS: usize = 3;

/// Classes that replace one class together.
type Replacement = Vec<String>;

/// What corrections and suggestions read from the manifest, parsed once.
#[derive(Debug, Clone)]
pub(crate) struct CorrectionIndex {
    pub utilities: Vec<UtilityDefinition>,
    /// Token keys by namespace, with the CSS pixels of absolute and rem lengths.
    tokens: HashMap<String, Vec<(String, Option<f64>)>>,
}

impl CorrectionIndex {
    fn parse(manifest_json: &str) -> Self {
        let mut manifest: serde_json::Value =
            serde_json::from_str(manifest_json).expect("validated manifest");
        let mut tokens = HashMap::<String, Vec<(String, Option<f64>)>>::new();
        for (namespace, entries) in manifest["variables"].as_object().into_iter().flatten() {
            let keys = tokens.entry(namespace.clone()).or_default();
            for token in entries.as_array().into_iter().flatten() {
                let Some(key) = token["key"].as_str() else {
                    continue;
                };
                let pixels = token["numeric"]["value"].as_f64().and_then(|value| {
                    match token["numeric"]["unit"].as_str() {
                        Some("rem") => Some(value * 16.0),
                        Some("px") => Some(value),
                        _ => None,
                    }
                });
                keys.push((key.into(), pixels));
            }
        }
        let utilities = match manifest["utilities"].take() {
            serde_json::Value::Null => Vec::new(),
            utilities => serde_json::from_value(utilities).expect("validated utilities"),
        };
        Self { utilities, tokens }
    }
}

impl LintSession {
    pub(crate) fn correction_index(&self) -> Result<&CorrectionIndex, EngineError> {
        if let Some(index) = self.correction_index.get() {
            return Ok(index);
        }
        let manifest_json = self.engine.manifest_json()?;
        Ok(self
            .correction_index
            .get_or_init(|| CorrectionIndex::parse(&manifest_json)))
    }
}

pub(crate) struct Corrector<'a> {
    session: &'a LintSession,
    index: &'a CorrectionIndex,
    invalid: &'a HashSet<String>,
}

fn lookup<'t>(table: &[(&str, &'t str)], name: &str) -> Option<&'t str> {
    table
        .iter()
        .find_map(|(key, value)| (*key == name).then_some(*value))
}

fn number(value: &str) -> Option<f64> {
    let digits = value.strip_prefix(['-', '+']).unwrap_or(value);
    (digits.starts_with(|c: char| c.is_ascii_digit() || c == '.')
        && digits.chars().all(|c| c.is_ascii_digit() || c == '.'))
    .then(|| value.parse().ok())
    .flatten()
}

fn length_property(property: &str) -> bool {
    sizing_property(property)
        || property.contains("margin")
        || property.contains("padding")
        || property.contains("inset")
        || property.ends_with("gap")
        || property.ends_with("radius")
        || property.starts_with("border") && property.ends_with("width")
        || property.starts_with("outline-") && !property.ends_with("color")
        || matches!(
            property,
            "top" | "right" | "bottom" | "left" | "font-size" | "text-indent" | "letter-spacing"
        )
}

/// Properties whose bare numbers count quarter rems in other utility systems.
fn spacing_property(property: &str) -> bool {
    length_property(property)
        && !property.starts_with("border")
        && !property.starts_with("outline")
        && !matches!(property, "font-size" | "letter-spacing")
}

fn color_property(property: &str) -> bool {
    property.ends_with("color") || matches!(property, "fill" | "stroke")
}

fn color_value(value: &str) -> bool {
    let function = value.split('(').next().unwrap_or_default();
    value.starts_with('#')
        || matches!(
            value,
            "transparent" | "currentcolor" | "currentColor" | "black" | "white"
        )
        || value.ends_with(')')
            && matches!(
                function,
                "rgb"
                    | "rgba"
                    | "hsl"
                    | "hsla"
                    | "hwb"
                    | "lab"
                    | "lch"
                    | "oklab"
                    | "oklch"
                    | "color"
                    | "color-mix"
                    | "light-dark"
            )
}

/// The CSS value a named `value` means for `property`, such as `1/2` or `full`.
fn named_value(property: &str, value: &str) -> Option<String> {
    if let Some(css) = tables::VALUES
        .iter()
        .find_map(|(owner, key, css)| (*owner == property && *key == value).then_some(*css))
    {
        return Some(css.into());
    }
    if let Some((top, bottom)) = value.split_once('/')
        && spacing_property(property)
        && let (Some(top), Some(bottom)) = (number(top), number(bottom))
        && bottom != 0.0
    {
        return Some(format!("{}%", trimmed(top / bottom * 100.0)));
    }
    let axis = if property.contains("height") || property.contains("block") {
        "vh"
    } else {
        "vw"
    };
    if spacing_property(property) {
        let css = match value {
            "px" => "1px",
            "full" => "100%",
            "min" => "min-content",
            "max" => "max-content",
            "fit" => "fit-content",
            "screen" => return Some(format!("100{axis}")),
            "dvh" | "dvw" | "svh" | "svw" | "lvh" | "lvw" => return Some(format!("100{value}")),
            _ => "",
        };
        if !css.is_empty() {
            return Some(css.into());
        }
    }
    let amount = number(value)?;
    Some(match property {
        "opacity" => trimmed(amount / 100.0),
        "scale" => trimmed(amount / 100.0),
        "rotate" => format!("{}deg", trimmed(amount)),
        "transition-duration" | "transition-delay" => format!("{}ms", trimmed(amount)),
        "line-height" => format!("{}px", trimmed(amount * 4.0)),
        _ if spacing_property(property) => format!("{}px", trimmed(amount * 4.0)),
        _ if length_property(property) || property.ends_with("offset") => {
            format!("{}px", trimmed(amount))
        }
        _ => trimmed(amount),
    })
}

fn trimmed(value: f64) -> String {
    let text = format!("{:.4}", value);
    let text = text.trim_end_matches('0').trim_end_matches('.');
    text.strip_prefix("0.")
        .map(|decimals| format!(".{decimals}"))
        .unwrap_or_else(|| text.to_owned())
}

/// Token keys `value` may have meant: itself, then a 50-950 color step on the
/// 0-100 scale, both with a percentage opacity written as a fraction.
fn token_keys(property: &str, value: &str) -> Vec<String> {
    let (key, alpha) = value.split_once('/').map_or((value, None), |(key, alpha)| {
        let alpha = alpha.trim_matches(['[', ']']);
        let fraction = match alpha.strip_suffix('%') {
            Some(percentage) => number(percentage).map(|percentage| percentage / 100.0),
            None => number(alpha).map(|n| if n > 1.0 { n / 100.0 } else { n }),
        };
        (key, fraction)
    });
    let suffix = alpha
        .filter(|alpha| *alpha < 1.0)
        .map_or_else(String::new, |alpha| format!("/{}", trimmed(alpha)));
    let mut keys = vec![format!("{key}{suffix}")];
    if color_property(property)
        && let Some((name, step)) = key.rsplit_once('-')
        && let Some(step) = number(step)
        && step > 0.0
    {
        keys.push(format!("{name}-{}{suffix}", trimmed(step / 10.0)));
    }
    keys
}

/// Edits between two names, counting a swap of neighbors once, or `None` past `limit`.
fn distance(left: &str, right: &str, limit: usize) -> Option<usize> {
    if left.len().abs_diff(right.len()) > limit {
        return None;
    }
    let (left, right) = (left.as_bytes(), right.as_bytes());
    let mut before = Vec::new();
    let mut previous = (0..=right.len()).collect::<Vec<_>>();
    for row in 1..=left.len() {
        let mut current = vec![row];
        for column in 1..=right.len() {
            let same = left[row - 1] == right[column - 1];
            let mut cost = (previous[column - 1] + usize::from(!same))
                .min(previous[column] + 1)
                .min(current[column - 1] + 1);
            if row > 1
                && column > 1
                && left[row - 1] == right[column - 2]
                && left[row - 2] == right[column - 1]
            {
                cost = cost.min(before[column - 2] + 1);
            }
            current.push(cost);
        }
        before = std::mem::replace(&mut previous, current);
    }
    previous
        .last()
        .copied()
        .filter(|distance| *distance <= limit)
}

fn typo_limit(name: &str) -> usize {
    match name.len() {
        0..=3 => 0,
        4..=11 => 1,
        _ => 2,
    }
}

/// The native property a misspelled or abbreviated declaration name means. New
/// properties browsers already know but the registry does not have no answer.
pub(crate) fn intended_property(name: &str) -> Option<&'static str> {
    if name.starts_with('-') || is_listed_native_css_property(name) {
        return None;
    }
    lookup(KEY_ALIASES, name).or_else(|| {
        (name.len() > 4)
            .then(|| {
                mastercss_schema::native_css_properties()
                    .find(|property| distance(name, property, 1).is_some())
            })
            .flatten()
    })
}

/// Splits a class at top-level `:` separators, outside brackets and quotes.
fn segments(source: &str) -> Vec<&str> {
    let mut segments = Vec::new();
    let mut start = 0;
    let mut depth = 0_usize;
    for (index, character) in source.char_indices() {
        match character {
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth = depth.saturating_sub(1),
            ':' if depth == 0 => {
                segments.push(&source[start..index]);
                start = index + 1;
            }
            _ => {}
        }
    }
    segments.push(&source[start..]);
    segments
}

impl<'a> Corrector<'a> {
    pub(crate) fn new(
        session: &'a LintSession,
        invalid: &'a HashSet<String>,
    ) -> Result<Self, EngineError> {
        Ok(Self {
            session,
            index: session.correction_index()?,
            invalid,
        })
    }

    /// Up to three verified spellings, closest first. One can be several
    /// classes separated by spaces.
    pub(crate) fn corrections(&self, class_name: &str) -> Result<Vec<String>, EngineError> {
        let (source, important) = class_name
            .strip_suffix('!')
            .or_else(|| class_name.strip_prefix('!'))
            .map_or((class_name, ""), |source| (source, "!"));
        let mut parts = segments(source);
        let mut selectors = String::new();
        let mut conditions = String::new();
        while parts.len() > 1 && !parts[1].is_empty() {
            let Some(suffix) = self.variant(parts[0])? else {
                break;
            };
            if suffix.starts_with('@') {
                conditions.push_str(&suffix);
            } else {
                selectors.push_str(&suffix);
            }
            parts.remove(0);
        }
        let rest = &source[source.len()
            - parts.iter().map(|part| part.len()).sum::<usize>()
            - (parts.len() - 1)..];
        let mut corrections = Vec::new();
        for (replacement, suffix) in self.replacements(rest)? {
            // Named conditions hold their comparison: `@<md` is `@max-md`.
            let suffix = suffix.replace("@<", "@max-").replace("@>=", "@");
            let candidate = replacement
                .iter()
                .map(|class| {
                    // Selectors come before conditions, wherever each was written.
                    let split = top_level_condition(&suffix);
                    format!(
                        "{class}{selectors}{}{conditions}{}{important}",
                        &suffix[..split],
                        &suffix[split..]
                    )
                })
                .collect::<Vec<_>>();
            let verified = candidate
                .iter()
                .map(|class| self.applies(class))
                .collect::<Result<Vec<_>, _>>()?;
            let candidate = candidate.join(" ");
            if verified.iter().all(|applies| *applies)
                && candidate != class_name
                && !corrections.contains(&candidate)
            {
                corrections.push(candidate);
                if corrections.len() == MAX_CORRECTIONS {
                    break;
                }
            }
        }
        Ok(corrections)
    }

    /// Generates rules a browser can parse.
    fn applies(&self, class_name: &str) -> Result<bool, EngineError> {
        Ok(self.session.generates(class_name, self.invalid)?
            && self.session.unknown_pseudos(class_name)?.is_empty())
    }

    /// The suffix a prefix variant such as `md` or `group-hover` means.
    fn variant(&self, name: &str) -> Result<Option<String>, EngineError> {
        if let Some(suffix) = lookup(tables::SELECTORS, name) {
            return Ok(Some(suffix.into()));
        }
        if self.session.engine.has_named_condition(name)? {
            return Ok(Some(format!("@{name}")));
        }
        if let Some(size) = name.strip_prefix('@') {
            return Ok(Some(format!("@container(--{size})")));
        }
        for (prefix, combinator) in [("group-", '_'), ("peer-", '~')] {
            if let Some(state) = name.strip_prefix(prefix)
                && let Some(state) = self.state(state)
            {
                return Ok(Some(format!(
                    ":is(.{}{state}{combinator}*)",
                    prefix.trim_end_matches('-')
                )));
            }
        }
        for (prefix, feature) in [("min-[", ">="), ("max-[", "<")] {
            if let Some(size) = name
                .strip_prefix(prefix)
                .and_then(|size| size.strip_suffix(']'))
            {
                return Ok(Some(format!("@media(width{feature}{size})")));
            }
        }
        Ok(self.state(name))
    }

    fn state(&self, name: &str) -> Option<String> {
        if is_listed_pseudo_class(name) && !is_listed_pseudo_element(name) {
            return Some(format!(":{name}"));
        }
        for prefix in ["data-", "aria-"] {
            let Some(state) = name.strip_prefix(prefix) else {
                continue;
            };
            let state = match state
                .strip_prefix('[')
                .and_then(|state| state.strip_suffix(']'))
            {
                Some(state) => state.to_owned(),
                None if prefix == "aria-" => format!("{state}=true"),
                None => state.to_owned(),
            };
            return Some(format!("[{prefix}{state}]"));
        }
        None
    }

    /// Replacements for a class without prefix variants, each with the
    /// selector and condition suffix it keeps.
    fn replacements(&self, source: &str) -> Result<Vec<(Replacement, String)>, EngineError> {
        let end = match source.rfind('}') {
            Some(end) if source.starts_with('{') => end + 1,
            _ => top_level_suffix_start(source),
        };
        let (base, suffix) = source.split_at(end);
        let mut found = Vec::new();
        if let Some(name) = suffix.strip_prefix(':') {
            // `flex:col` and `overflow:hidden` write a value as a selector.
            let end = top_level_suffix_start(name);
            let (value, rest) = name.split_at(end);
            if let Some(selector) = self.variant(value)?
                && !base.is_empty()
            {
                found.push((vec![base.to_owned()], format!("{selector}{rest}")));
            }
            let named = format!("{base}-{value}");
            if self.session.generates(&named, self.invalid)? {
                found.push((vec![named], rest.to_owned()));
                return Ok(found);
            }
            if let Some(parts) = legacy_parts(source) {
                let replacements = self.values(
                    parts.property,
                    &mastercss_lexer::decode_native_value(parts.value),
                    !parts.value.starts_with(|c: char| c.is_ascii_alphabetic()),
                )?;
                if replacements.is_empty() {
                    let class = self.session.legacy_base(&self.index.utilities, &parts)?;
                    found.extend(class.map(|class| (vec![class], parts.suffix.to_owned())));
                }
                for replacement in replacements {
                    found.push((replacement, parts.suffix.to_owned()));
                }
            } else if let Some(properties) = lookup(tables::PROPERTIES, base) {
                for replacement in self.property_values(properties, value, false)? {
                    found.push((replacement, rest.to_owned()));
                }
            }
        }
        // `(p:16px)` generates, but no browser knows a `p` property.
        let misnamed = base
            .strip_prefix('(')
            .and_then(|declaration| declaration.split_once(':'))
            .is_some_and(|(name, _)| intended_property(name).is_some());
        if misnamed || !self.session.generates(base, self.invalid)? {
            for replacement in self.base(base)? {
                found.push((replacement, suffix.to_owned()));
            }
        } else {
            found.push((vec![base.to_owned()], suffix.to_owned()));
        }
        Ok(found)
    }

    fn base(&self, base: &str) -> Result<Vec<Replacement>, EngineError> {
        if let Some(classes) = lookup(tables::CLASSES, base) {
            return Ok(vec![classes.split(' ').map(str::to_owned).collect()]);
        }
        if let Some(css) = lookup(tables::DECLARATIONS, base) {
            return Ok(self.block(css)?.into_iter().collect());
        }
        if let Some(group) = base
            .strip_prefix('{')
            .and_then(|group| group.strip_suffix('}'))
        {
            return self.group(group);
        }
        // `(p:16px)` and `[mask-type:luminance]` hold one declaration.
        if let Some(declaration) = base
            .strip_prefix('(')
            .and_then(|inner| inner.strip_suffix(')'))
            .or_else(|| base.strip_prefix('[').and_then(|v| v.strip_suffix(']')))
        {
            let Some((name, value)) = declaration.split_once(':') else {
                return Ok(Vec::new());
            };
            if name.starts_with("--") {
                return Ok(Vec::new());
            }
            let value = mastercss_lexer::decode_native_value(value);
            return self.named_property_values(name, &value, true);
        }
        if let Some((name, value)) = base
            .strip_suffix(')')
            .and_then(|call| call.split_once('('))
            .or_else(|| {
                base.strip_suffix(']')
                    .and_then(|call| call.split_once("-["))
            })
            .filter(|(name, _)| !name.is_empty())
        {
            // `w-(--size)` is a custom property reference.
            let name = name.strip_suffix('-').unwrap_or(name);
            let value = if value.starts_with("--") {
                format!("var({value})")
            } else {
                mastercss_lexer::decode_native_value(value)
            };
            if number(&value).is_some()
                && let Some(utility) = lookup(tables::COUNTS, name)
            {
                return Ok(vec![vec![format!("{utility}({value})")]]);
            }
            // `flex(col)` calls a utility named `flex-col`.
            let named = format!("{name}-{value}");
            if self.session.generates(&named, self.invalid)? {
                return Ok(vec![vec![named]]);
            }
            return self.named_property_values(name, &value, true);
        }
        self.named(base)
    }

    /// `name-value` spellings, such as `rounded-lg`, `p-4` or `cursor-pointer`.
    fn named(&self, base: &str) -> Result<Vec<Replacement>, EngineError> {
        let (sign, positive) = base
            .strip_prefix('-')
            .map_or(("", base), |rest| ("-", rest));
        for (prefix, offset) in [("translate-x-", ""), ("translate-y-", "0 ")] {
            // Both axes share one property: `-translate-y-1/2` is `translate:0 -50%`.
            if let Some(css) = positive
                .strip_prefix(prefix)
                .and_then(|value| named_value("margin", value))
            {
                let classes = self.block(&format!("translate:{offset}{sign}{css}"))?;
                return Ok(classes.into_iter().collect());
            }
        }
        for (index, _) in positive.char_indices().rev().filter(|(_, c)| *c == '-') {
            let (name, value) = (&positive[..index], &positive[index + 1..]);
            if name.is_empty() || value.is_empty() {
                continue;
            }
            if let Some(utility) = lookup(tables::COUNTS, name) {
                if number(value).is_some() {
                    return Ok(vec![vec![format!("{utility}({value})")]]);
                }
                continue;
            }
            let value = format!("{sign}{value}");
            let raw = value.starts_with('#')
                || value.starts_with(|c: char| c.is_ascii_digit())
                    && (value.ends_with('%') || value.ends_with(|c: char| c.is_ascii_alphabetic()));
            let found = self.named_property_values(name, &value, raw)?;
            if !found.is_empty() {
                return Ok(found);
            }
        }
        let limit = typo_limit(base);
        let mut near = self
            .index
            .utilities
            .iter()
            .filter(|utility| {
                utility.kind == mastercss_schema::UtilityKind::Static
                    && utility.recipe.name.as_bytes().first() == base.as_bytes().first()
            })
            .filter_map(|utility| {
                distance(base, &utility.recipe.name, limit)
                    .map(|distance| (distance, utility.recipe.name.as_str()))
            })
            .collect::<Vec<_>>();
        near.sort_unstable();
        near.dedup();
        Ok(near
            .into_iter()
            .map(|(_, name)| vec![name.to_owned()])
            .collect())
    }

    fn named_property_values(
        &self,
        name: &str,
        value: &str,
        raw: bool,
    ) -> Result<Vec<Replacement>, EngineError> {
        let properties = lookup(tables::PROPERTIES, name)
            .or_else(|| lookup(KEY_ALIASES, name))
            .or_else(|| is_listed_native_css_property(name).then_some(name))
            .or_else(|| raw.then(|| intended_property(name)).flatten());
        match properties {
            Some(properties) => self.property_values(properties, value, raw),
            None => {
                // A utility the manifest registers under this name.
                let mut found = Vec::new();
                for family in self.session.engine.token_families()? {
                    if family.utility == name
                        && let [property] = family.properties.as_slice()
                    {
                        found.extend(self.values(property, value, raw)?);
                    }
                }
                Ok(found)
            }
        }
    }

    fn property_values(
        &self,
        properties: &str,
        value: &str,
        raw: bool,
    ) -> Result<Vec<Replacement>, EngineError> {
        for alternative in properties.split('|') {
            let mut combined = Some(vec![Vec::new()]);
            for property in alternative.split('+') {
                let values = self.values(property, value, raw)?;
                combined = combined
                    .take()
                    .filter(|_| !values.is_empty())
                    .map(|groups| {
                        // Pair the same rank of every property: `w-md h-md`, `w(16) h(16)`.
                        (0..if groups.len() == 1 && groups[0].is_empty() {
                            values.len()
                        } else {
                            groups.len().min(values.len())
                        })
                            .map(|index| {
                                let mut group: Replacement =
                                    groups.get(index).cloned().unwrap_or_default();
                                group.extend(values[index].iter().cloned());
                                group
                            })
                            .collect()
                    });
            }
            let combined = combined.unwrap_or_default();
            if !combined.is_empty() {
                return Ok(combined);
            }
        }
        Ok(Vec::new())
    }

    /// Classes for one property, tokens first. `raw` values are CSS; others are
    /// token keys, scale steps or keywords.
    fn values(
        &self,
        property: &str,
        value: &str,
        raw: bool,
    ) -> Result<Vec<Replacement>, EngineError> {
        let mut found = Vec::new();
        let (sign, positive) = value
            .strip_prefix('-')
            .map_or(("", value), |value| ("-", value));
        let families = self
            .session
            .engine
            .token_families()?
            .iter()
            .filter(|family| family.properties == [property])
            .collect::<Vec<_>>();
        let ident = !positive.is_empty()
            && positive.chars().all(|character| {
                character.is_ascii_alphanumeric() || matches!(character, '-' | '/' | '.' | '%')
            });
        if ident && number(positive).is_none() {
            for key in token_keys(property, positive) {
                for family in &families {
                    let class = format!("{sign}{}-{key}", family.prefix);
                    if self.session.generates(&class, self.invalid)? {
                        found.push(vec![class]);
                    }
                }
                if !found.is_empty() {
                    break;
                }
            }
        }
        let css = if raw || !ident {
            match number(value) {
                Some(amount) if property == "opacity" && amount > 1.0 => trimmed(amount / 100.0),
                Some(_) if length_property(property) => format!("{value}px"),
                _ => named_value(property, positive)
                    .filter(|_| number(value).is_none() && !positive.contains('/'))
                    .map_or_else(|| value.to_owned(), |css| format!("{sign}{css}")),
            }
        } else {
            match named_value(property, positive) {
                Some(css) => format!("{sign}{css}"),
                None if color_property(property) && !color_value(value) => {
                    if found.is_empty() {
                        found.extend(self.near_tokens(&families, positive));
                    }
                    return Ok(found);
                }
                // Only a length or token has a negative form.
                None if !sign.is_empty() => return Ok(found),
                None => positive.replace('_', " "),
            }
        };
        let word = ident && positive.starts_with(|c: char| c.is_ascii_alphabetic()) && css == value;
        let fits = match property {
            // `page-header` and `flex-container` are names, not declarations.
            _ if word
                && !raw
                && families.is_empty()
                && !color_value(&css)
                && !mastercss_language::is_native_keyword(property, &css) =>
            {
                false
            }
            // `font(14)` means a size: weights start at 100, families are names.
            "font-family" if number(&css).is_some() => false,
            "font-weight" if number(&css).is_some_and(|weight| weight < 100.0) => false,
            "background" => !word || color_value(&css),
            _ if css.contains("var(") => true,
            _ if color_property(property) => color_value(&css),
            _ if length_property(property) || property.ends_with("-style") => {
                !color_value(&css) && !css.contains(' ')
            }
            _ => !color_value(&css) || property.starts_with("border"),
        };
        if fits {
            if let Some(pixels) = css.strip_suffix("px").and_then(number) {
                for family in &families {
                    for (key, length) in self.tokens(family) {
                        if length.is_some_and(|length| (length - pixels.abs()).abs() < 0.01) {
                            let sign = if pixels < 0.0 { "-" } else { "" };
                            found.push(vec![format!("{sign}{}-{key}", family.prefix)]);
                        }
                    }
                }
            }
            // A bare word is a token this project lacks, unless the property has none.
            if word && !families.is_empty() && found.is_empty() {
                found.extend(self.near_tokens(&families, positive));
            }
            if (!word || families.is_empty())
                && let Some(classes) = self.block(&format!("{property}:{css}"))?
            {
                found.push(classes);
            }
        }
        Ok(found)
    }

    fn tokens(&self, family: &mastercss_engine::TokenFamily) -> &[(String, Option<f64>)] {
        self.index
            .tokens
            .get(family.namespace.trim_start_matches("--"))
            .map_or(&[], Vec::as_slice)
    }

    /// Registered tokens spelled almost like `key`.
    fn near_tokens(
        &self,
        families: &[&mastercss_engine::TokenFamily],
        key: &str,
    ) -> Vec<Replacement> {
        // Short names are close to each other: `line` is not a misspelled `lime`.
        let limit = if key.len() < 5 { 0 } else { typo_limit(key) };
        let mut near = Vec::new();
        for family in families {
            for (name, _) in self.tokens(family) {
                if let Some(distance) = distance(key, name, limit) {
                    near.push((distance, format!("{}-{name}", family.prefix)));
                }
            }
        }
        near.sort_unstable();
        near.into_iter().map(|(_, class)| vec![class]).collect()
    }

    /// The classes of a declaration block, or `None` when one stays in CSS.
    fn block(&self, css: &str) -> Result<Option<Replacement>, EngineError> {
        self.session.declaration_classes(&self.index.utilities, css)
    }

    /// Pre-2.0 groups such as `{p:16;m:0}`, without nested selectors.
    fn group(&self, group: &str) -> Result<Vec<Replacement>, EngineError> {
        let mut classes = Vec::new();
        for member in group.split(';').filter(|member| !member.is_empty()) {
            if self.session.generates(member, self.invalid)? {
                classes.push(member.to_owned());
                continue;
            }
            let found = self.replacements(member)?;
            let Some((replacement, suffix)) = found.into_iter().find(|(replacement, _)| {
                replacement
                    .iter()
                    .all(|class| self.session.generates(class, self.invalid).unwrap_or(false))
            }) else {
                return Ok(Vec::new());
            };
            classes.extend(
                replacement
                    .into_iter()
                    .map(|class| format!("{class}{suffix}")),
            );
        }
        Ok(vec![classes])
    }
}

/// Where the conditions of a suffix begin: its first top-level `@`.
fn top_level_condition(suffix: &str) -> usize {
    let mut depth = 0_usize;
    for (index, character) in suffix.char_indices() {
        match character {
            '(' | '[' => depth += 1,
            ')' | ']' => depth = depth.saturating_sub(1),
            '@' if depth == 0 => return index,
            _ => {}
        }
    }
    suffix.len()
}

#[cfg(test)]
mod tests;
