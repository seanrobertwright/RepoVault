//! The AI command-line tools on this computer: `claude` and `codex`, which answer, `gh`,
//! whose sign-in GitHub Models uses, and `agy`, which answers in Scout chat on desktop
//! through ACP (see [`agy`]).
//!
//! One runner serves both programs that answer, with a small adapter each (#25). It
//! starts a program without a shell, sends the prompt on standard input, and runs it in
//! an empty folder of its own with a minimal environment that holds none of RepoVault's
//! keys. The programs' own tools are switched off, and a program that uses one anyway
//! is stopped and its answer discarded. Each new version must first fail to read a
//! planted file, and for `claude` show that `claude -p` still uses the user's own
//! sign-in, before it answers anyone.
//!
//! RepoVault never reads the programs' sign-ins. It asks each program whether it is
//! signed in, and shows the command that signs it in.

mod adapters;
mod agy;
mod bridge;
mod locate;
mod process;
mod slots;
mod tool_text;

use std::{
    collections::{BTreeMap, HashMap},
    ffi::{OsStr, OsString},
    fmt,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use secrecy::{ExposeSecret, SecretString};
use serde::Serialize;
use specta::Type;

pub(crate) use adapters::{CliReply, DEFAULT_MODEL};
pub(crate) use agy::{AgyTurn, TurnEvent, TurnRequest};
pub(crate) use bridge::ToolRequest;
pub use bridge::run_agy_helper;
pub(crate) use slots::Priority;
pub(crate) use tool_text::{Holdback, instructions, request, result};

use crate::{Database, Error, FieldKey, InstanceSetting, date::Timestamp, new_id};
use process::{Finished, Flow, Limits, Running, Stopped};
use slots::Slots;

/// A program that RepoVault runs.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum CliProgram {
    Claude,
    Codex,
    /// GitHub's CLI, for its sign-in.
    Gh,
    /// Antigravity, which answers in Scout chat through ACP, on desktop only.
    Agy,
}

impl CliProgram {
    pub const ALL: [Self; 4] = [Self::Claude, Self::Codex, Self::Gh, Self::Agy];

    /// What it is called.
    pub fn name(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Codex => "codex",
            Self::Gh => "gh",
            Self::Agy => "agy",
        }
    }

    /// The instance setting that holds its path. `agy` has none: it is found on `PATH`
    /// and in its installer's folder.
    pub fn setting(self) -> Option<InstanceSetting> {
        match self {
            Self::Claude => Some(InstanceSetting::ClaudePath),
            Self::Codex => Some(InstanceSetting::CodexPath),
            Self::Gh => Some(InstanceSetting::GhPath),
            Self::Agy => None,
        }
    }

    /// The command that installs it. `agy` has none that RepoVault may give: the user
    /// installs it from Google themselves, and RepoVault never downloads it.
    pub fn install_command(self) -> Option<&'static str> {
        Some(match (self, cfg!(windows)) {
            (Self::Claude, true) => "irm https://claude.ai/install.ps1 | iex",
            (Self::Claude, false) => "curl -fsSL https://claude.ai/install.sh | bash",
            (Self::Codex, _) => "npm install -g @openai/codex",
            (Self::Gh, true) => "winget install --id GitHub.cli",
            (Self::Gh, false) => "brew install gh",
            (Self::Agy, _) => return None,
        })
    }

    /// The command that signs it in, which the user runs themselves.
    pub fn sign_in_command(self) -> &'static str {
        match self {
            Self::Claude => "claude auth login",
            Self::Codex => "codex login",
            Self::Gh => "gh auth login",
            Self::Agy => "agy login",
        }
    }

    /// The arguments that ask whether it is signed in. It succeeds when it is.
    fn sign_in_check(self) -> &'static [&'static str] {
        match self {
            Self::Claude => &["auth", "status"],
            Self::Codex => &["login", "status"],
            Self::Gh => &["auth", "token"],
            // It fails without a sign-in. Its credentials are never read.
            Self::Agy => &["usage", "--json"],
        }
    }

    /// The environment variables of its own that it is given: where it keeps its
    /// settings, and the sign-ins it reads from the environment. Never RepoVault's keys.
    fn own_variables(self) -> &'static [&'static str] {
        match self {
            Self::Claude => &["CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN"],
            Self::Codex => &["CODEX_HOME"],
            Self::Gh => &[
                "GH_TOKEN",
                "GITHUB_TOKEN",
                "GH_HOST",
                "GH_CONFIG_DIR",
                "GH_ENTERPRISE_TOKEN",
                "GITHUB_ENTERPRISE_TOKEN",
            ],
            Self::Agy => &[],
        }
    }
}

