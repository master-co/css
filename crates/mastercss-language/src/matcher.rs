//! Names of the attributes, functions and declarations that hold class lists.

use std::collections::BTreeSet;

/// The JavaScript regular expression subset these settings use: literals, `.`,
/// `\w \d \s`, sets, groups, alternatives and the `? * +` quantifiers. Names
/// compare without case. All possible ends are followed at once, so no pattern
/// can backtrack for long.
#[derive(Debug, Clone)]
pub(crate) struct Pattern(Alternatives);

type Alternatives = Vec<Vec<Term>>;

#[derive(Debug, Clone)]
struct Term {
    atom: Atom,
    optional: bool,
    repeated: bool,
}

#[derive(Debug, Clone)]
enum Atom {
    Character(char),
    Any,
    Set { items: Vec<SetItem>, negated: bool },
    Group(Alternatives),
}

#[derive(Debug, Clone)]
enum SetItem {
    Range(char, char),
    Escape(char),
}

const MAX_GROUP_NESTING: usize = 32;

impl Pattern {
    /// `None` for syntax outside the subset.
    pub(crate) fn parse(source: &str) -> Option<Self> {
        let source = source.trim();
        let source = source.strip_prefix('^').unwrap_or(source);
        let source = match source.strip_suffix('$') {
            Some(rest) if !rest.ends_with('\\') => rest,
            _ => source,
        };
        if source.is_empty() {
            return None;
        }
        let mut characters = source.chars().peekable();
        let alternatives = parse_alternatives(&mut characters, 0)?;
        characters.next().is_none().then_some(Self(alternatives))
    }

    /// Whether the pattern matches the whole `name`.
    pub(crate) fn matches(&self, name: &str) -> bool {
        let name = name.chars().collect::<Vec<_>>();
        alternatives_ends(&self.0, &name, 0).contains(&name.len())
    }
}

type Characters<'a> = std::iter::Peekable<std::str::Chars<'a>>;

fn parse_alternatives(characters: &mut Characters<'_>, nesting: usize) -> Option<Alternatives> {
    if nesting > MAX_GROUP_NESTING {
        return None;
    }
    let mut alternatives = vec![Vec::new()];
    while let Some(&character) = characters.peek() {
        if character == ')' {
            break;
        }
        characters.next();
        let atom = match character {
            '|' => {
                alternatives.push(Vec::new());
                continue;
            }
            '(' => {
                if characters.peek() == Some(&'?') {
                    characters.next();
                    if characters.next() != Some(':') {
                        return None;
                    }
                }
                let group = parse_alternatives(characters, nesting + 1)?;
                if characters.next() != Some(')') {
                    return None;
                }
                Atom::Group(group)
            }
            '[' => parse_set(characters)?,
            '\\' => parse_escape(characters.next()?)?,
            '.' => Atom::Any,
            '?' | '*' | '+' | '{' | '^' | '$' => return None,
            character => Atom::Character(character),
        };
        let (optional, repeated) = match characters.peek() {
            Some('?') => (true, false),
            Some('*') => (true, true),
            Some('+') => (false, true),
            Some('{') => return None,
            _ => (false, false),
        };
        if optional || repeated {
            characters.next();
            // A lazy quantifier reaches the same ends.
            if characters.peek() == Some(&'?') {
                characters.next();
            }
        }
        alternatives.last_mut()?.push(Term {
            atom,
            optional,
            repeated,
        });
    }
    Some(alternatives)
}

fn parse_escape(character: char) -> Option<Atom> {
    match character {
        'w' | 'W' | 'd' | 'D' | 's' | 'S' => Some(Atom::Set {
            items: vec![SetItem::Escape(character)],
            negated: false,
        }),
        character if character.is_ascii_alphanumeric() => None,
        character => Some(Atom::Character(character)),
    }
}

