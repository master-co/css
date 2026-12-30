//! CSS a host appends as classes arrive, instead of placing each rule in order.
//!
//! Appended rules follow the ones a host already has, so a rule that sorts before one
//! of those and sets the same properties would wrongly win. The delta repeats the
//! rules it must not override after it; every other rule is delivered once.
use super::{
    EngineError, EngineSession, HashMap, HashSet, StoredRule, UTILITY_LAYERS, UtilityLayerName,
    layer_index, layer_name,
};
use mastercss_lexer::concat_text;
use std::borrow::Cow;

/// What the host has taken from a session.
#[derive(Debug, Clone, Default)]
pub(crate) struct TakenCss {
    /// Rules by layer and key, with their text: another program may change it.
    rules: HashMap<(UtilityLayerName, String), String>,
    variables: HashSet<String>,
    keyframes: HashMap<String, String>,
}

impl TakenCss {
    /// Tokens are taken by name, and another program may give them other values.
    pub(crate) fn forget_variables(&mut self) {
        self.variables.clear();
    }
}

/// Properties that one declaration can set or reset together share a family, so rules
/// without a common family never override each other. Families are coarse on purpose:
/// a needless one only repeats a rule, a missing one would break the cascade.
pub(crate) fn cascade_family(property: &str) -> Cow<'_, str> {
    if property.starts_with("--") {
        return Cow::Borrowed(property);
    }
    let lowercase = property.to_ascii_lowercase();
    // `-webkit-mask` and `mask` are one property to the browsers that know both.
    let name = lowercase
        .strip_prefix('-')
        .and_then(|rest| rest.split_once('-'))
        .map_or(lowercase.as_str(), |(_, name)| name);
    let family = match name {
        "width" | "height" | "inline-size" | "block-size" | "logical-width" | "logical-height" => {
            "size"
        }
        "top" | "right" | "bottom" | "left" => "inset",
        "columns" | "row-gap" | "grid-gap" | "grid-row-gap" | "grid-column-gap" => "gap",
        "line-height" | "osx-font-smoothing" => "font",
        "max-lines" | "block-ellipsis" | "continue" => "line",
        "glyph-orientation-vertical" => "text",
        "word-wrap" => "overflow",
        "vertical-align" | "alignment-baseline" => "baseline",
        "border-collapse" => name,
        // Earlier names some browsers still accept.
        "color-adjust" => "print",
        "supported-color-schemes" => "color",
        "fit-tolerance" => "flow",
        _ if name.starts_with("border-") && name.ends_with("-spacing") => "border-spacing",
        _ if name.starts_with("border-") && name.ends_with("-radius") => "radius",
        _ if name.starts_with("page-break-") || name.starts_with("column-break-") => "break",
        _ => match name.split('-').next().unwrap_or(name) {
            "column" | "row" | "rule" => "gap",
            "align" | "justify" | "place" => "place",
            "corner" => "radius",
            "white" => "text",
            segment => segment,
        },
    };
    Cow::Owned(family.to_owned())
}

/// Families of the rules a delta delivers so far.
#[derive(Default)]
struct Families {
    names: HashSet<String>,
    /// `all` resets every property except custom ones.
    all: bool,
    standard: bool,
}

impl Families {
    fn overlap(&self, rule: &StoredRule) -> bool {
        rule_families(rule).iter().any(|family| {
            let custom = family.starts_with("--");
            self.names.contains(family)
                || (self.all && !custom)
                || (family == "all" && self.standard)
        })
    }

    fn add(&mut self, rule: &StoredRule) {
        for family in rule_families(rule) {
            self.all |= family == "all";
            self.standard |= !family.starts_with("--");
            self.names.insert(family.clone());
        }
    }
}

fn rule_families(rule: &StoredRule) -> &[String] {
    rule.families.get_or_init(|| {
        let mut families = Vec::new();
        for (property, _) in crate::stylesheet_declarations(&rule.ir.text) {
            let family = cascade_family(&property).into_owned();
            if !families.contains(&family) {
                families.push(family);
            }
        }
        families
    })
}