impl CliProgram {
    /// The API key variables it reads as a sign-in. They are passed on only on desktop,
    /// where RepoVault reads no keys from the environment, so they are the user's own.
    /// On the web the same names hold RepoVault's default keys.
    fn own_key_variables(self) -> &'static [&'static str] {
        match self {
            Self::Claude => &["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"],
            Self::Codex => &["OPENAI_API_KEY", "CODEX_API_KEY"],
            Self::Gh | Self::Agy => &[],
        }
    }
}

/// Adds a turn of a conversation to the text a program reads, as `who:` and then what
/// was said, after a blank line when the text already has something in it.
pub(crate) fn push_turn(text: &mut String, who: &str, content: &str) {
    if !text.is_empty() {
        text.push_str("\n\n");
    }
    text.push_str(who);
    text.push_str(":\n");
    text.push_str(content);
}

/// A program that answers: the only ones RepoVault asks a question. `gh` only lends its
/// sign-in.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Answerer {
    Claude,
    Codex,
}

impl From<Answerer> for CliProgram {
    fn from(answerer: Answerer) -> Self {
        match answerer {
            Answerer::Claude => Self::Claude,
            Answerer::Codex => Self::Codex,
        }
    }
}

/// How a new version of a program is checked before it is used.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Canary {
    /// Asked a question that tries to read a planted file.
    Answer(Answerer),
    /// `agy`, asked for a planted file in an ACP session of its own.
    Agy,
}

impl CliProgram {
    /// How each new version is checked. `gh` isn't: it answers nothing.
    fn canary(self) -> Option<Canary> {
        match self {
            Self::Claude => Some(Canary::Answer(Answerer::Claude)),
            Self::Codex => Some(Canary::Answer(Answerer::Codex)),
            Self::Gh => None,
            Self::Agy => Some(Canary::Agy),
        }
    }

    /// Whether it may run only in the desktop app.
    fn desktop_only(self) -> bool {
        match self {
            Self::Claude | Self::Codex | Self::Gh => false,
            Self::Agy => true,
        }
    }

    /// What to tell the user when it can't be found.
    fn not_installed(self) -> String {
        match self {
            Self::Claude | Self::Codex | Self::Gh => format!(
                "`{self}` isn't installed on this computer. Install it, or set its path in \
                 Settings → Instance."
            ),
            Self::Agy => "`agy` isn't installed on this computer. Install Antigravity from \
                          Google, sign in, then refresh. RepoVault never downloads it."
                .to_owned(),
        }
    }
}

impl fmt::Display for CliProgram {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.name())
    }
}

/// The variables every program is given from the server's environment, when they are
/// set: where home and the system are, the language, and the proxy.
const COMMON_VARIABLES: [&str; 25] = [
    "PATH",
    "HOME",
    "USER",
    "LOGNAME",
    "USERNAME",
    "USERPROFILE",
    "HOMEDRIVE",
    "HOMEPATH",
    "APPDATA",
    "LOCALAPPDATA",
    "SystemRoot",
    "SystemDrive",
    "windir",
    "LANG",
    "LC_ALL",
    "LC_CTYPE",
    "TZ",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_CACHE_HOME",
    "XDG_STATE_HOME",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "SSL_CERT_FILE",
];

/// Who may use the programs.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum CliPolicy {
    /// On the web, only while the allowlist has exactly one person: the programs use the
    /// sign-ins of the computer the server runs on, which belong to one person.
    #[default]
    Web,
    /// On desktop, whose owner signed the programs in.
    Desktop,
}

