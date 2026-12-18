//! The checks that read the downloaded files: secrets, licence and dependency health.
//! Each finds what the TypeScript scanner of the same name found, with paths written
//! with `/`, as on Linux, where Next.js ran.

use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::LazyLock,
};

use regex::Regex;
use serde::de::{Deserialize, Deserializer, MapAccess, SeqAccess, Visitor};

use super::checks::{Check, Finding, Severity};

/// Runs a check that reads files on `folder`.
pub fn scan_folder(check: Check, folder: &Path) -> io::Result<Vec<Finding>> {
    match check {
        Check::Secrets => secrets(folder),
        Check::License => license(folder),
        Check::DependencyHealth => dependency_health(folder),
        other => Err(io::Error::other(format!(
            "the {other} check doesn't run on the downloaded files in this version"
        ))),
    }
}

/// White space as JavaScript's `\s` has it.
const SPACE: &str = r"[\t\n\x0B\x0C\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]";
/// Any character but a line end, as JavaScript's `.` has it.
const NOT_LINE_END: &str = r"[^\n\r\x{2028}\x{2029}]";

fn regex(pattern: &str) -> Regex {
    let pattern = pattern
        .replace(r"\s", SPACE)
        .replace("(.*)", &format!("{NOT_LINE_END}*"));
    Regex::new(&pattern).expect("the pattern is valid")
}

struct Pattern {
    regex: LazyLock<Regex>,
    label: &'static str,
    severity: Severity,
}

/// Cloud credentials, looked for in env files.
static ENV_PATTERNS: [Pattern; 3] = [
    Pattern {
        regex: LazyLock::new(|| regex(r"AKIA[A-Z0-9]{16}")),
        label: "AWS access key",
        severity: Severity::Critical,
    },
    Pattern {
        regex: LazyLock::new(|| regex(r"AIza[A-Za-z0-9_\\\-]{35}")),
        label: "GCP API key",
        severity: Severity::Critical,
    },
    Pattern {
        regex: LazyLock::new(|| regex(r"AccountKey=[A-Za-z0-9+/=]{40,}")),
        label: "Azure account key",
        severity: Severity::Critical,
    },
];

/// Credentials, looked for in every other file.
static SOURCE_PATTERNS: [Pattern; 4] = [
    Pattern {
        regex: LazyLock::new(|| regex(r"-----BEGIN\s+(RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----")),
        label: "Private key",
        severity: Severity::Critical,
    },
    Pattern {
        regex: LazyLock::new(|| {
            regex(
                r#"(?i)(api[_-]?key|secret[_-]?key|password|token|private[_-]?key)\s*[:=]\s*["'][^"']{8,}["']"#,
            )
        }),
        label: "API key/secret/token",
        severity: Severity::High,
    },
    Pattern {
        regex: LazyLock::new(|| regex(r"sk_(live|test)_[A-Za-z0-9]{20,}")),
        label: "Stripe secret key",
        severity: Severity::Critical,
    },
    Pattern {
        regex: LazyLock::new(|| regex(r"ghp_[A-Za-z0-9]{36}")),
        label: "GitHub personal access token",
        severity: Severity::Critical,
    },
];

static ENV_SECRETS: LazyLock<Regex> =
    LazyLock::new(|| regex(r"(?i)(?:password|secret|key|token)\s*="));

/// The deepest folder looked in, below the repo's own.
const MAX_DEPTH: usize = 10;
/// A path with any of these in it isn't looked at, nor anything below it.
const IGNORED: [&str; 5] = ["node_modules", ".git", "vendor", "dist", "build"];
/// A larger file isn't read.
const MAX_TEXT_FILE: u64 = 1_000_000;

/// The files below `folder`, with their paths relative to it, written with `/`. Links
/// are left out.
fn walk_files(folder: &Path) -> io::Result<Vec<(PathBuf, String)>> {
    let mut files = Vec::new();
    walk(folder, "", 0, &mut files)?;
    Ok(files)
}

fn walk(
    folder: &Path,
    relative: &str,
    depth: usize,
    files: &mut Vec<(PathBuf, String)>,
) -> io::Result<()> {
    if depth > MAX_DEPTH {
        return Ok(());
    }
    for entry in sorted_entries(folder)? {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = if relative.is_empty() {
            name
        } else {
            format!("{relative}/{name}")
        };
        if IGNORED.iter().any(|ignored| path.contains(ignored)) {
            continue;
        }
        let kind = entry.file_type()?;
        if kind.is_dir() {
            walk(&entry.path(), &path, depth + 1, files)?;
        } else if kind.is_file() {
            files.push((entry.path(), path));
        }
    }
    Ok(())
}