impl EngineSession {
    /// Takes the CSS the host does not have yet: one complete top-level rule per entry,
    /// to append in order after everything taken before. The result cascades like
    /// [`css_text`](Self::css_text), provided the host declared the layer order.
    ///
    /// Rules a class deletion removed count as not taken when their class returns.
    pub fn take_css_delta(&mut self) -> Result<Vec<String>, EngineError> {
        self.ensure_active()?;
        let mut taken = std::mem::take(&mut self.taken_css);
        let mut delta = Vec::new();

        let mut variables = HashSet::default();
        for name in &self.theme_variable_names {
            if !taken.variables.contains(name) {
                variables.insert(name.as_str());
            }
        }
        if !variables.is_empty()
            && let Some(theme) = self.render_theme_text(&variables)
        {
            delta.push(concat_text!("@layer theme.tokens{", theme, "}"));
        }
        taken.variables = self.theme_variable_names.iter().cloned().collect();

        let mut rules = HashMap::default();
        for layer in UTILITY_LAYERS {
            let mut families = Families::default();
            let mut text = String::new();
            for rule in &self.layers[layer_index(layer)] {
                let reference = (layer, rule.ir.key.clone());
                let is_taken = taken.rules.get(&reference) == Some(&rule.ir.text);
                rules.insert(reference, rule.ir.text.clone());
                if is_taken && !families.overlap(rule) {
                    continue;
                }
                families.add(rule);
                text.push_str(&rule.ir.text);
            }
            if !text.is_empty() {
                delta.push(concat_text!("@layer ", layer_name(layer), "{", text, "}"));
            }
        }
        taken.rules = rules;

        // The last keyframes of a name win, so later ones of that name follow again.
        let mut names = HashSet::default();
        let mut keyframes = HashMap::default();
        for frame in self.keyframe_snapshot() {
            let is_taken = taken.keyframes.get(&frame.id) == Some(&frame.text);
            keyframes.insert(frame.id.clone(), frame.text.clone());
            if is_taken && !names.contains(&frame.name) {
                continue;
            }
            delta.push(super::keyframes::keyframes_text_of(std::slice::from_ref(
                &frame,
            )));
            names.insert(frame.name);
        }
        taken.keyframes = keyframes;
        self.taken_css = taken;
        Ok(delta)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn properties_one_declaration_sets_share_a_family() {
        for (family, properties) in [
            ("margin", &["margin", "margin-inline", "MARGIN-top"][..]),
            ("inset", &["inset", "inset-inline-start", "left"]),
            ("size", &["width", "inline-size", "height", "block-size"]),
            ("border", &["border", "border-top-width", "border-image"]),
            (
                "radius",
                &["border-radius", "border-start-end-radius", "corner-shape"],
            ),
            ("border-spacing", &["border-spacing"]),
            ("gap", &["gap", "row-gap", "columns", "column-rule-width"]),
            ("place", &["place-items", "align-items", "justify-self"]),
            ("font", &["font", "font-size", "line-height"]),
            (
                "text",
                &["text-wrap", "white-space", "white-space-collapse"],
            ),
            ("mask", &["mask", "-webkit-mask-image"]),
            ("line", &["-webkit-line-clamp", "max-lines"]),
            ("overflow", &["overflow-wrap", "word-wrap"]),
            (
                "break",
                &[
                    "break-inside",
                    "page-break-inside",
                    "-webkit-column-break-inside",
                ],
            ),
            ("baseline", &["vertical-align", "baseline-shift"]),
            ("--Gap", &["--Gap"]),
            ("--gap", &["--gap"]),
        ] {
            for property in properties {
                assert_eq!(cascade_family(property), family, "{property}");
            }
        }
    }

    fn session() -> EngineSession {
        EngineSession::create(r#"{"version":6,"languageVersion":18}"#).unwrap()
    }

    #[test]
    fn repeats_only_the_rules_a_new_one_must_not_override() {
        let mut session = session();
        session
            .ensure_class_rules(["(margin:1px)", "(z-index:1)"])
            .unwrap();
        session.take_css_delta().unwrap();
        assert!(session.take_css_delta().unwrap().is_empty());

        // `margin-top` sorts before `margin`, which overrides it; `z-index` is unrelated.
        session.ensure_class_rules(["(margin-top:2px)"]).unwrap();
        assert_eq!(
            session.take_css_delta().unwrap(),
            [r"@layer utilities{.\(margin-top\:2px\){margin-top:2px}.\(margin\:1px\){margin:1px}}"]
        );
        assert!(session.take_css_delta().unwrap().is_empty());
    }

    #[test]
    fn repeats_follow_through_the_rules_they_repeat() {
        let mut session = session();
        session
            .ensure_class_rules(["(margin:1px):hover", "(color:red):hover"])
            .unwrap();
        session.take_css_delta().unwrap();
        session.ensure_class_rules(["(all:unset)"]).unwrap();
        assert_eq!(
            session.take_css_delta().unwrap(),
            [
                r"@layer utilities{.\(all\:unset\){all:unset}.\(color\:red\)\:hover:hover{color:red}.\(margin\:1px\)\:hover:hover{margin:1px}}"
            ]
        );
    }

    #[test]
    fn takes_a_rule_again_after_its_class_returned() {
        let mut session = session();
        session.ensure_class_rules(["(color:red)"]).unwrap();
        let first = session.take_css_delta().unwrap();
        session.delete_class_rules(["(color:red)"]).unwrap();
        assert!(session.take_css_delta().unwrap().is_empty());
        session.ensure_class_rules(["(color:red)"]).unwrap();
        assert_eq!(session.take_css_delta().unwrap(), first);
    }

    #[test]
    fn takes_tokens_and_keyframes_once() {
        let mut session = EngineSession::create(
            &serde_json::json!({
                "version":6,"languageVersion":18,
                "variables":{"color":[
                    {"key":"a","values":[{"path":[":root,:host"],"value":"red"}]},
                    {"key":"b","values":[{"path":[":root,:host"],"value":"blue"}]}
                ]},
                "theme":[{"type":"rule","prelude":":root,:host","children":[
                    {"type":"declaration","name":"color-a","value":"red"},
                    {"type":"declaration","name":"color-b","value":"blue"}
                ]}],
                "keyframes":[
                    {"id":"one","name":"fade","text":"@keyframes fade{to{opacity:0}}","containers":[],"dependencies":[]},
                    {"id":"two","name":"spin","text":"@keyframes spin{to{rotate:1turn}}","containers":[],"dependencies":[]}
                ]
            })
            .to_string(),
        )
        .unwrap();
        session
            .ensure_class_rules(["(color:var(--color-b))", "(animation:spin_1s)"])
            .unwrap();
        let first = session.take_css_delta().unwrap();
        assert_eq!(first[0], "@layer theme.tokens{:root,:host{--color-b:blue}}");
        assert_eq!(first[2], "@keyframes spin{to{rotate:1turn}}");
        session
            .ensure_class_rules(["(color:var(--color-a))", "(animation:fade_1s)"])
            .unwrap();
        let second = session.take_css_delta().unwrap();
        assert_eq!(second[0], "@layer theme.tokens{:root,:host{--color-a:red}}");
        assert_eq!(second[2], "@keyframes fade{to{opacity:0}}");
        assert_eq!(second.len(), 3);
    }

    #[test]
    fn takes_the_tokens_another_program_changed() {
        let manifest = |value: &str| {
            serde_json::json!({
                "version":6,"languageVersion":18,
                "variables":{"color":[{"key":"a","values":[{"path":[":root,:host"],"value":value}]}]},
                "theme":[{"type":"rule","prelude":":root,:host","children":[
                    {"type":"declaration","name":"color-a","value":value}
                ]}]
            })
            .to_string()
        };
        let mut session = EngineSession::create(&manifest("red")).unwrap();
        session
            .ensure_class_rules(["(color:var(--color-a))"])
            .unwrap();
        session.take_css_delta().unwrap();
        session.refresh(&manifest("blue")).unwrap();
        assert_eq!(
            session.take_css_delta().unwrap(),
            ["@layer theme.tokens{:root,:host{--color-a:blue}}"]
        );
    }
}
