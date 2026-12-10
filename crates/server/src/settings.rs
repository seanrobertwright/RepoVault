//! The values the program needs to start. Each comes from a flag, an environment
//! variable or a default, in that order.

use std::{
    env::{self, VarError},
    net::{IpAddr, Ipv4Addr, SocketAddr},
    path::PathBuf,
};

use clap::Args;
use tracing::level_filters::LevelFilter;
use url::Url;

// Read as text, so that a bad flag and a bad variable get the same message.
#[derive(Args)]
pub struct Flags {
    /// The folder for the database and everything else RepoVault keeps
    /// [env: REPOVAULT_DATA_DIR] [default: /app/data]
    #[arg(long, global = true, value_name = "FOLDER")]
    data_dir: Option<String>,

    /// The folder with the built UI [env: REPOVAULT_UI_DIR] [default: dist]
    #[arg(long, global = true, value_name = "FOLDER")]
    ui_dir: Option<String>,

    /// The IP address to listen on [env: REPOVAULT_BIND_ADDRESS] [default: 127.0.0.1]
    #[arg(long, global = true, value_name = "IP")]
    bind_address: Option<String>,

    /// The port to listen on [env: REPOVAULT_PORT] [default: 6809]
    #[arg(long, global = true)]
    port: Option<String>,

    /// The address people open in their browser [env: REPOVAULT_PUBLIC_URL, NEXTAUTH_URL]
    /// [default: http://localhost:<PORT>]
    #[arg(long, global = true, value_name = "URL")]
    public_url: Option<String>,

    /// How much to log: error, warn, info or debug [env: LOG_LEVEL] [default: info]
    #[arg(long, global = true, value_name = "LEVEL")]
    log_level: Option<String>,
}

pub struct Settings {
    pub data_dir: PathBuf,
    pub ui_dir: PathBuf,
    pub address: SocketAddr,
    /// The scheme, host and port, without a path.
    pub public_url: String,
    pub log_level: LevelFilter,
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
}

impl Settings {
    pub fn read(flags: Flags) -> Result<Self, InvalidSetting> {
        let ip = read(
            ("--bind-address", flags.bind_address),
            &["REPOVAULT_BIND_ADDRESS"],
            "an IP address, such as 127.0.0.1 or 0.0.0.0",
            |value| value.parse().ok(),
        )?
        .unwrap_or(IpAddr::V4(Ipv4Addr::LOCALHOST));
        let port = read(
            ("--port", flags.port),
            &["REPOVAULT_PORT"],
            "a number from 1 to 65535",
            |value| value.parse().ok().filter(|port| *port != 0),
        )?
        .unwrap_or(6809);
        let public_url = read(
            ("--public-url", flags.public_url),
            &["REPOVAULT_PUBLIC_URL", "NEXTAUTH_URL"],
            "an http or https address without a path, such as https://repovault.example.com",
            parse_origin,
        )?
        .unwrap_or_else(|| format!("http://localhost:{port}"));

        Ok(Self {
            data_dir: read_folder(("--data-dir", flags.data_dir), "REPOVAULT_DATA_DIR")?
                .unwrap_or_else(|| "/app/data".into()),
            ui_dir: read_folder(("--ui-dir", flags.ui_dir), "REPOVAULT_UI_DIR")?
                .unwrap_or_else(|| "dist".into()),
            address: SocketAddr::new(ip, port),
            public_url,
            log_level: read(
                ("--log-level", flags.log_level),
                &["LOG_LEVEL"],
                "error, warn, info or debug",
                parse_log_level,
            )?
            .unwrap_or(LevelFilter::INFO),
        })
    }
}

/// Finds a value and parses it. `None` means that it isn't set anywhere.
fn read<T>(
    (flag, given): (&str, Option<String>),
    variables: &[&str],
    expected: &'static str,
    parse: impl FnOnce(&str) -> Option<T>,
) -> Result<Option<T>, InvalidSetting> {
    let Some((name, value)) = find(flag, given, variables)? else {
        return Ok(None);
    };
    if value.trim().is_empty() {
        return Err(InvalidSetting::Empty(name));
    }
    match parse(&value) {
        Some(parsed) => Ok(Some(parsed)),
        None => Err(InvalidSetting::Malformed {
            name,
            value,
            expected,
        }),
    }
}

/// The value that applies, and the name of the flag or variable it came from.
fn find(
    flag: &str,
    given: Option<String>,
    variables: &[&str],
) -> Result<Option<(String, String)>, InvalidSetting> {
    if let Some(value) = given {
        return Ok(Some((flag.to_owned(), value)));
    }
    for name in variables {
        match env::var(name) {
            Ok(value) => return Ok(Some(((*name).to_owned(), value))),
            Err(VarError::NotPresent) => {}
            Err(VarError::NotUnicode(_)) => {
                return Err(InvalidSetting::NotText((*name).to_owned()));
            }
        }
    }
    Ok(None)
}

fn read_folder(
    flag: (&str, Option<String>),
    variable: &str,
) -> Result<Option<PathBuf>, InvalidSetting> {
    read(flag, &[variable], "a folder", |value| Some(value.into()))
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
