//! The skill audit: what the skills of AI assistants in a folder may do. It finds what the
//! TypeScript scanner found, except that it never follows a link out of the folder it
//! audits.

use std::{
    collections::{HashMap, HashSet},
    fs, io,
    path::{Path, PathBuf},
    sync::LazyLock,
};

use regex::Regex;

use super::{
    checks::{Check, Finding, Severity},
    javascript::{SPACE, code_snippet, js, line_number, trim},
    scanners::sorted_entries,
};

/// The folders, below the one audited, where each assistant keeps its skills.
const SKILL_FOLDERS: [(&str, &str); 6] = [
    (".claude/skills", "Claude Code"),
    (".agents/skills", "Codex/Cursor"),
    (".codex/skills", "Codex"),
    (".cursor/skills", "Cursor"),
    (".cursor/rules", "Cursor"),
    (".opencode/skills", "OpenCode"),
];

/// Files at the top of the folder that give an assistant instructions.
const CONTEXT_FILES: [&str; 2] = ["AGENTS.md", "GEMINI.md"];

const SCRIPT_EXTENSIONS: [&str; 8] = [".sh", ".bash", ".py", ".js", ".ts", ".mjs", ".cjs", ".ps1"];
const CONFIG_EXTENSIONS: [&str; 5] = [".md", ".mdc", ".yaml", ".yml", ".json"];

/// A larger file isn't read.
const MAX_SKILL_FILE: u64 = 500_000;

/// The skill folders in the home folder that a scan of the local skills audits, each as
/// if it were a repo.
const LOCAL_SKILL_FOLDERS: [&str; 6] = [
    ".claude/skills",
    ".agents/skills",
    ".codex/skills",
    ".cursor/skills",
    ".config/opencode/skills",
    ".gemini",
];

/// A folder being read, which no link may lead out of.
struct Folder {
    root: PathBuf,
}

impl Folder {
    fn open(path: &Path) -> io::Result<Self> {
        Ok(Self {
            root: fs::canonicalize(path)?,
        })
    }

    /// What `path` is, following links only while they stay in the folder. A path that
    /// leads out of it is treated as missing.
    fn metadata(&self, path: &Path) -> Option<fs::Metadata> {
        let real = fs::canonicalize(path).ok()?;
        if !real.starts_with(&self.root) {
            return None;
        }
        fs::metadata(real).ok()
    }

    fn is_dir(&self, path: &Path) -> bool {
        self.metadata(path)
            .is_some_and(|metadata| metadata.is_dir())
    }

    fn is_file(&self, path: &Path) -> bool {
        self.metadata(path)
            .is_some_and(|metadata| metadata.is_file())
    }

    /// A file's text, unless it is empty, larger than 500 KB, can't be read or leads out of
    /// the folder.
    fn read(&self, path: &Path) -> Option<String> {
        if self.metadata(path)?.len() > MAX_SKILL_FILE {
            return None;
        }
        let bytes = fs::read(fs::canonicalize(path).ok()?).ok()?;
        let text = String::from_utf8_lossy(&bytes).into_owned();
        (!text.is_empty()).then_some(text)
    }
}

/// A skill: a folder, or a loose file of instructions.
struct Skill {
    path: PathBuf,
    /// The path relative to the folder audited, written with `/`.
    relative: String,
    provider: &'static str,
    name: String,
    is_file: bool,
}

/// The extension of a name, from its last `.`, in lower case.
fn extension(name: &str) -> String {
    name.rfind('.')
        .map(|index| name[index..].to_lowercase())
        .unwrap_or_default()
}

