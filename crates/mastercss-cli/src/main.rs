#![forbid(unsafe_code)]

use mastercss_engine::EngineSession;
use mastercss_project::{collect_project_files, load_project_manifest};
use mastercss_scanner::{ScannerSession, extract_source_candidates};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashSet;
use std::env;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

const DEFAULT_OUTPUT: &str = "master.css";
const DEFAULT_MANIFEST: &str = include_str!("../../../packages/preset/src/default-manifest.json");
const SELF_TEST_MANIFEST: &str = r#"{"version":6,"languageVersion":18,"utilities":[{"kind":"static","name":"block","body":[{"type":"declaration","property":"display","value":[{"type":"text","value":"block"}]}]}]}"#;
const SOURCE_EXTENSIONS: &[&str] = &[
    "html", "htm", "js", "mjs", "jsx", "cjs", "ts", "tsx", "mts", "cts", "svelte", "astro", "vue",
    "md", "mdx", "pug", "php",
];

#[derive(Debug)]
struct CliError {
    code: &'static str,
    message: String,
}

impl CliError {
    fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

#[derive(Debug)]
struct ScanArgs {
    source_patterns: Vec<String>,
    output: PathBuf,
    export: bool,
    verbose: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SelfTest<'a> {
    version: u32,
    binary: mastercss_schema::BindingInfo<'a>,
    css: String,
}

fn binary_info() -> mastercss_schema::BindingInfo<'static> {
    mastercss_schema::BindingInfo::new(
        env!("CARGO_PKG_VERSION"),
        env!("MASTER_CSS_TARGET"),
        "cli",
        &["cli", "engine", "project", "scanner", "source"],
    )
}

fn print_json(value: &impl Serialize) -> Result<(), CliError> {
    write_stdout(
        &serde_json::to_string(value)
            .map_err(|error| CliError::new("CLI_SERIALIZATION_FAILED", error.to_string()))?,
    )
}

fn self_test() -> Result<(), CliError> {
    let mut engine = EngineSession::create(SELF_TEST_MANIFEST)
        .map_err(|error| CliError::new("CLI_SELF_TEST_FAILED", error.to_string()))?;
    engine
        .ensure_class_rules(["block"])
        .map_err(|error| CliError::new("CLI_SELF_TEST_FAILED", error.to_string()))?;
    let css = engine.css_text();
    if css != "@layer utilities{.block{display:block}}" {
        return Err(CliError::new(
            "CLI_SELF_TEST_FAILED",
            format!("Unexpected self-test CSS: {css}"),
        ));
    }
    print_json(&SelfTest {
        version: 1,
        binary: binary_info(),
        css,
    })
}

fn print_help() -> Result<(), CliError> {
    write_stdout(&format!(
        "mcss {}\n\nUsage: mcss [OPTIONS] [source paths...]\n\nOptions:\n  -o, --output <path>  Specify the CSS output path [default: master.css]\n      --no-export      Print only CSS results\n  -v, --verbose <N>   Verbose logging level [default: 1]\n      --binding-info  Print native ABI and schema versions\n      --self-test     Run an engine/load smoke test\n  -V, --version       Print version\n  -h, --help          Print help\n\nCommands kept in the Node host during migration:\n  lint, inspect, --watch",
        env!("CARGO_PKG_VERSION")
    ))
}

fn parse_scan_args(args: &[String]) -> Result<ScanArgs, CliError> {
    let mut source_patterns = Vec::new();
    let mut output = PathBuf::from(DEFAULT_OUTPUT);
    let mut export = true;
    let mut verbose = 1;
    // `--output=site.css` is `--output site.css`.
    let args = args
        .iter()
        .flat_map(|arg| match arg.split_once('=') {
            Some((name @ ("--output" | "--verbose" | "--binding"), value)) => {
                vec![name.to_owned(), value.to_owned()]
            }
            _ => vec![arg.clone()],
        })
        .collect::<Vec<_>>();
    let mut index = 0;
    while index < args.len() {
        match args[index].as_str() {
            "-o" | "--output" => {
                index += 1;
                let Some(value) = args.get(index) else {
                    return Err(CliError::new(
                        "CLI_INVALID_ARGUMENT",
                        "--output requires a path.",
                    ));
                };
                output = PathBuf::from(value);
            }
            "--no-export" => export = false,
            "-v" | "--verbose" => {
                index += 1;
                let Some(value) = args.get(index) else {
                    return Err(CliError::new(
                        "CLI_INVALID_ARGUMENT",
                        "--verbose requires a numeric level.",
                    ));
                };
                verbose = value.parse().map_err(|_| {
                    CliError::new("CLI_INVALID_ARGUMENT", "--verbose must be a number.")
                })?;
            }
            "--binding" => {
                index += 1;
                let Some(value) = args.get(index) else {
                    return Err(CliError::new(
                        "CLI_INVALID_ARGUMENT",
                        "--binding requires auto or native.",
                    ));
                };
                if value != "auto" && value != "native" {
                    return Err(CliError::new(
                        "CLI_INVALID_ARGUMENT",
                        "The native mcss executable accepts only auto or native bindings.",
                    ));
                }
            }
            "-w" | "--watch" | "lint" | "inspect" => {
                return Err(CliError::new(
                    "CLI_COMMAND_UNAVAILABLE",
                    "This command remains in the @master/css-cli Node host during migration.",
                ));
            }
            value if value.starts_with('-') => {
                return Err(CliError::new(
                    "CLI_INVALID_ARGUMENT",
                    format!("Unknown option: {value}"),
                ));
            }
            value => source_patterns.push(value.to_owned()),
        }
        index += 1;
    }
    Ok(ScanArgs {
        source_patterns,
        output,
        export,
        verbose,
    })
}

