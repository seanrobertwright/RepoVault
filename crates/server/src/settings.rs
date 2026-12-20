//! The values the program needs to start. Each comes from a flag, an environment
//! variable or a default, in that order. The keys have no flag.

use std::{
    env::{self, VarError},
    net::{IpAddr, SocketAddr},
    path::PathBuf,
};

use clap::Args;
use repovault_core::{
    Allowlist, DefaultKeys, DeploymentMode, InstanceSetting, InvalidEntry, MasterKey, OldFieldKey,
};
use repovault_server::{
    ALLOWLIST_VARIABLE, CALLBACK_PATH, Environment, check_instance_setting, instance_variable,
};
use secrecy::SecretString;
use tracing::level_filters::LevelFilter;
use url::Url;

/// Where a setting's value comes from, and what it must be.
struct Setting<'a> {
    /// Without the dashes.
    flag: &'static str,
    /// The first one that is set applies.
    variables: &'static [&'static str],
    default: &'a str,
    expected: &'static str,
}

const DATA_DIR: Setting = Setting {
    flag: "data-dir",
    variables: &["REPOVAULT_DATA_DIR"],
    default: "/app/data",
    expected: "a folder",
};
const UI_DIR: Setting = Setting {
    flag: "ui-dir",
    variables: &["REPOVAULT_UI_DIR"],
    default: "dist",
    expected: "a folder",
};
const BIND_ADDRESS: Setting = Setting {
    flag: "bind-address",
    variables: &["REPOVAULT_BIND_ADDRESS"],
    default: "127.0.0.1",
    expected: "an IP address, such as 127.0.0.1 or 0.0.0.0",
};
const PORT: Setting = Setting {
    flag: "port",
    variables: &["REPOVAULT_PORT"],
    default: "6809",
    expected: "a number from 1 to 65535",
};
/// `<PORT>` in the default stands for the port that applies.
const PUBLIC_URL: Setting = Setting {
    flag: "public-url",
    variables: &["REPOVAULT_PUBLIC_URL", "NEXTAUTH_URL"],
    default: "http://localhost:<PORT>",
    expected: "an http or https address without a path, such as https://repovault.example.com",
};
const LOG_LEVEL: Setting = Setting {
    flag: "log-level",
    variables: &["LOG_LEVEL"],
    default: "info",
    expected: "error, warn, info or debug",
};

// These have no flag, because other users can see a program's flags.
const MASTER_KEY: &str = "REPOVAULT_MASTER_KEY";
const OLD_FIELD_KEY: &str = "AI_ENCRYPTION_KEY";
/// The GitHub OAuth App, under its names and the ones the Next.js version read.
const GITHUB_CLIENT_ID: [&str; 2] = ["GITHUB_CLIENT_ID", "GITHUB_ID"];
const GITHUB_CLIENT_SECRET: [&str; 2] = ["GITHUB_CLIENT_SECRET", "GITHUB_SECRET"];
/// GitHub logins and numeric IDs, separated by commas. When it is set, it replaces the
/// allowlist saved on the Settings → Instance page each time the server starts. Empty
/// counts as not set, because `.env.example` sets it empty.
const ALLOWLIST: &str = ALLOWLIST_VARIABLE;
/// For tests only: a server on this computer that stands in for GitHub and the AI
/// providers.
const TEST_UPSTREAM: &str = "REPOVAULT_TEST_UPSTREAM_URL";
/// `remote` when people reach the server over the internet. It then offers no AI provider
/// that uses the host's own sign-ins, and no private AI address.
const DEPLOYMENT_MODE: &str = "DEPLOYMENT_MODE";
/// The Next.js version's name for the public address, which still works.
const OLD_PUBLIC_URL: &str = "NEXTAUTH_URL";
/// Settings of the Next.js version and its Python agent that do nothing now.
const IGNORED: [&str; 6] = [
    "DATABASE_URL",
    "NEXTAUTH_SECRET",
    "AUTH_SECRET",
    "AUTH_TRUST_HOST",
    "PYTHON_AGENT_URL",
    "PYTHON_AGENT_TOKEN",
];
/// Where the Python agent took a `claude` sign-in from. Nothing reads it now.
const CLAUDE_CREDENTIALS: &str = "CLAUDE_OAUTH_CREDENTIALS";

// Read as text, so that a bad flag and a bad variable get the same message.
#[derive(Args)]
pub struct Flags {
    #[arg(long = DATA_DIR.flag, global = true, value_name = "FOLDER")]
    #[arg(help = DATA_DIR.help("The folder for the database and everything else RepoVault keeps"))]
    data_dir: Option<String>,