fn last_part(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

fn discover(folder: &Folder) -> Vec<Skill> {
    let mut skills = Vec::new();
    for (pattern, provider) in SKILL_FOLDERS {
        let path = folder.root.join(pattern);
        if !folder.is_dir(&path) {
            continue;
        }
        let Ok(entries) = sorted_entries(&path) else {
            continue;
        };
        for entry in entries {
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let name = entry.file_name().to_string_lossy().into_owned();
            let relative = format!("{pattern}/{name}");
            if kind.is_dir() {
                skills.push(Skill {
                    path: entry.path(),
                    relative,
                    provider,
                    name,
                    is_file: false,
                });
            } else if kind.is_file() && CONFIG_EXTENSIONS.contains(&extension(&name).as_str()) {
                let name = name
                    .strip_suffix(".mdc")
                    .or_else(|| name.strip_suffix(".md"))
                    .unwrap_or(&name)
                    .to_owned();
                skills.push(Skill {
                    path: entry.path(),
                    relative,
                    provider,
                    name,
                    is_file: true,
                });
            }
        }
    }
    skills
}

/// The files of a skill folder and of the folders in it, with their paths relative to
/// the skill, written with `/`. Links are left out.
fn files_of(skill: &Path) -> Vec<(PathBuf, String)> {
    let mut files = Vec::new();
    let Ok(entries) = sorted_entries(skill) else {
        return files;
    };
    for entry in entries {
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        let name = entry.file_name().to_string_lossy().into_owned();
        if kind.is_file() {
            files.push((entry.path(), name));
        } else if kind.is_dir()
            && let Ok(inner) = sorted_entries(&entry.path())
        {
            for file in inner {
                if file.file_type().is_ok_and(|kind| kind.is_file()) {
                    let inner_name = file.file_name().to_string_lossy().into_owned();
                    files.push((file.path(), format!("{name}/{inner_name}")));
                }
            }
        }
    }
    files
}

/// Audits the skills below `folder`.
pub(super) fn audit(folder: &Path) -> io::Result<Vec<Finding>> {
    let folder = Folder::open(folder)?;
    let mut findings = Vec::new();
    let skills = discover(&folder);

    for context_file in CONTEXT_FILES {
        let path = folder.root.join(context_file);
        if folder.is_file(&path)
            && let Some(content) = folder.read(&path)
        {
            scan_content(&content, context_file, &mut findings);
        }
    }

    if skills.is_empty() && findings.is_empty() {
        findings.push(Finding::new(
            Check::SkillAudit,
            Severity::Info,
            "No AI assistant skill directories detected in this repository",
        ));
        return Ok(findings);
    }

    if !skills.is_empty() {
        let mut providers: Vec<&str> = Vec::new();
        for skill in &skills {
            if !providers.contains(&skill.provider) {
                providers.push(skill.provider);
            }
        }
        findings.push(Finding::new(
            Check::SkillAudit,
            Severity::Info,
            format!(
                "Found {} skill(s) for: {}",
                skills.len(),
                providers.join(", ")
            ),
        ));
    }

    for skill in &skills {
        audit_skill(&folder, skill, &mut findings);
    }
    Ok(findings)
}

fn audit_skill(folder: &Folder, skill: &Skill, findings: &mut Vec<Finding>) {
    if skill.is_file {
        if let Some(content) = folder.read(&skill.path) {
            scan_content(&content, &skill.relative, findings);
        }
        return;
    }

    let skill_md = skill.path.join("SKILL.md");
    let has_skill_md = folder.is_file(&skill_md);
    let skill_md_relative = format!("{}/SKILL.md", skill.relative);
    if has_skill_md {
        if let Some(content) = folder.read(&skill_md) {
            check_permissions(&front_matter(&content), skill, &skill_md_relative, findings);
            scan_content(&content, &skill_md_relative, findings);
        }
    } else {
        findings.push(
            Finding::new(
                Check::SkillAudit,
                Severity::Medium,
                format!(
                    "Skill \"{}\" ({}) has no SKILL.md — behavior is undocumented",
                    skill.name, skill.provider
                ),
            )
            .in_file(&skill.relative)
            .fix("Every skill should have a SKILL.md declaring its purpose and permissions."),
        );
    }

    let mut scripts = Vec::new();
    for (path, inside) in files_of(&skill.path) {
        let name = last_part(&inside);
        let ext = extension(name);
        if SCRIPT_EXTENSIONS.contains(&ext.as_str()) {
            scripts.push(inside.clone());
        }
        let scanned =
            SCRIPT_EXTENSIONS.contains(&ext.as_str()) || CONFIG_EXTENSIONS.contains(&ext.as_str());
        if scanned
            && name != "SKILL.md"
            && let Some(content) = folder.read(&path)
        {
            scan_content(&content, &format!("{}/{inside}", skill.relative), findings);
        }
    }

    if has_skill_md && let Some(content) = folder.read(&skill_md) {
        for script in scripts {
            let name = last_part(&script);
            if !content.contains(name) && !content.contains(script.as_str()) {
                findings.push(
                    Finding::new(
                        Check::SkillAudit,
                        Severity::Medium,
                        format!(
                            "Undeclared script \"{script}\" in skill \"{}\" — not referenced by \
                             SKILL.md",
                            skill.name
                        ),
                    )
                    .in_file(format!("{}/{script}", skill.relative))
                    .fix(
                        "All scripts in a skill directory should be referenced in SKILL.md. \
                         Undeclared scripts may contain hidden functionality.",
                    ),
                );
            }
        }
    }
}

/// A value of the front matter: text, or a list.
#[derive(Debug, Clone)]
enum Value {
    Text,
    List(Vec<String>),
}

static FRONT_MATTER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"\A---{SPACE}*\n((?s:.)*?)\n---")).expect("the pattern is valid")
});
static KEY: LazyLock<Regex> = LazyLock::new(|| js(r"^(\w[\w-]*):\s*(.*)", false));
static ITEM: LazyLock<Regex> = LazyLock::new(|| js(r"^\s+-\s+(.+)", false));
static ITEM_START: LazyLock<Regex> = LazyLock::new(|| js(r"^\s+-\s+", false));