fn sorted_entries(folder: &Path) -> io::Result<Vec<fs::DirEntry>> {
    let mut entries = fs::read_dir(folder)?.collect::<io::Result<Vec<_>>>()?;
    entries.sort_by_key(fs::DirEntry::file_name);
    Ok(entries)
}

/// The names in a folder.
fn names(folder: &Path) -> io::Result<Vec<String>> {
    Ok(sorted_entries(folder)?
        .iter()
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect())
}

/// A file's text, unless it is empty, larger than 1 MB or can't be read.
fn read_text(path: &Path) -> Option<String> {
    if fs::metadata(path).ok()?.len() > MAX_TEXT_FILE {
        return None;
    }
    let text = read_lossy(path).ok()?;
    (!text.is_empty()).then_some(text)
}

/// A file as UTF-8, with U+FFFD for bytes that aren't, as Node.js reads it.
fn read_lossy(path: &Path) -> io::Result<String> {
    Ok(String::from_utf8_lossy(&fs::read(path)?).into_owned())
}

/// The number, from 1, of the line that `index` is on.
fn line_number(content: &str, index: usize) -> usize {
    content[..index].matches('\n').count() + 1
}

/// The line and the ones either side of it, each with its number.
fn code_snippet(content: &str, line: usize) -> String {
    let lines: Vec<&str> = content.split('\n').collect();
    let start = line.saturating_sub(2);
    let end = lines.len().min(line + 1);
    lines[start..end]
        .iter()
        .enumerate()
        .map(|(index, text)| format!("{} │ {text}", start + index + 1))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Each match of the patterns in `content`, as a finding in `file`.
fn matches(
    content: &str,
    patterns: &[Pattern],
    message: impl Fn(&str) -> String,
    file: &str,
    remediation: &str,
) -> Vec<Finding> {
    patterns
        .iter()
        .flat_map(|pattern| {
            pattern.regex.find_iter(content).map(|found| {
                let line = line_number(content, found.start());
                Finding::new(Check::Secrets, pattern.severity, message(pattern.label))
                    .in_file(file)
                    .at_line(line, code_snippet(content, line))
                    .fix(remediation)
            })
        })
        .collect()
}

fn secrets(folder: &Path) -> io::Result<Vec<Finding>> {
    let mut findings = Vec::new();
    for (path, relative) in walk_files(folder)? {
        let name = relative.rsplit('/').next().unwrap_or(&relative);
        let Some(content) = read_text(&path) else {
            continue;
        };
        if name == ".env" || (name.starts_with(".env.") && !name.contains("example")) {
            findings.extend(matches(
                &content,
                &ENV_PATTERNS,
                |label| format!("{label} exposed in {relative}"),
                &relative,
                &format!(
                    "Remove credentials from {name}. Use a secrets manager or \
                     environment-specific configuration."
                ),
            ));
            if ENV_SECRETS.is_match(&content) {
                findings.push(
                    Finding::new(
                        Check::Secrets,
                        Severity::High,
                        format!("Environment file {relative} contains potential secrets"),
                    )
                    .in_file(&relative)
                    .fix(format!(
                        "Add {name} to .gitignore and use a secrets manager. Provide \
                         .env.example with placeholder values."
                    )),
                );
            }
            continue;
        }
        findings.extend(matches(
            &content,
            &SOURCE_PATTERNS,
            |label| format!("{label} found in {relative}"),
            &relative,
            "Move to environment variable or secrets manager. Never commit credentials to \
             source control.",
        ));
    }
    Ok(findings)
}

const LICENSE_FILES: [&str; 5] = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "COPYING"];

static LICENSE_TYPES: LazyLock<Vec<(Regex, &'static str)>> = LazyLock::new(|| {
    [
        (r"(?i)MIT License", "MIT"),
        (r"(?i)Apache License(.*)2\.0", "Apache-2.0"),
        (r"(?i)GNU GENERAL PUBLIC LICENSE(.*)Version 3", "GPL-3.0"),
        (r"(?i)GNU GENERAL PUBLIC LICENSE(.*)Version 2", "GPL-2.0"),
        (r"(?i)BSD 3-Clause", "BSD-3-Clause"),
        (r"(?i)BSD 2-Clause", "BSD-2-Clause"),
        (r"(?i)ISC License", "ISC"),
        (r"(?i)Mozilla Public License(.*)2\.0", "MPL-2.0"),
        (r"(?i)GNU AFFERO GENERAL PUBLIC", "AGPL-3.0"),
        (r"(?i)GNU LESSER GENERAL PUBLIC", "LGPL"),
    ]
    .into_iter()
    .map(|(pattern, name)| (regex(pattern), name))
    .collect()
});

