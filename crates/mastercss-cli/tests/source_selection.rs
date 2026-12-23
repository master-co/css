use std::fs;
use std::path::PathBuf;
use std::process::{Command, Stdio};

struct Scratch(PathBuf);
impl Scratch {
    fn new(name: &str) -> Self {
        let root =
            std::env::temp_dir().join(format!("master-css-cli-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("src")).unwrap();
        Self(root)
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn selects_the_same_sources_as_the_node_cli() {
    let root = Scratch::new("globs");
    fs::write(root.0.join("src/page.html"), r#"<p class="(top:1px)">"#).unwrap();
    fs::write(root.0.join("src/homepage.html"), r#"<p class="(top:2px)">"#).unwrap();
    for (pattern, selected) in [
        ("**/page.html", [true, false]),
        ("./src/*.html", [true, true]),
        ("./src/page.html", [true, false]),
        ("src/{home{page,pages},index}.html", [false, true]),
    ] {
        let result = Command::new(env!("CARGO_BIN_EXE_mcss"))
            .args(["--no-export", pattern])
            .current_dir(&root.0)
            .output()
            .unwrap();
        let css = String::from_utf8(result.stdout).unwrap();
        assert_eq!(
            [css.contains("{top:1px}"), css.contains("{top:2px}")],
            selected,
            "{pattern}: {css}"
        );
    }
}

#[test]
fn takes_an_option_value_after_an_equals_sign() {
    let root = Scratch::new("options");
    fs::write(root.0.join("src/page.html"), r#"<p class="(top:1px)">"#).unwrap();
    let result = Command::new(env!("CARGO_BIN_EXE_mcss"))
        .args(["--output=dist/site.css", "--verbose=0"])
        .current_dir(&root.0)
        .output()
        .unwrap();
    assert!(
        result.status.success(),
        "{}",
        String::from_utf8_lossy(&result.stderr)
    );
    let css = fs::read_to_string(root.0.join("dist/site.css")).unwrap();
    assert!(css.contains("{top:1px}"), "{css}");
}

#[test]
fn a_closed_standard_output_is_not_a_failure() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_mcss"))
        .arg("--self-test")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    drop(child.stdout.take());
    let result = child.wait_with_output().unwrap();
    assert!(
        result.status.success(),
        "{}",
        String::from_utf8_lossy(&result.stderr)
    );
}