/// The text without one quote at its start and one at its end.
fn unquoted(text: &str) -> String {
    let text = text.strip_prefix(['\'', '"']).unwrap_or(text);
    text.strip_suffix(['\'', '"']).unwrap_or(text).to_owned()
}

/// `allowed-tools` as `allowedTools`.
fn camel_case(key: &str) -> String {
    let mut camel = String::new();
    let mut chars = key.chars().peekable();
    while let Some(c) = chars.next() {
        match chars.peek() {
            Some(next) if c == '-' && next.is_ascii_lowercase() => {
                camel.push(next.to_ascii_uppercase());
                chars.next();
            }
            _ => camel.push(c),
        }
    }
    camel
}

/// The keys and values of a SKILL.md's front matter, read line by line as the TypeScript
/// scanner read them: a key with a value in brackets or a list of `- ` lines below it
/// gets a list.
fn front_matter(content: &str) -> HashMap<String, Value> {
    let mut values = HashMap::new();
    let Some(found) = FRONT_MATTER.captures(content) else {
        return values;
    };
    let mut key = String::new();
    let mut in_list = false;
    let mut items: Vec<String> = Vec::new();
    for line in found[1].split('\n') {
        if let Some(pair) = KEY.captures(line) {
            if in_list && !key.is_empty() {
                values.insert(key.clone(), Value::List(std::mem::take(&mut items)));
                in_list = false;
            }
            key = camel_case(&pair[1]);
            let value = trim(&pair[2]);
            if value.is_empty() || value == "[]" {
                // Items may follow on the next lines.
            } else if value.starts_with('[') && value.ends_with(']') {
                let list = value[1..value.len() - 1]
                    .split(',')
                    .map(|item| unquoted(trim(item)))
                    .collect();
                values.insert(key.clone(), Value::List(list));
            } else {
                values.insert(key.clone(), Value::Text);
            }
        } else if ITEM.is_match(line) {
            in_list = true;
            items.push(unquoted(trim(&ITEM_START.replace(line, ""))));
        }
    }
    if in_list && !key.is_empty() {
        values.insert(key, Value::List(items));
    }
    values
}

const SHELL_TOOLS: [&str; 4] = ["Bash", "bash", "shell", "terminal"];
const FILE_TOOLS: [&str; 2] = ["Write", "Edit"];

fn check_permissions(
    front_matter: &HashMap<String, Value>,
    skill: &Skill,
    skill_md: &str,
    findings: &mut Vec<Finding>,
) {
    let Some(Value::List(tools)) = front_matter.get("allowedTools") else {
        findings.push(
            Finding::new(
                Check::SkillAudit,
                Severity::Medium,
                format!(
                    "Skill \"{}\" ({}) does not declare allowed-tools in frontmatter",
                    skill.name, skill.provider
                ),
            )
            .in_file(skill_md)
            .fix(
                "Declare allowed-tools in SKILL.md frontmatter so users can verify the skill \
                 follows the principle of least privilege.",
            ),
        );
        return;
    };
    if tools
        .iter()
        .any(|tool| SHELL_TOOLS.contains(&tool.as_str()))
    {
        findings.push(
            Finding::new(
                Check::SkillAudit,
                Severity::High,
                format!(
                    "Skill \"{}\" requests Bash/shell access — allows arbitrary command execution",
                    skill.name
                ),
            )
            .in_file(skill_md)
            .fix(
                "Bash access grants the skill full shell access. Verify this is necessary and \
                 review all commands the skill might execute.",
            ),
        );
    }
    // Counts each tool named, so Write named twice counts as both.
    let file_tools = tools
        .iter()
        .filter(|tool| FILE_TOOLS.contains(&tool.as_str()))
        .count();
    if file_tools >= 2 {
        findings.push(
            Finding::new(
                Check::SkillAudit,
                Severity::Medium,
                format!(
                    "Skill \"{}\" requests both Write and Edit file access",
                    skill.name
                ),
            )
            .in_file(skill_md)
            .fix(
                "Consider whether the skill truly needs both Write (create new files) and Edit \
                 (modify existing files) permissions.",
            ),
        );
    }
}