fn license(folder: &Path) -> io::Result<Vec<Finding>> {
    let mut findings = Vec::new();
    let entries = names(folder)?;
    let license_file = entries.iter().find(|name| {
        LICENSE_FILES.contains(&name.to_uppercase().as_str())
            || LICENSE_FILES.contains(&name.as_str())
    });
    match license_file {
        Some(file) => {
            let content = read_lossy(&folder.join(file))?;
            let detected = LICENSE_TYPES
                .iter()
                .find(|(pattern, _)| pattern.is_match(&content));
            let message = match detected {
                Some((_, name)) => format!("{name} license detected in {file}"),
                None => {
                    format!("License file found ({file}) but type could not be determined")
                }
            };
            findings.push(Finding::new(Check::License, Severity::Info, message).in_file(file));
        }
        None => findings.push(
            Finding::new(
                Check::License,
                Severity::High,
                "No license file found in repository root",
            )
            .fix(
                "Add a LICENSE file. Without a license, the code is under exclusive \
                 copyright by default.",
            ),
        ),
    }
    if entries
        .iter()
        .any(|name| name.to_uppercase() == "SECURITY.MD")
    {
        findings.push(
            Finding::new(
                Check::License,
                Severity::Info,
                "SECURITY.md found — security policy is documented",
            )
            .in_file("SECURITY.md"),
        );
    }
    Ok(findings)
}

const LOCKFILES: [&str; 9] = [
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "Cargo.lock",
    "uv.lock",
    "poetry.lock",
    "go.sum",
    "Gemfile.lock",
    "Pipfile.lock",
];