/// Expand `{a,b}` alternatives, which may nest.
fn expand_braces(pattern: &str) -> Vec<String> {
    let Some(open) = pattern.find('{') else {
        return vec![pattern.to_owned()];
    };
    let mut depth = 0;
    let mut choices = Vec::new();
    let mut start = open + 1;
    let mut close = None;
    for (index, character) in pattern
        .char_indices()
        .skip_while(|(index, _)| *index < open)
    {
        match character {
            '{' => depth += 1,
            ',' if depth == 1 => {
                choices.push(&pattern[start..index]);
                start = index + 1;
            }
            '}' => {
                depth -= 1;
                if depth == 0 {
                    choices.push(&pattern[start..index]);
                    close = Some(index);
                    break;
                }
            }
            _ => {}
        }
    }
    let Some(close) = close else {
        return vec![pattern.to_owned()];
    };
    choices
        .into_iter()
        .flat_map(|choice| {
            expand_braces(&format!(
                "{}{}{}",
                &pattern[..open],
                choice,
                &pattern[close + 1..]
            ))
        })
        .collect()
}

/// Match a project-relative path. `**` spans directories only as a whole
/// segment, so `**/page.html` does not select `homepage.html`.
fn glob_matches(pattern: &str, path: &str) -> bool {
    fn segment_matches(pattern: &[char], name: &[char]) -> bool {
        match pattern.split_first() {
            None => name.is_empty(),
            Some(('*', rest)) => (0..=name.len()).any(|skip| segment_matches(rest, &name[skip..])),
            Some((expected, rest)) => name.split_first().is_some_and(|(character, name)| {
                (*expected == '?' || expected == character) && segment_matches(rest, name)
            }),
        }
    }
    fn matches(pattern: &[&str], path: &[&str]) -> bool {
        match pattern.split_first() {
            None => path.is_empty(),
            Some((&"**", rest)) => (0..=path.len()).any(|skip| matches(rest, &path[skip..])),
            Some((segment, rest)) => path.split_first().is_some_and(|(name, path)| {
                segment_matches(
                    &segment.chars().collect::<Vec<_>>(),
                    &name.chars().collect::<Vec<_>>(),
                ) && matches(rest, path)
            }),
        }
    }
    matches(
        &pattern.split('/').collect::<Vec<_>>(),
        &path.split('/').collect::<Vec<_>>(),
    )
}

/// Write to standard output. A reader such as `head` may close the pipe early.
fn write_stdout(text: &str) -> Result<(), CliError> {
    match writeln!(std::io::stdout().lock(), "{text}") {
        Err(error) if error.kind() != std::io::ErrorKind::BrokenPipe => {
            Err(CliError::new("CLI_OUTPUT_FAILED", error.to_string()))
        }
        _ => Ok(()),
    }
}

fn normalize_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn resolve_source_files(cwd: &Path, patterns: &[String]) -> Vec<PathBuf> {
    let extensions = SOURCE_EXTENSIONS.iter().copied().collect::<HashSet<_>>();
    let all_files = collect_project_files(cwd, &extensions);
    if patterns.is_empty() {
        return all_files;
    }
    let expanded_patterns = patterns
        .iter()
        .flat_map(|pattern| expand_braces(&pattern.replace('\\', "/")))
        .map(|pattern| pattern.trim_start_matches("./").to_owned())
        .collect::<Vec<_>>();
    let mut files = Vec::new();
    // A name may itself hold braces, as `routes/{id}.html`.
    for pattern in patterns.iter().chain(&expanded_patterns) {
        let direct = cwd.join(pattern.trim_start_matches("./"));
        if direct.is_file() {
            files.push(direct);
        }
    }
    for file in all_files {
        let relative = file.strip_prefix(cwd).unwrap_or(&file);
        let relative = normalize_path(relative);
        if expanded_patterns
            .iter()
            .any(|pattern| glob_matches(pattern, &relative))
        {
            files.push(file);
        }
    }
    files.sort();
    files.dedup();
    files
}