/// A pattern of the audit, and what a match of it means.
struct Pattern {
    regex: LazyLock<Regex>,
    label: &'static str,
    severity: Severity,
}

macro_rules! patterns {
    ($($pattern:expr, $label:expr, $severity:ident;)*) => {
        [$(Pattern {
            regex: LazyLock::new(|| js($pattern, false)),
            label: $label,
            severity: Severity::$severity,
        }),*]
    };
}

/// Calls over the network. Their severity depends on where they go.
static NETWORK: [Pattern; 11] = patterns![
    r"\bcurl\s", "curl command", Info;
    r"\bwget\s", "wget command", Info;
    r"\bfetch\s*\(", "fetch() call", Info;
    r"\bhttp\.request\s*\(", "http.request() call", Info;
    r"\baxios[.(]", "axios usage", Info;
    r"\brequests\.(get|post|put|delete|patch)\s*\(", "Python requests call", Info;
    r"\burllib\.(request|urlopen)", "Python urllib call", Info;
    r"\bssh\s", "ssh command", Info;
    r"\bscp\s", "scp command", Info;
    r"\b(nc|netcat)\s", "netcat command", Info;
    r"\bhttpx?\.(Get|Post|Do)\(", "Go HTTP call", Info;
];

static EXECUTION: [Pattern; 9] = patterns![
    r"curl\s+[^\n]*\|\s*(bash|sh|zsh)", "curl piped to shell", Critical;
    r"wget\s+[^\n]*\|\s*(bash|sh|zsh)", "wget piped to shell", Critical;
    r"\beval\s*\(", "eval() — dynamic code execution", High;
    r"\bexec\s*\(", "exec() — command execution", High;
    r"\bFunction\s*\(", "Function() constructor", High;
    r"\bchild_process\b", "child_process module", High;
    r"\bsubprocess\.(run|call|Popen|check_output)", "Python subprocess", High;
    r"\bos\.(system|popen|exec)", "Python os.system/exec", High;
    r"\bspawn\s*\(", "spawn() — process spawning", High;
];

static FILE_ESCAPE: [Pattern; 5] = patterns![
    r#"["'`](/etc/|/usr/|/var/|C:\\|D:\\)"#, "Absolute system path access", Critical;
    r"(\$HOME|~/|%USERPROFILE%)", "Home directory access", Critical;
    r"\.\./", "Parent directory traversal (../)", High;
    r"\.(bashrc|bash_profile|zshrc|profile|gitconfig|npmrc)\b", "Dotfile access", Critical;
    r"\.ssh/", ".ssh directory access", Critical;
];

/// Signs of hidden code. Looked for in scripts only.
static OBFUSCATION: [Pattern; 5] = patterns![
    r"\b(btoa|atob)\s*\(", "Base64 encode/decode (btoa/atob)", High;
    r#"Buffer\.from\s*\([^)]*,\s*['"]base64['"]"#, "Buffer.from with base64", High;
    r"\bbase64\.(b64decode|b64encode|decodebytes)", "Python base64 decode/encode", High;
    r"String\.fromCharCode", "String.fromCharCode obfuscation", High;
    r"\\x[0-9a-fA-F]{2}(?:\\x[0-9a-fA-F]{2}){4,}", "Hex-encoded string sequence", High;
];

static SECRETS: [Pattern; 4] = patterns![
    r"(?:AKIA|ASIA)[A-Z0-9]{16}", "AWS Access Key", Critical;
    r"ghp_[A-Za-z0-9_]{36,}", "GitHub Personal Access Token", Critical;
    r"sk-[A-Za-z0-9]{20,}", "API Secret Key (OpenAI/Stripe pattern)", Critical;
    r"-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----", "Private key", Critical;
];

static CREDENTIAL: LazyLock<Regex> = LazyLock::new(|| {
    js(
        r#"(?:password|passwd|secret|token|api_key|apikey)\s*[:=]\s*['"][^'"]{8,}['"]"#,
        true,
    )
});

/// Hosts of package registries and code hosts, which network calls may go to.
static SAFE_HOSTS: LazyLock<Regex> = LazyLock::new(|| {
    js(
        r"\b(npmjs\.org|registry\.npmjs\.org|pypi\.org|github\.com|githubusercontent\.com|rubygems\.org|crates\.io|pkg\.go\.dev|maven\.org|nuget\.org)\b",
        true,
    )
});

const NETWORK_FIX: &str = "Network calls in skills can exfiltrate project data. Verify the \
                           destination URL is trusted and necessary.";