fn dependency_health(folder: &Path) -> io::Result<Vec<Finding>> {
    let mut findings = Vec::new();
    let entries = names(folder)?;
    if !entries.iter().any(|name| name == "package.json") {
        return Ok(findings);
    }
    let found: Vec<&str> = LOCKFILES
        .into_iter()
        .filter(|lockfile| entries.iter().any(|name| name == lockfile))
        .collect();
    if found.is_empty() {
        findings.push(
            Finding::new(
                Check::DependencyHealth,
                Severity::High,
                "No lockfile found — dependency versions are not locked",
            )
            .fix(
                "Run `npm install` to generate package-lock.json. Commit the lockfile to \
                 ensure reproducible builds.",
            ),
        );
    } else if found.len() > 1 {
        findings.push(
            Finding::new(
                Check::DependencyHealth,
                Severity::Medium,
                format!(
                    "Multiple lockfiles found ({}) — conflicting package managers",
                    found.join(", ")
                ),
            )
            .fix("Use a single package manager. Remove extra lockfiles to avoid confusion."),
        );
    }
    // As in TypeScript, a package.json that can't be read or used adds nothing more.
    let Some(dependencies) = read_lossy(&folder.join("package.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<Json>(&text).ok())
        .and_then(|package| package.dependencies())
    else {
        return Ok(findings);
    };

    let mut unpinned = 0;
    for (name, version) in &dependencies {
        // JavaScript stops at a version that isn't text, and skips the rest.
        let Json::String(version) = version else {
            return Ok(findings);
        };
        if version.starts_with("git+")
            || version.starts_with("github:")
            || version.contains("github.com")
        {
            findings.push(
                Finding::new(
                    Check::DependencyHealth,
                    Severity::High,
                    format!("Git dependency \"{name}\": {version} — mutable source"),
                )
                .in_file("package.json")
                .fix(format!(
                    "Pin {name} to a specific version from a registry instead of a git \
                     reference."
                )),
            );
        } else if version.starts_with(['^', '~', '>']) {
            unpinned += 1;
        }
    }
    if unpinned > 0 {
        findings.push(
            Finding::new(
                Check::DependencyHealth,
                Severity::Medium,
                format!("{unpinned} unpinned dependencies found (using ^, ~, or > ranges)"),
            )
            .in_file("package.json")
            .fix(
                "Pin dependencies to exact versions for reproducible builds. Use lockfile \
                 for transitive dependency pinning.",
            ),
        );
    } else if !dependencies.is_empty() {
        findings.push(Finding::new(
            Check::DependencyHealth,
            Severity::Info,
            "All dependencies are pinned to exact versions",
        ));
    }
    Ok(findings)
}

/// JSON with the keys of each object in JavaScript's order.
#[derive(Debug)]
enum Json {
    Object(Vec<(String, Json)>),
    Array(Vec<Json>),
    String(String),
    Null,
    Other,
}

impl Json {
    /// `{ ...pkg.dependencies, ...pkg.devDependencies }`, or `None` where JavaScript
    /// throws, as it does for a package.json that is `null`.
    fn dependencies(&self) -> Option<Vec<(String, Json)>> {
        let fields = match self {
            Self::Null => return None,
            Self::Object(fields) => fields,
            _ => return Some(Vec::new()),
        };
        let field = |name: &str| fields.iter().rev().find(|(key, _)| key == name);
        let mut merged: Vec<(String, Json)> = Vec::new();
        for (_, part) in ["dependencies", "devDependencies"]
            .into_iter()
            .filter_map(field)
        {
            for (key, value) in part.spread() {
                match merged.iter_mut().find(|(existing, _)| *existing == key) {
                    Some((_, existing)) => *existing = value,
                    None => merged.push((key, value)),
                }
            }
        }
        Some(in_javascript_order(merged))
    }

    /// The properties that `...value` copies.
    fn spread(&self) -> Vec<(String, Json)> {
        match self {
            Self::Object(fields) => fields
                .iter()
                .map(|(key, value)| (key.clone(), value.copy()))
                .collect(),
            Self::Array(items) => items
                .iter()
                .enumerate()
                .map(|(index, item)| (index.to_string(), item.copy()))
                .collect(),
            _ => Vec::new(),
        }
    }

    fn copy(&self) -> Self {
        match self {
            Self::Object(fields) => Self::Object(
                fields
                    .iter()
                    .map(|(key, value)| (key.clone(), value.copy()))
                    .collect(),
            ),
            Self::Array(items) => Self::Array(items.iter().map(Self::copy).collect()),
            Self::String(text) => Self::String(text.clone()),
            Self::Null => Self::Null,
            Self::Other => Self::Other,
        }
    }
}

/// JavaScript lists the keys that are array indexes first, by number, then the others
/// in the order they were added. A key that appears twice keeps its first place and its
/// last value.
fn in_javascript_order(fields: Vec<(String, Json)>) -> Vec<(String, Json)> {
    let mut unique: Vec<(String, Json)> = Vec::new();
    for (key, value) in fields {
        match unique.iter_mut().find(|(existing, _)| *existing == key) {
            Some((_, existing)) => *existing = value,
            None => unique.push((key, value)),
        }
    }
    let index = |key: &str| {
        key.parse::<u32>()
            .ok()
            .filter(|number| *number != u32::MAX && number.to_string() == key)
    };
    let (mut indexes, others): (Vec<_>, Vec<_>) = unique
        .into_iter()
        .partition(|(key, _)| index(key).is_some());
    indexes.sort_by_key(|(key, _)| index(key));
    indexes.extend(others);
    indexes
}

impl<'de> Deserialize<'de> for Json {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct JsonVisitor;

        impl<'de> Visitor<'de> for JsonVisitor {
            type Value = Json;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str("JSON")
            }

            fn visit_bool<E>(self, _: bool) -> Result<Json, E> {
                Ok(Json::Other)
            }

            fn visit_i64<E>(self, _: i64) -> Result<Json, E> {
                Ok(Json::Other)
            }

            fn visit_u64<E>(self, _: u64) -> Result<Json, E> {
                Ok(Json::Other)
            }

            fn visit_f64<E>(self, _: f64) -> Result<Json, E> {
                Ok(Json::Other)
            }

            fn visit_str<E>(self, text: &str) -> Result<Json, E> {
                Ok(Json::String(text.to_owned()))
            }

            fn visit_unit<E>(self) -> Result<Json, E> {
                Ok(Json::Null)
            }

            fn visit_seq<A: SeqAccess<'de>>(self, mut items: A) -> Result<Json, A::Error> {
                let mut list = Vec::new();
                while let Some(item) = items.next_element()? {
                    list.push(item);
                }
                Ok(Json::Array(list))
            }

            fn visit_map<A: MapAccess<'de>>(self, mut fields: A) -> Result<Json, A::Error> {
                let mut list = Vec::new();
                while let Some(field) = fields.next_entry::<String, Json>()? {
                    list.push(field);
                }
                Ok(Json::Object(in_javascript_order(list)))
            }
        }

        deserializer.deserialize_any(JsonVisitor)
    }
}