fn run_scan(args: ScanArgs) -> Result<(), CliError> {
    let cwd = env::current_dir()
        .map_err(|error| CliError::new("CLI_PROJECT_IO_FAILED", error.to_string()))?;
    let base_manifest: Value = serde_json::from_str(DEFAULT_MANIFEST)
        .map_err(|error| CliError::new("CLI_MANIFEST_INVALID", error.to_string()))?;
    let project = load_project_manifest(&cwd, base_manifest)
        .map_err(|error| CliError::new("CLI_PROJECT_LOAD_FAILED", error.to_string()))?;
    let manifest_json = serde_json::to_string(&project.manifest)
        .map_err(|error| CliError::new("CLI_SERIALIZATION_FAILED", error.to_string()))?;
    let mut scanner = ScannerSession::create(&manifest_json)
        .map_err(|error| CliError::new("CLI_SCANNER_FAILED", error.to_string()))?;
    scanner.register_native_classes("project-stylesheets", &project.native_class_names);
    let mut source_files = resolve_source_files(&cwd, &args.source_patterns);
    source_files.extend(project.source_plan.files.iter().map(PathBuf::from));
    source_files.sort();
    source_files.dedup();
    for file in &source_files {
        let content = fs::read_to_string(file).map_err(|error| {
            CliError::new(
                "CLI_PROJECT_IO_FAILED",
                format!("Cannot read {}: {error}", file.display()),
            )
        })?;
        let source = normalize_path(file);
        let candidates = extract_source_candidates(&source, &content)
            .map_err(|error| CliError::new("SOURCE_PARSE_ERROR", error.to_string()))?;
        scanner
            .scan_candidates(
                &source,
                &content,
                candidates,
                &project.extraction_policy.blocklist,
                &mastercss_scanner::ScannerSourceOptions::default(),
            )
            .map_err(|error| CliError::new("CLI_SCANNER_FAILED", error.to_string()))?;
    }
    if !project.extraction_policy.safelist.is_empty() {
        scanner
            .ensure_classes(&project.extraction_policy.safelist)
            .map_err(|error| CliError::new("CLI_SCANNER_FAILED", error.to_string()))?;
    }
    let generated_css = scanner
        .state()
        .map_err(|error| CliError::new("CLI_SCANNER_FAILED", error.to_string()))?
        .engine
        .text;
    let css = [project.css, generated_css]
        .into_iter()
        .filter(|value| !value.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n");

    if args.export {
        let output = if args.output.is_absolute() {
            args.output
        } else {
            cwd.join(args.output)
        };
        if let Some(parent) = output.parent() {
            fs::create_dir_all(parent).map_err(|error| {
                CliError::new(
                    "CLI_PROJECT_IO_FAILED",
                    format!("Cannot create {}: {error}", parent.display()),
                )
            })?;
        }
        fs::write(&output, &css).map_err(|error| {
            CliError::new(
                "CLI_PROJECT_IO_FAILED",
                format!("Cannot write {}: {error}", output.display()),
            )
        })?;
        if args.verbose > 0 {
            eprintln!("{} exported {} B", output.display(), css.len());
        }
    } else {
        write_stdout(&css)?;
    }
    Ok(())
}

fn run() -> Result<(), CliError> {
    let args = env::args().skip(1).collect::<Vec<_>>();
    match args.as_slice() {
        [flag] if flag == "--help" || flag == "-h" => print_help(),
        [flag] if flag == "--version" || flag == "-V" => {
            write_stdout(concat!("mcss ", env!("CARGO_PKG_VERSION")))
        }
        [flag] if flag == "--binding-info" => print_json(&binary_info()),
        [flag] if flag == "--self-test" => self_test(),
        _ => run_scan(parse_scan_args(&args)?),
    }
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!(
                "{}",
                serde_json::json!({
                    "code": error.code,
                    "message": error.message
                })
            );
            ExitCode::from(2)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn self_test_engine_contract_is_stable() {
        let mut engine = EngineSession::create(SELF_TEST_MANIFEST).unwrap();
        engine.ensure_class_rules(["block"]).unwrap();
        assert_eq!(engine.css_text(), "@layer utilities{.block{display:block}}");
    }

    #[test]
    fn matches_cross_platform_glob_patterns() {
        assert!(!glob_matches("src/**/*.{ts,tsx}", "src/a/b.tsx"));
        assert!(
            expand_braces("src/**/*.{ts,tsx}")
                .iter()
                .any(|pattern| glob_matches(pattern, "src/a/b.tsx"))
        );
        assert!(!glob_matches("src/**/*.ts", "test/a.ts"));
        assert!(glob_matches("**/page.html", "page.html"));
        assert!(glob_matches("**/page.html", "src/a/page.html"));
        assert!(!glob_matches("**/page.html", "src/homepage.html"));
        assert!(!glob_matches("src/*.html", "src/a/page.html"));
    }

    #[test]
    fn expands_nested_braces() {
        assert_eq!(
            expand_braces("{a,b/{c,d}}.{ts,tsx}"),
            ["a.ts", "a.tsx", "b/c.ts", "b/c.tsx", "b/d.ts", "b/d.tsx"]
        );
        assert_eq!(expand_braces("a/{b"), ["a/{b"]);
    }
}
