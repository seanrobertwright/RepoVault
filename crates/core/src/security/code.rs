//! The checks that read the downloaded code: lifecycle hooks and committed programs,
//! supply-chain risks, and custom rules. Each finds what the TypeScript scanner of the
//! same name found.

use std::{fs, io, io::Read, path::Path, sync::LazyLock};

use regex::{Match, Regex};
use serde_json::Value;

use super::{
    checks::{Check, Finding, Severity},
    javascript::{as_javascript_text, code_snippet, is_truthy, js, line_number},
    scanners::{read_text, walk_files},
};

/// The npm scripts that run by themselves, as during `npm install`.
const LIFECYCLE_HOOKS: [&str; 5] = [
    "postinstall",
    "preinstall",
    "prebuild",
    "postbuild",
    "prepare",
];

pub(super) fn executables(folder: &Path) -> io::Result<Vec<Finding>> {
    let mut findings = Vec::new();
    for (path, file) in walk_files(folder)? {
        let name = file.rsplit('/').next().unwrap_or(&file);
        if name == "package.json" {
            findings.extend(lifecycle_hooks(&path, &file));
        }
        if !name.contains('.') && is_program(&path) {
            findings.push(
                Finding::new(
                    Check::Executables,
                    Severity::Medium,
                    format!("Binary executable found: {file}"),
                )
                .in_file(&file)
                .fix(
                    "Review why a compiled binary is committed. Consider building from \
                     source instead.",
                ),
            );
        }
    }
    Ok(findings)
}

/// The hooks that a package.json runs by itself. One that can't be read or used, or that
/// is `null`, has none.
fn lifecycle_hooks(path: &Path, file: &str) -> Vec<Finding> {
    let Ok(bytes) = fs::read(path) else {
        return Vec::new();
    };
    let content = String::from_utf8_lossy(&bytes);
    let Ok(Value::Object(package)) = serde_json::from_str::<Value>(&content) else {
        return Vec::new();
    };
    let Some(Value::Object(scripts)) = package.get("scripts") else {
        return Vec::new();
    };
    LIFECYCLE_HOOKS
        .into_iter()
        .filter_map(|hook| {
            let script = scripts.get(hook).filter(|script| is_truthy(script))?;
            let quoted = format!("\"{hook}\"");
            let finding = Finding::new(
                Check::Executables,
                Severity::High,
                format!(
                    "Lifecycle hook \"{hook}\" found in {file}: {}",
                    as_javascript_text(script)
                ),
            )
            .in_file(file);
            // The first line that names the hook, which needn't be the script's own.
            let finding = match content.split('\n').position(|line| line.contains(&quoted)) {
                Some(index) => finding.on_line(index + 1),
                None => finding,
            };
            Some(finding.fix(format!(
                "Review the \"{hook}\" script. Lifecycle hooks execute automatically during npm \
                 install and can run arbitrary code."
            )))
        })
        .collect()
}

/// Whether a file starts as a Linux (ELF) or Windows (PE) program does.
fn is_program(path: &Path) -> bool {
    let mut start = [0u8; 4];
    let Ok(mut opened) = fs::File::open(path) else {
        return false;
    };
    let mut read = 0;
    while read < start.len() {
        match opened.read(&mut start[read..]) {
            Ok(0) => break,
            Ok(count) => read += count,
            Err(_) => return false,
        }
    }
    start == [0x7f, b'E', b'L', b'F'] || start[..2] == *b"MZ"
}

static SUPPLY_CHAIN: [Rule; 7] = [
    Rule {
        regex: LazyLock::new(|| js(r"curl\s+[^\n]*\|\s*(bash|sh|zsh)", false)),
        label: "curl piped to shell",
        severity: Severity::Critical,
        remediation: "Download scripts to a file first, inspect them, then execute. Never pipe \
                      untrusted URLs directly to a shell.",
    },
    Rule {
        regex: LazyLock::new(|| js(r"wget\s+[^\n]*\|\s*(bash|sh|zsh)", false)),
        label: "wget piped to shell",
        severity: Severity::Critical,
        remediation: "Download scripts to a file first, inspect them, then execute.",
    },
    Rule {
        regex: LazyLock::new(|| js(r"\beval\s*\(", false)),
        label: "eval() usage — potential code injection",
        severity: Severity::High,
        remediation: "Avoid eval(). Use safer alternatives like JSON.parse() or Function \
                      constructors with validated input.",
    },
    Rule {
        regex: LazyLock::new(|| js(r"\bexec\s*\(", false)),
        label: "exec() usage — potential command injection",
        severity: Severity::High,
        remediation: "Use execFile() with argument arrays instead of exec() with string \
                      interpolation.",
    },
    Rule {
        regex: LazyLock::new(|| js(r"\bFunction\s*\(", false)),
        label: "Function() constructor — dynamic code execution",
        severity: Severity::High,
        remediation: "Avoid dynamic code construction. Use static imports or validated \
                      configuration.",
    },
    Rule {
        regex: LazyLock::new(|| js("base64_decode", false)),
        label: "base64_decode obfuscation signal",
        severity: Severity::Medium,
        remediation: "Review whether base64 decoding is hiding malicious payloads. Ensure \
                      decoded content is validated.",
    },
    Rule {
        regex: LazyLock::new(|| js("fromCharCode", false)),
        label: "fromCharCode obfuscation signal",
        severity: Severity::Medium,
        remediation: "String.fromCharCode can be used to obfuscate malicious code. Review the \
                      surrounding context.",
    },
];