    #[arg(long = UI_DIR.flag, global = true, value_name = "FOLDER")]
    #[arg(help = UI_DIR.help("The folder with the built UI"))]
    ui_dir: Option<String>,

    #[arg(long = BIND_ADDRESS.flag, global = true, value_name = "IP")]
    #[arg(help = BIND_ADDRESS.help("The IP address to listen on"))]
    bind_address: Option<String>,

    #[arg(long = PORT.flag, global = true)]
    #[arg(help = PORT.help("The port to listen on"))]
    port: Option<String>,

    #[arg(long = PUBLIC_URL.flag, global = true, value_name = "URL")]
    #[arg(help = PUBLIC_URL.help("The address people open in their browser"))]
    public_url: Option<String>,

    #[arg(long = LOG_LEVEL.flag, global = true, value_name = "LEVEL")]
    #[arg(help = LOG_LEVEL.help("How much to log: error, warn, info or debug"))]
    log_level: Option<String>,
}

pub struct Settings {
    pub data_dir: Sourced<PathBuf>,
    pub ui_dir: Sourced<PathBuf>,
    pub bind_address: Sourced<IpAddr>,
    pub port: Sourced<u16>,
    /// The scheme, host and port, without a path.
    pub public_url: String,
    pub log_level: LevelFilter,
    /// Without one, the key file in the data folder applies.
    pub master_key: Option<MasterKey>,
    /// The key of fields that the TypeScript code saved.
    pub old_field_key: Option<OldFieldKey>,
    pub github_client_id: String,
    pub github_client_secret: SecretString,
    /// From [`ALLOWLIST`], when it names anyone. Otherwise the saved allowlist applies.
    pub allowlist: Option<Allowlist>,
    /// The instance settings that environment variables set.
    pub instance: Environment,
    pub test_upstream: Option<Url>,
    pub deployment_mode: DeploymentMode,
    /// AI keys that everyone may use. No flag, like the other keys.
    pub default_ai_keys: DefaultKeys,
    /// The old settings that are set, to warn about once the log is ready.
    pub old: OldSettings,
}

/// Settings of the Next.js version that are set. None of their values is kept.
#[derive(Default)]
pub struct OldSettings {
    /// [`OLD_PUBLIC_URL`] gave the public address.
    pub public_url_alias: bool,
    /// The names of those that do nothing, in a fixed order.
    pub ignored: Vec<&'static str>,
    /// [`CLAUDE_CREDENTIALS`] is set.
    pub claude_credentials: bool,
}

impl OldSettings {
    fn read(public_url_source: &str) -> Result<Self, InvalidSetting> {
        let set = |name: &str| -> Result<bool, InvalidSetting> {
            Ok(variable(name)?.is_some_and(|value| !value.trim().is_empty()))
        };
        let public_url_alias = public_url_source == OLD_PUBLIC_URL;
        let mut ignored = Vec::new();
        if !public_url_alias && set(OLD_PUBLIC_URL)? {
            ignored.push(OLD_PUBLIC_URL);
        }
        for name in IGNORED {
            if set(name)? {
                ignored.push(name);
            }
        }
        Ok(Self {
            public_url_alias,
            ignored,
            claude_credentials: set(CLAUDE_CREDENTIALS)?,
        })
    }

    /// Logs a warning for each kind of old setting that is set, without their values.
    pub fn warn(&self) {
        if self.public_url_alias {
            tracing::warn!(
                "{OLD_PUBLIC_URL} sets the public address. It still works, but rename it to {}.",
                PUBLIC_URL.variables[0]
            );
        }
        if !self.ignored.is_empty() {
            tracing::warn!(
                "These settings do nothing now, so remove them: {}.",
                self.ignored.join(", ")
            );
        }
        if self.claude_credentials {
            tracing::warn!(
                "{CLAUDE_CREDENTIALS} does nothing now, so remove it. To use claude, sign it in \
                 where the server runs with `claude auth login`, in Docker with \
                 `docker compose exec app claude auth login`."
            );
        }
    }
}

/// A value, and the setting to name when it turns out not to work.
pub struct Sourced<T> {
    pub value: T,
    /// The flag or variable it came from. For a default, the variable that replaces it.
    pub source: String,
}