fn parse_set(characters: &mut Characters<'_>) -> Option<Atom> {
    let negated = characters.peek() == Some(&'^');
    if negated {
        characters.next();
    }
    let mut items = Vec::new();
    loop {
        let start = match characters.next()? {
            ']' => return Some(Atom::Set { items, negated }),
            '\\' => match characters.next()? {
                escape @ ('w' | 'W' | 'd' | 'D' | 's' | 'S') => {
                    items.push(SetItem::Escape(escape));
                    continue;
                }
                character if character.is_ascii_alphanumeric() => return None,
                character => character,
            },
            character => character,
        };
        let mut ahead = characters.clone();
        if ahead.next() == Some('-') && ahead.peek().is_some_and(|character| *character != ']') {
            characters.next();
            let end = match characters.next()? {
                '\\' => characters.next()?,
                character => character,
            };
            items.push(SetItem::Range(start, end));
        } else {
            items.push(SetItem::Range(start, start));
        }
    }
}

fn alternatives_ends(alternatives: &Alternatives, name: &[char], start: usize) -> BTreeSet<usize> {
    alternatives
        .iter()
        .flat_map(|terms| {
            terms.iter().fold(BTreeSet::from([start]), |starts, term| {
                term_ends(term, name, starts)
            })
        })
        .collect()
}

fn term_ends(term: &Term, name: &[char], starts: BTreeSet<usize>) -> BTreeSet<usize> {
    let step = |starts: &BTreeSet<usize>| {
        starts
            .iter()
            .flat_map(|&start| match &term.atom {
                Atom::Group(alternatives) => alternatives_ends(alternatives, name, start),
                atom => name
                    .get(start)
                    .filter(|character| atom_matches(atom, **character))
                    .map(|_| start + 1)
                    .into_iter()
                    .collect(),
            })
            .collect::<BTreeSet<_>>()
    };
    let mut ends = step(&starts);
    if term.repeated {
        let mut added = ends.clone();
        while !added.is_empty() {
            added = step(&added).difference(&ends).copied().collect();
            ends.extend(&added);
        }
    }
    if term.optional {
        ends.extend(starts);
    }
    ends
}

fn atom_matches(atom: &Atom, character: char) -> bool {
    match atom {
        Atom::Character(expected) => expected.eq_ignore_ascii_case(&character),
        Atom::Any => true,
        Atom::Set { items, negated } => {
            items.iter().any(|item| match item {
                SetItem::Range(start, end) => [
                    character.to_ascii_lowercase(),
                    character.to_ascii_uppercase(),
                ]
                .iter()
                .any(|character| (start..=end).contains(&character)),
                SetItem::Escape(escape) => {
                    let matches = match escape.to_ascii_lowercase() {
                        'w' => character.is_ascii_alphanumeric() || character == '_',
                        'd' => character.is_ascii_digit(),
                        _ => character.is_whitespace(),
                    };
                    matches != escape.is_ascii_uppercase()
                }
            }) != *negated
        }
        Atom::Group(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use super::Pattern;

    #[test]
    fn matches_the_shipped_function_patterns() {
        for (pattern, matched, rejected) in [
            ("clsx", vec!["clsx", "CLSX"], vec!["myclsx", "clsx2", ""]),
            (
                r"styled(?:\s+)?(?:\.\w+)?",
                vec!["styled", "styled.button"],
                vec!["styled.", "styled.button.attrs"],
            ),
            (
                r"classList(?:\s+)?\.(?:add|remove|toggle|replace)",
                vec!["classlist.add", "classList.replace"],
                vec!["classList", "classList.contains"],
            ),
            (r"^tw(?:\.\w+)*$", vec!["tw", "tw.a.b"], vec!["tw."]),
            (r"[a-c_]+x?", vec!["abc_x", "a"], vec!["d", "ax2"]),
            (r"[^\d]+", vec!["abc"], vec!["a1"]),
            (
                r"(?:a*)*b",
                vec!["aaab"],
                vec!["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaac"],
            ),
        ] {
            let parsed = Pattern::parse(pattern).unwrap();
            for name in matched {
                assert!(parsed.matches(name), "{pattern} {name}");
            }
            for name in rejected {
                assert!(!parsed.matches(name), "{pattern} {name}");
            }
        }
        for pattern in [
            "", "(", "a)", "(?=a)", r"\bclsx", "a{2}", "*", "[a", r"(a)\1",
        ] {
            assert!(Pattern::parse(pattern).is_none(), "{pattern}");
        }
    }
}