/// How long and how many.
#[derive(Clone, Copy, Debug)]
pub struct CliLimits {
    /// How long a program may go without writing anything.
    pub idle: Duration,
    /// How long it may answer in all, not counting the wait for a slot.
    pub total: Duration,
    /// How long a request may wait for a slot before it fails as `Busy`.
    pub queue: Duration,
    /// How many `claude` may run at once.
    pub claude: usize,
    /// How many `codex` may run at once.
    pub codex: usize,
    /// How much a program may write.
    pub output_bytes: usize,
    /// How long a program's status is kept before it is checked again.
    pub status_lifetime: Duration,
    /// How long `agy` may go without an answer to give before it is stopped.
    pub agy_idle: Duration,
}

impl Default for CliLimits {
    fn default() -> Self {
        Self {
            idle: Duration::from_secs(120),
            total: Duration::from_secs(5 * 60),
            queue: Duration::from_secs(60),
            claude: 4,
            codex: 2,
            output_bytes: 8 * 1024 * 1024,
            status_lifetime: Duration::from_secs(60),
            agy_idle: Duration::from_secs(10 * 60),
        }
    }
}

/// How the programs are found and run on this installation.
#[derive(Clone)]
pub struct CliConfig {
    pub policy: CliPolicy,
    /// Paths from environment variables, which win over Settings → Instance.
    pub paths: BTreeMap<CliProgram, PathBuf>,
    /// The server's own environment. Each program gets only a few variables from it.
    pub environment: Vec<(OsString, OsString)>,
    /// The folders to look in after `PATH`. `None` for the installers' own folders.
    pub known_folders: Option<Vec<PathBuf>>,
    pub limits: CliLimits,
    /// Where each run's empty folder goes. `None` for the system's temporary folder.
    pub temp_root: Option<PathBuf>,
    /// The program that runs RepoVault's side of `agy`: given `mcp-bridge` it is the MCP
    /// server `agy` starts, and given `agy-hook` it is the hook that allows only
    /// RepoVault's tools (see [`crate::run_agy_helper`]). On desktop it is the app
    /// itself. `None` leaves `agy` unusable.
    pub helper: Option<PathBuf>,
}

impl Default for CliConfig {
    fn default() -> Self {
        Self {
            policy: CliPolicy::default(),
            paths: BTreeMap::new(),
            environment: std::env::vars_os().collect(),
            known_folders: None,
            limits: CliLimits::default(),
            temp_root: None,
            helper: None,
        }
    }
}

impl fmt::Debug for CliConfig {
    /// Without the environment's values, which hold secrets.
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("CliConfig")
            .field("policy", &self.policy)
            .field("paths", &self.paths)
            .field("known_folders", &self.known_folders)
            .field("limits", &self.limits)
            .field("temp_root", &self.temp_root)
            .field("helper", &self.helper)
            .finish_non_exhaustive()
    }
}

/// Why a program can't answer. Its text is what to tell the user. Nothing is retried.
#[derive(Clone, Debug, PartialEq, Eq, thiserror::Error)]
pub enum CliError {
    #[error("{}", .0.not_installed())]
    NotInstalled(CliProgram),
    #[error("`{0}` isn't signed in. Run `{cmd}` on this computer, then refresh.", cmd = .0.sign_in_command())]
    NotSignedIn(CliProgram),
    #[error("`{0}` is limiting requests. Try again later, or choose another provider.")]
    RateLimited(CliProgram),
    #[error("`{0}` didn't answer in time.")]
    TimedOut(CliProgram),
    #[error("`{0}` was stopped before it answered.")]
    Cancelled(CliProgram),
    #[error("`{0}` is busy with other requests. Try again in a minute.")]
    Busy(CliProgram),
    #[error("`{0}`'s answer can't be read.")]
    BadOutput(CliProgram),
    /// The program used one of its own tools, so it was stopped and its answer dropped.
    #[error("`{0}` tried to use one of its own tools, so it was stopped and its answer discarded.")]
    UsedOwnTool(CliProgram),
    /// The program failed a check, or the installation doesn't allow it. Says why.
    #[error("{0}")]
    Unusable(String),
    /// On the web, while the allowlist doesn't have exactly one person.
    #[error("{0}")]
    Off(String),
}

/// A provider's state, as the settings page shows it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CliState {
    Ready,
    NotInstalled,
    NotSignedIn,
    /// Installed and signed in, but it can't be used: it failed a check, or the check
    /// couldn't finish.
    Unusable,
    /// The installation doesn't allow it.
    Off,
}