#[derive(Debug, thiserror::Error)]
pub enum InvalidSetting {
    #[error("{0} is empty. Give it a value, or remove it to use the default.")]
    Empty(String),
    #[error("{0} isn't valid text.")]
    NotText(String),
    #[error("{name} is {value:?}, but it must be {expected}.")]
    Malformed {
        name: String,
        value: String,
        expected: &'static str,
    },
    /// Must not show the value.
    #[error("{MASTER_KEY}: {0}.")]
    MasterKey(repovault_core::Error),
    #[error(
        "Signing in needs a GitHub OAuth App. Set {} (or {}) to its client ID and {} (or {}) to \
         its client secret. Its callback URL must be {callback}.",
        GITHUB_CLIENT_ID[0], GITHUB_CLIENT_ID[1], GITHUB_CLIENT_SECRET[0], GITHUB_CLIENT_SECRET[1]
    )]
    MissingGitHubApp { callback: String },
    #[error("{ALLOWLIST}: {0}. Separate GitHub logins and numeric IDs with commas.")]
    Allowlist(InvalidEntry),
    /// Must not show the value.
    #[error("{name} is set, but it must be {expected}.")]
    MalformedSecret {
        name: &'static str,
        expected: &'static str,
    },
    #[error(
        "{ALLOWLIST} is empty and no allowlist is saved, which lets anyone with a GitHub account \
         sign in, and {setting} is {address}, which other computers can reach. Set {ALLOWLIST} \
         to the GitHub logins or numeric IDs of the people who may sign in, or listen on \
         127.0.0.1."
    )]
    OpenToEveryone { setting: String, address: IpAddr },
    #[error("{TEST_UPSTREAM} is {0:?}, but it must be an http address on 127.0.0.1 or localhost.")]
    TestUpstream(String),
    #[error("{DEPLOYMENT_MODE} is {0:?}, but it must be local or remote.")]
    DeploymentMode(String),
}

impl Settings {
    pub fn read(flags: Flags) -> Result<Self, InvalidSetting> {
        let port: Sourced<u16> = PORT.read(flags.port, |value| {
            value.parse().ok().filter(|port| *port != 0)
        })?;
        let public_url = PUBLIC_URL
            .default
            .replace("<PORT>", &port.value.to_string());
        let public_url = Setting {
            default: &public_url,
            ..PUBLIC_URL
        };
        let public_url = public_url.read(flags.public_url, parse_origin)?;
        let old = OldSettings::read(&public_url.source)?;
        let public_url = public_url.value;
        let callback = format!("{public_url}{CALLBACK_PATH}");
        let github = |names: [&str; 2]| -> Result<Option<String>, InvalidSetting> {
            for name in names {
                if let Some(value) = variable(name)?.filter(|value| !value.trim().is_empty()) {
                    return Ok(Some(value.trim().to_owned()));
                }
            }
            Ok(None)
        };
        let (Some(github_client_id), Some(github_client_secret)) =
            (github(GITHUB_CLIENT_ID)?, github(GITHUB_CLIENT_SECRET)?)
        else {
            return Err(InvalidSetting::MissingGitHubApp { callback });
        };
        let bind_address: Sourced<IpAddr> =
            BIND_ADDRESS.read(flags.bind_address, |value| value.parse().ok())?;
        let allowlist = Allowlist::parse(&variable(ALLOWLIST)?.unwrap_or_default())
            .map_err(InvalidSetting::Allowlist)?;
        let allowlist = (!allowlist.is_empty()).then_some(allowlist);
        Ok(Self {
            data_dir: DATA_DIR.read(flags.data_dir, |value| Some(value.into()))?,
            ui_dir: UI_DIR.read(flags.ui_dir, |value| Some(value.into()))?,
            bind_address,
            port,
            public_url,
            log_level: LOG_LEVEL.read(flags.log_level, parse_log_level)?.value,
            master_key: read_master_key()?,
            // `.env.example` sets an empty one, and the TypeScript code ignores that.
            old_field_key: variable(OLD_FIELD_KEY)?
                .filter(|text| !text.is_empty())
                .map(|text| OldFieldKey::new(&text)),
            github_client_id,
            github_client_secret: github_client_secret.into(),
            instance: read_instance_settings(allowlist.is_some())?,
            allowlist,
            test_upstream: read_test_upstream()?,
            deployment_mode: read_deployment_mode()?,
            default_ai_keys: read_default_ai_keys()?,
            old,
        })
    }

    /// Refuses an empty allowlist, which lets everyone in, unless only this computer can
    /// reach the server. `saved_is_empty` says whether the saved allowlist that applies
    /// is empty.
    pub fn refuse_open_to_everyone(&self, saved_is_empty: bool) -> Result<(), InvalidSetting> {
        if saved_is_empty && !self.bind_address.value.is_loopback() {
            return Err(InvalidSetting::OpenToEveryone {
                setting: self.bind_address.source.clone(),
                address: self.bind_address.value,
            });
        }
        Ok(())
    }

    pub fn address(&self) -> SocketAddr {
        SocketAddr::new(self.bind_address.value, self.port.value)
    }
}