pub(super) fn supply_chain(folder: &Path) -> io::Result<Vec<Finding>> {
    let mut findings = Vec::new();
    for (path, file) in walk_files(folder)? {
        if let Some(content) = read_text(&path) {
            findings.extend(find_rules(
                Check::SupplyChain,
                &SUPPLY_CHAIN,
                &content,
                &file,
            ));
        }
    }
    Ok(findings)
}

/// A pattern of a check that reads code, and what a match of it means.
struct Rule {
    regex: LazyLock<Regex>,
    label: &'static str,
    severity: Severity,
    remediation: &'static str,
}

const XSS_FIX: &str =
    "Sanitize user input before inserting into the DOM. Use textContent or a sanitization library.";
const SQL_FIX: &str =
    "Use parameterized queries or an ORM instead of string concatenation for SQL.";
const SQL_LABEL: &str = "SQL string concatenation — potential injection";

static CUSTOM_RULES: [Rule; 7] = [
    Rule {
        regex: LazyLock::new(|| js(r"\.innerHTML\s*=", false)),
        label: "innerHTML assignment — potential XSS",
        severity: Severity::High,
        remediation: XSS_FIX,
    },
    Rule {
        regex: LazyLock::new(|| js("dangerouslySetInnerHTML", false)),
        label: "dangerouslySetInnerHTML usage — potential XSS",
        severity: Severity::High,
        remediation: XSS_FIX,
    },
    Rule {
        regex: LazyLock::new(|| js(r"document\.write\s*\(", false)),
        label: "document.write() — potential XSS",
        severity: Severity::High,
        remediation: XSS_FIX,
    },
    Rule {
        regex: LazyLock::new(|| js(r#"["']SELECT\s.*FROM\s.*["']\s*\+"#, true)),
        label: SQL_LABEL,
        severity: Severity::High,
        remediation: SQL_FIX,
    },
    Rule {
        regex: LazyLock::new(|| js(r#"["']INSERT\s+INTO\s.*["']\s*\+"#, true)),
        label: SQL_LABEL,
        severity: Severity::High,
        remediation: SQL_FIX,
    },
    Rule {
        regex: LazyLock::new(|| js(r#"["']UPDATE\s.*SET\s.*["']\s*\+"#, true)),
        label: SQL_LABEL,
        severity: Severity::High,
        remediation: SQL_FIX,
    },
    Rule {
        regex: LazyLock::new(|| js(r#"["']DELETE\s+FROM\s.*["']\s*\+"#, true)),
        label: SQL_LABEL,
        severity: Severity::High,
        remediation: SQL_FIX,
    },
];

/// A quoted `http://` address. The TypeScript pattern left out local addresses with a
/// look-ahead, which [`plain_http`] does by hand.
static HTTP: LazyLock<Regex> = LazyLock::new(|| js(r#"["']http://[^"'\s]+["']"#, false));
/// Where an `http://` address is local, so it isn't reported.
const LOCAL: [&str; 3] = ["localhost", "127.0.0.1", "0.0.0.0"];

/// The quoted `http://` addresses in `content` that aren't local. A match that is left
/// out lets the search go on from the character after its start, as a look-ahead that
/// fails would.
fn plain_http(content: &str) -> Vec<Match<'_>> {
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(candidate) = HTTP.find_at(content, from) {
        let address = &content[candidate.start() + 1 + "http://".len()..];
        if LOCAL.iter().any(|local| address.starts_with(local)) {
            from = candidate.start() + 1;
        } else {
            found.push(candidate);
            from = candidate.end();
        }
    }
    found
}

/// A finding of `check` for a match at `index` of the file's `content`.
fn at_match(
    check: Check,
    severity: Severity,
    message: String,
    file: &str,
    content: &str,
    index: usize,
) -> Finding {
    let line = line_number(content, index);
    Finding::new(check, severity, message)
        .in_file(file)
        .at_line(line, code_snippet(content, line))
}

/// Each match of each rule in the files below `folder`.
fn find_rules(check: Check, rules: &[Rule], content: &str, file: &str) -> Vec<Finding> {
    rules
        .iter()
        .flat_map(|rule| {
            rule.regex.find_iter(content).map(|found| {
                at_match(
                    check,
                    rule.severity,
                    format!("{} in {file}", rule.label),
                    file,
                    content,
                    found.start(),
                )
                .fix(rule.remediation)
            })
        })
        .collect()
}

pub(super) fn custom_rules(folder: &Path) -> io::Result<Vec<Finding>> {
    let mut findings = Vec::new();
    for (path, file) in walk_files(folder)? {
        let Some(content) = read_text(&path) else {
            continue;
        };
        findings.extend(find_rules(
            Check::CustomRules,
            &CUSTOM_RULES,
            &content,
            &file,
        ));
        for found in plain_http(&content) {
            findings.push(
                at_match(
                    Check::CustomRules,
                    Severity::Low,
                    format!("Hardcoded http:// URL in {file}: {}", found.as_str()),
                    &file,
                    &content,
                    found.start(),
                )
                .fix("Use https:// instead of http:// to prevent man-in-the-middle attacks."),
            );
        }
    }
    Ok(findings)
}