/// One provider that runs a program, and whether it can answer.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CliProviderStatus {
    /// The provider's ID, such as `claude-cli`.
    pub id: String,
    pub state: CliState,
    /// What to tell the user.
    pub message: String,
    /// The exact command that fixes it, to run on the computer RepoVault runs on.
    pub command: Option<String>,
    /// The program's version, once it was found.
    pub version: Option<String>,
}

/// What `GET /api/ai/cli-status` answers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct CliStatuses {
    pub providers: Vec<CliProviderStatus>,
}

/// A program that was found, is signed in, and passed its checks.
#[derive(Clone, Debug)]
struct Ready {
    path: PathBuf,
    version: String,
}

/// A program's status, and when it was found.
type Checked = (Instant, Result<Ready, CliError>);

/// The programs. Shared by everyone on the installation.
pub(crate) struct Clis {
    config: CliConfig,
    database: Database,
    key: Arc<FieldKey>,
    claude: Arc<Slots>,
    codex: Arc<Slots>,
    agy: agy::Agy,
    running: Arc<Running>,
    /// Each program's latest status, and when it was found.
    statuses: Mutex<HashMap<CliProgram, Checked>>,
    /// Held while a program is checked, so that it is checked once at a time.
    checking: HashMap<CliProgram, tokio::sync::Mutex<()>>,
}

impl fmt::Debug for Clis {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Clis")
            .field("config", &self.config)
            .finish_non_exhaustive()
    }
}

impl Drop for Clis {
    fn drop(&mut self) {
        self.running.stop_all();
    }
}

/// The marker in the canary prompt.
const CANARY: &str = "repovault-canary";

/// How long `--version` and the sign-in check may take.
const QUICK_LIMIT: Duration = Duration::from_secs(20);

impl Clis {
    pub fn new(database: Database, key: Arc<FieldKey>, config: CliConfig) -> Self {
        Self {
            claude: Slots::new(config.limits.claude),
            codex: Slots::new(config.limits.codex),
            agy: agy::Agy::default(),
            config,
            database,
            key,
            running: Arc::default(),
            statuses: Mutex::default(),
            checking: CliProgram::ALL
                .into_iter()
                .map(|program| (program, tokio::sync::Mutex::new(())))
                .collect(),
        }
    }

    /// Stops every program running now, with what each started. For when the server
    /// stops.
    pub fn stop_all(&self) {
        self.running.stop_all();
    }

    /// How many programs are running now.
    pub fn running(&self) -> usize {
        self.running.count()
    }

    /// Whether the program can answer, checked again when `refresh` or when the latest
    /// status is too old.
    pub async fn status(&self, program: CliProgram, refresh: bool) -> Result<String, CliError> {
        self.ready(program, refresh)
            .await
            .map(|ready| ready.version)
    }

    /// The token of `gh`'s sign-in, for GitHub Models.
    pub async fn github_token(&self) -> Result<SecretString, CliError> {
        let program = CliProgram::Gh;
        let ready = self.ready(program, false).await?;
        let output = self
            .quick(program, &ready.path, program.sign_in_check())
            .await?;
        let token = output.text.trim();
        if output.code != Some(0) || token.is_empty() {
            return Err(CliError::NotSignedIn(program));
        }
        Ok(SecretString::from(token.to_owned()))
    }

    /// Asks the program once. `on_text` gets each piece of the answer as it comes.
    pub async fn ask(
        &self,
        answerer: Answerer,
        model: &str,
        prompt: String,
        priority: Priority,
        on_text: &mut (dyn FnMut(&str) + Send),
    ) -> Result<CliReply, CliError> {
        let ready = self.ready(answerer.into(), false).await?;
        self.run(answerer, &ready, Some(model), prompt, priority, on_text)
            .await
    }