impl Setting<'_> {
    fn help(&self, purpose: &str) -> String {
        let variables = self.variables.join(", ");
        format!("{purpose} [env: {variables}] [default: {}]", self.default)
    }

    /// Finds the value that applies and parses it.
    fn read<T>(
        &self,
        given: Option<String>,
        parse: impl FnOnce(&str) -> Option<T>,
    ) -> Result<Sourced<T>, InvalidSetting> {
        let Sourced { value, source } = self.find(given)?;
        if value.trim().is_empty() {
            return Err(InvalidSetting::Empty(source));
        }
        match parse(&value) {
            Some(value) => Ok(Sourced { value, source }),
            None => Err(InvalidSetting::Malformed {
                name: source,
                value,
                expected: self.expected,
            }),
        }
    }

    fn find(&self, given: Option<String>) -> Result<Sourced<String>, InvalidSetting> {
        if let Some(value) = given {
            let source = format!("--{}", self.flag);
            return Ok(Sourced { value, source });
        }
        for name in self.variables {
            if let Some(value) = variable(name)? {
                let source = (*name).to_owned();
                return Ok(Sourced { value, source });
            }
        }
        Ok(Sourced {
            value: self.default.to_owned(),
            source: self.variables[0].to_owned(),
        })
    }
}

fn variable(name: &str) -> Result<Option<String>, InvalidSetting> {
    match env::var(name) {
        Ok(value) => Ok(Some(value)),
        Err(VarError::NotPresent) => Ok(None),
        Err(VarError::NotUnicode(_)) => Err(InvalidSetting::NotText(name.to_owned())),
    }
}

fn read_master_key() -> Result<Option<MasterKey>, InvalidSetting> {
    match variable(MASTER_KEY)? {
        None => Ok(None),
        Some(text) if text.trim().is_empty() => Err(InvalidSetting::Empty(MASTER_KEY.to_owned())),
        Some(text) => MasterKey::parse(&text)
            .map(Some)
            .map_err(InvalidSetting::MasterKey),
    }
}

/// The instance settings that environment variables set. An empty one counts as not set,
/// because `.env.example` leaves several empty.
fn read_instance_settings(allowlist: bool) -> Result<Environment, InvalidSetting> {
    let mut environment = Environment {
        allowlist,
        ..Environment::default()
    };
    for setting in InstanceSetting::ALL {
        let name = instance_variable(setting);
        let Some(value) = variable(name)?.filter(|value| !value.trim().is_empty()) else {
            continue;
        };
        let value = check_instance_setting(setting, &value).map_err(|expected| {
            if setting.is_secret() {
                InvalidSetting::MalformedSecret { name, expected }
            } else {
                InvalidSetting::Malformed {
                    name: name.to_owned(),
                    value,
                    expected,
                }
            }
        })?;
        environment.values.insert(setting, value.into());
    }
    Ok(environment)
}

/// Empty or unset is `local`, as in the Next.js version.
fn read_deployment_mode() -> Result<DeploymentMode, InvalidSetting> {
    match variable(DEPLOYMENT_MODE)?.as_deref().map(str::trim) {
        None | Some("" | "local") => Ok(DeploymentMode::Local),
        Some("remote") => Ok(DeploymentMode::Remote),
        Some(other) => Err(InvalidSetting::DeploymentMode(other.to_owned())),
    }
}

fn read_default_ai_keys() -> Result<DefaultKeys, InvalidSetting> {
    for (name, _) in DefaultKeys::VARIABLES {
        variable(name)?;
    }
    Ok(DefaultKeys::read(|name| env::var(name).ok()))
}

fn read_test_upstream() -> Result<Option<Url>, InvalidSetting> {
    let Some(text) = variable(TEST_UPSTREAM)? else {
        return Ok(None);
    };
    Url::parse(&text)
        .ok()
        .filter(|url| {
            url.scheme() == "http"
                && matches!(url.host_str(), Some("127.0.0.1" | "localhost"))
                && url.path() == "/"
        })
        .map(Some)
        .ok_or(InvalidSetting::TestUpstream(text))
}

/// Accepts only a scheme, host and port, because the UI and the API are always at the
/// root of their address.
fn parse_origin(value: &str) -> Option<String> {
    let url = Url::parse(value).ok()?;
    let only_origin = url.path() == "/"
        && url.query().is_none()
        && url.fragment().is_none()
        && url.username().is_empty()
        && url.password().is_none();
    (matches!(url.scheme(), "http" | "https") && only_origin)
        .then(|| url.origin().ascii_serialization())
}

fn parse_log_level(value: &str) -> Option<LevelFilter> {
    match value {
        "error" => Some(LevelFilter::ERROR),
        "warn" => Some(LevelFilter::WARN),
        "info" => Some(LevelFilter::INFO),
        "debug" => Some(LevelFilter::DEBUG),
        _ => None,
    }
}