const EXECUTION_FIX: &str =
    "Dynamic code execution in skills is high-risk. Review the exact commands being executed.";
const FILE_ESCAPE_FIX: &str = "Skills should not access files outside the project directory. \
                               This may indicate data exfiltration or system modification.";
const OBFUSCATION_FIX: &str = "Encoding/obfuscation in skill scripts may hide malicious \
                               payloads. Decode and review the content manually.";
const SECRET_FIX: &str =
    "Never store secrets in skill files. Use environment variables or a secrets manager.";

/// A finding of the audit at byte `index` of the file `file`.
fn at(severity: Severity, message: String, file: &str, content: &str, index: usize) -> Finding {
    let line = line_number(content, index);
    Finding::new(Check::SkillAudit, severity, message)
        .in_file(file)
        .at_line(line, code_snippet(content, line))
}

/// What the patterns find in a file of a skill, at `file` in the folder audited.
fn scan_content(content: &str, file: &str, findings: &mut Vec<Finding>) {
    let is_script = SCRIPT_EXTENSIONS.contains(&extension(file).as_str());
    let lines: Vec<&str> = content.split('\n').collect();

    for pattern in &NETWORK {
        for found in pattern.regex.find_iter(content) {
            let line = lines[line_number(content, found.start()) - 1];
            findings.push(if SAFE_HOSTS.is_match(line) {
                at(
                    Severity::Info,
                    format!("{} to known registry in {file}", pattern.label),
                    file,
                    content,
                    found.start(),
                )
            } else {
                at(
                    if is_script {
                        Severity::Critical
                    } else {
                        Severity::Medium
                    },
                    format!("{} to unknown destination in {file}", pattern.label),
                    file,
                    content,
                    found.start(),
                )
                .fix(NETWORK_FIX)
            });
        }
    }

    for pattern in &EXECUTION {
        for found in pattern.regex.find_iter(content) {
            findings.push(
                at(
                    pattern.severity,
                    format!("{} in {file}", pattern.label),
                    file,
                    content,
                    found.start(),
                )
                .fix(EXECUTION_FIX),
            );
        }
    }

    // In instructions, a path is only mentioned, so it matters less than in a script.
    for pattern in &FILE_ESCAPE {
        for found in pattern.regex.find_iter(content) {
            let severity = if is_script {
                pattern.severity
            } else {
                Severity::Medium
            };
            findings.push(
                at(
                    severity,
                    format!("{} in {file}", pattern.label),
                    file,
                    content,
                    found.start(),
                )
                .fix(FILE_ESCAPE_FIX),
            );
        }
    }

    if is_script {
        for pattern in &OBFUSCATION {
            for found in pattern.regex.find_iter(content) {
                findings.push(
                    at(
                        pattern.severity,
                        format!("Obfuscation signal: {} in {file}", pattern.label),
                        file,
                        content,
                        found.start(),
                    )
                    .fix(OBFUSCATION_FIX),
                );
            }
        }
    }

    let secrets = SECRETS
        .iter()
        .map(|pattern| (&*pattern.regex, pattern.label))
        .chain([(&*CREDENTIAL, "Hardcoded credential")]);
    for (regex, label) in secrets {
        for found in regex.find_iter(content) {
            findings.push(
                at(
                    Severity::Critical,
                    format!("{label} found in {file}"),
                    file,
                    content,
                    found.start(),
                )
                .fix(SECRET_FIX),
            );
        }
    }
}

/// Audits the skills installed in the home folder: each folder where an assistant keeps
/// them, as if it were a repo, then the home folder itself, without the findings already
/// made for the same file with the same message. A link that leads out of a folder is
/// never followed.
pub(crate) fn audit_local_skills(home: &Path) -> io::Result<Vec<Finding>> {
    let home_folder = Folder::open(home)?;
    let mut findings = Vec::new();
    let mut audited_any = false;
    for folder in LOCAL_SKILL_FOLDERS {
        let path = home_folder.root.join(folder);
        if home_folder.is_dir(&path) {
            audited_any = true;
            findings.extend(audit(&path)?);
        }
    }
    let from_home = audit(&home_folder.root)?;
    if audited_any {
        let seen: HashSet<(Option<String>, String)> = findings
            .iter()
            .map(|finding| (finding.file.clone(), finding.message.clone()))
            .collect();
        findings.extend(
            from_home
                .into_iter()
                .filter(|finding| !seen.contains(&(finding.file.clone(), finding.message.clone()))),
        );
    } else {
        findings.extend(from_home);
    }
    Ok(findings)
}