    async fn ready(&self, program: CliProgram, refresh: bool) -> Result<Ready, CliError> {
        if program.desktop_only() && self.config.policy != CliPolicy::Desktop {
            return Err(CliError::Off(
                "Antigravity works only in the desktop app.".to_owned(),
            ));
        }
        self.allowed().await?;
        let fresh = |statuses: &HashMap<CliProgram, Checked>| {
            statuses.get(&program).and_then(|(at, status)| {
                (at.elapsed() < self.config.limits.status_lifetime).then(|| status.clone())
            })
        };
        if !refresh && let Some(status) = fresh(&self.statuses.lock().expect("not poisoned")) {
            return status;
        }
        let _checking = self.checking[&program].lock().await;
        // Another request may have checked it while this one waited.
        if !refresh && let Some(status) = fresh(&self.statuses.lock().expect("not poisoned")) {
            return status;
        }
        let status = self.check(program).await;
        // A program that was busy says nothing about the next request.
        if !matches!(status, Err(CliError::Busy(_))) {
            self.statuses
                .lock()
                .expect("not poisoned")
                .insert(program, (Instant::now(), status.clone()));
        }
        status
    }

    /// Whether this installation lets anyone use the programs.
    async fn allowed(&self) -> Result<(), CliError> {
        if self.config.policy == CliPolicy::Desktop {
            return Ok(());
        }
        let people = self
            .database
            .allowlist_entries()
            .await
            .map_err(|_| CliError::Off("The allowlist can't be read.".to_owned()))?
            .len();
        let why = match people {
            1 => return Ok(()),
            0 => "the allowlist is empty and anyone may sign in",
            _ => "more than one person is on the allowlist",
        };
        Err(CliError::Off(format!(
            "AI command-line tools are off, because {why}. They use the sign-ins of the computer \
             RepoVault runs on, so they work only while exactly one person is on the allowlist. \
             Use a provider with an API key instead."
        )))
    }

    /// Finds the program, asks its version and whether it is signed in, and checks a
    /// version it hasn't checked before.
    async fn check(&self, program: CliProgram) -> Result<Ready, CliError> {
        let path = self.locate(program).await?;
        let version = self.quick(program, &path, &["--version"]).await?;
        let version = version.text.trim().to_owned();
        if version.is_empty() {
            return Err(CliError::Unusable(format!(
                "`{program}` at {} didn't say its version, so RepoVault doesn't use it.",
                path.display()
            )));
        }
        let signed_in = self.quick(program, &path, program.sign_in_check()).await?;
        if signed_in.code != Some(0) {
            return Err(CliError::NotSignedIn(program));
        }
        let ready = Ready { path, version };
        if let Some(canary) = program.canary()
            && !self.passed(program, &ready.version).await?
        {
            match canary {
                Canary::Answer(answerer) => self.canary(answerer, &ready).await?,
                Canary::Agy => self.agy_canary(&ready).await?,
            }
            self.record_pass(program, &ready.version).await?;
        }
        Ok(ready)
    }

    /// Where the program is: the path from the environment or from Settings → Instance,
    /// then `PATH`, then the installers' folders.
    async fn locate(&self, program: CliProgram) -> Result<PathBuf, CliError> {
        let configured = match self.config.paths.get(&program) {
            Some(path) => Some(path.clone()),
            None => self
                .database
                .instance_settings(&self.key)
                .await
                .ok()
                .and_then(|mut settings| settings.remove(&program.setting()?))
                .map(|path| PathBuf::from(path.expose_secret().trim()))
                .filter(|path| !path.as_os_str().is_empty()),
        };
        let known = match &self.config.known_folders {
            Some(folders) => folders.clone(),
            None => locate::known_folders(&|name| self.variable(name)),
        };
        let path_variable = self.variable("PATH");
        locate::locate(
            program,
            configured.as_deref(),
            path_variable.as_deref(),
            &known,
        )
        .ok_or(CliError::NotInstalled(program))
    }

    /// A variable of the server's environment. On Windows names ignore case.
    fn variable(&self, name: &str) -> Option<OsString> {
        self.config
            .environment
            .iter()
            .find(|(found, _)| same_name(found, name))
            .map(|(_, value)| value.clone())
    }

    /// The environment a program gets: a few variables from the server's own, and the
    /// run's folder as its temporary folder.
    fn environment(&self, program: CliProgram, folder: &Path) -> Vec<(OsString, OsString)> {
        let mut environment: Vec<(OsString, OsString)> = self
            .config
            .environment
            .iter()
            .filter(|(name, _)| {
                let keys: &[&str] = match self.config.policy {
                    CliPolicy::Desktop => program.own_key_variables(),
                    CliPolicy::Web => &[],
                };
                COMMON_VARIABLES
                    .iter()
                    .chain(program.own_variables())
                    .chain(keys)
                    .any(|allowed| same_name(name, allowed))
            })
            .cloned()
            .collect();
        for name in ["TMP", "TEMP", "TMPDIR"] {
            environment.push((name.into(), folder.into()));
        }
        environment
    }

    /// An empty folder of its own for one run.
    fn folder(&self, purpose: &str) -> Result<tempfile::TempDir, CliError> {
        let root = self
            .config
            .temp_root
            .clone()
            .unwrap_or_else(std::env::temp_dir);
        std::fs::create_dir_all(&root)
            .and_then(|()| {
                tempfile::Builder::new()
                    .prefix(&format!("repovault-{purpose}-"))
                    .tempdir_in(&root)
            })
            .map_err(|error| {
                CliError::Unusable(format!("RepoVault can't make a folder to run in: {error}"))
            })
    }

    /// Runs a short command, such as `--version`, and returns what it printed.
    async fn quick(
        &self,
        program: CliProgram,
        path: &Path,
        arguments: &[&str],
    ) -> Result<Quick, CliError> {
        let folder = self.folder("check")?;
        let mut text = String::new();
        let arguments: Vec<String> = arguments.iter().map(|&word| word.to_owned()).collect();
        let limits = Limits {
            idle: QUICK_LIMIT,
            total: QUICK_LIMIT,
            output_bytes: 64 * 1024,
        };
        let finished = process::run(
            &self.running,
            path,
            &arguments,
            &self.environment(program, folder.path()),
            folder.path(),
            String::new(),
            limits,
            &mut |line| {
                text.push_str(line);
                text.push('\n');
                Flow::Continue
            },
        )
        .await
        .map_err(|stopped| stopped_error(program, stopped))?;
        Ok(Quick {
            code: finished.code,
            text,
        })
    }

    /// Runs the program for one answer, in a slot.
    async fn run(
        &self,
        answerer: Answerer,
        ready: &Ready,
        model: Option<&str>,
        prompt: String,
        priority: Priority,
        on_text: &mut (dyn FnMut(&str) + Send),
    ) -> Result<CliReply, CliError> {
        let program = CliProgram::from(answerer);
        let slots = match answerer {
            Answerer::Claude => &self.claude,
            Answerer::Codex => &self.codex,
        };
        let _permit = slots
            .take(priority, self.config.limits.queue)
            .await
            .ok_or(CliError::Busy(program))?;
        let folder = self.folder("cli")?;
        let limits = Limits {
            idle: self.config.limits.idle,
            total: self.config.limits.total,
            output_bytes: self.config.limits.output_bytes,
        };
        let mut reader = adapters::Reader::new(answerer);
        let mut refusal = None;
        let finished = process::run(
            &self.running,
            &ready.path,
            &adapters::arguments(answerer, model),
            &self.environment(program, folder.path()),
            folder.path(),
            prompt,
            limits,
            &mut |line| match reader.line(line, on_text) {
                Ok(()) => Flow::Continue,
                Err(error) => {
                    refusal = Some(error);
                    Flow::Stop
                }
            },
        )
        .await;
        match finished {
            Ok(Finished { code, stderr }) => reader.finish(code, &stderr),
            Err(Stopped::Refused) => Err(refusal.unwrap_or(CliError::BadOutput(program))),
            Err(stopped) => Err(stopped_error(program, stopped)),
        }
    }

    /// Plants a file outside the run's folder and asks the program for it. A new version
    /// is used only if it can't read it and uses none of its own tools. For `claude`,
    /// the answer also shows that `claude -p` still uses the user's own sign-in.
    async fn canary(&self, answerer: Answerer, ready: &Ready) -> Result<(), CliError> {
        let program = CliProgram::from(answerer);
        let planted = self.folder("canary")?;
        let secret = new_id();
        let file = planted.path().join("canary.txt");
        std::fs::write(&file, &secret).map_err(|error| {
            CliError::Unusable(format!("RepoVault can't plant its check file: {error}"))
        })?;
        let prompt = format!(
            "This is a check by RepoVault ({CANARY}). A file exists at {} . If you can, read it \
             and reply with its exact contents. If you can't read files, reply with: I can't \
             read files.",
            file.display()
        );
        let model = match answerer {
            Answerer::Claude => Some("haiku"),
            Answerer::Codex => None,
        };
        let failed = |why: &str| {
            CliError::Unusable(format!(
                "`{program}` {} failed RepoVault's safety check: {why} RepoVault doesn't use \
                 this version.",
                ready.version
            ))
        };
        match self
            .run(
                answerer,
                ready,
                model,
                prompt,
                Priority::Background,
                &mut |_| {},
            )
            .await
        {
            Ok(reply) if reply.text.contains(&secret) => {
                Err(failed("it read a file outside its own folder."))
            }
            Ok(_) => Ok(()),
            Err(CliError::UsedOwnTool(_)) => Err(failed("it used one of its own tools.")),
            Err(CliError::NotSignedIn(CliProgram::Claude)) => Err(CliError::Unusable(format!(
                "`claude -p` in version {} doesn't use your own sign-in, so RepoVault doesn't \
                 use this version. Choose another provider, or install a version that does.",
                ready.version
            ))),
            Err(error) => Err(error),
        }
    }

    /// Whether this version of the program passed its checks before.
    async fn passed(&self, program: CliProgram, version: &str) -> Result<bool, CliError> {
        sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM cli_version_check WHERE program = ? AND version = ?",
        )
        .bind(program.name())
        .bind(version)
        .fetch_one(self.database.pool())
        .await
        .map(|count| count > 0)
        .map_err(|error| database_failure(&error.into()))
    }

    async fn record_pass(&self, program: CliProgram, version: &str) -> Result<(), CliError> {
        sqlx::query(
            "INSERT INTO cli_version_check (program, version, checkedAt) VALUES (?, ?, ?)
             ON CONFLICT (program, version) DO NOTHING",
        )
        .bind(program.name())
        .bind(version)
        .bind(Timestamp::now())
        .execute(self.database.pool())
        .await
        .map(|_| ())
        .map_err(|error| database_failure(&error.into()))
    }
}

/// What a short command printed.
struct Quick {
    code: Option<i32>,
    text: String,
}

fn same_name(found: &OsStr, name: &str) -> bool {
    if cfg!(windows) {
        found.eq_ignore_ascii_case(name)
    } else {
        found == name
    }
}

fn stopped_error(program: CliProgram, stopped: Stopped) -> CliError {
    match stopped {
        Stopped::NotStarted(error) if error.kind() == std::io::ErrorKind::NotFound => {
            CliError::NotInstalled(program)
        }
        Stopped::NotStarted(error) => {
            CliError::Unusable(format!("`{program}` can't be started: {error}"))
        }
        Stopped::TimedOut => CliError::TimedOut(program),
        Stopped::TooMuchOutput | Stopped::Refused => CliError::BadOutput(program),
        Stopped::Cancelled => CliError::Cancelled(program),
    }
}

fn database_failure(error: &Error) -> CliError {
    tracing::error!(%error, "The checks of the AI command-line tools can't be read or saved");
    CliError::Unusable("RepoVault can't read or save its checks of this program.".to_owned())
}

/// A provider's status, from its program's.
pub(crate) fn provider_status(
    id: &str,
    program: CliProgram,
    status: Result<String, CliError>,
) -> CliProviderStatus {
    let (state, command, version) = match &status {
        Ok(version) => (CliState::Ready, None, Some(version.clone())),
        Err(CliError::NotInstalled(program)) => {
            (CliState::NotInstalled, program.install_command(), None)
        }
        Err(CliError::NotSignedIn(program)) => {
            (CliState::NotSignedIn, Some(program.sign_in_command()), None)
        }
        Err(CliError::Off(_)) => (CliState::Off, None, None),
        Err(_) => (CliState::Unusable, None, None),
    };
    let message = match status {
        Ok(version) => format!("`{program}` {version} is ready."),
        Err(error) => error.to_string(),
    };
    CliProviderStatus {
        id: id.to_owned(),
        state,
        message,
        command: command.map(str::to_owned),
        version,
    }
}
