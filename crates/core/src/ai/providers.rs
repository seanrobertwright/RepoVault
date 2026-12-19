//! The AI providers a user can choose, and the addresses they may send prompts to.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

use serde::Serialize;
use specta::Type;
use url::{Host, Url};

use super::cli::{Answerer, CliPolicy, CliProgram};

/// Where the server runs. `remote` means other people can reach it over the internet, so
/// it offers no provider that uses the host's own sign-ins, and no private address.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum DeploymentMode {
    #[default]
    Local,
    Remote,
}

/// How RepoVault talks to a provider.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Api {
    None,
    Anthropic,
    /// The OpenAI chat completions API, at this address unless the user gives another.
    OpenAi {
        default_endpoint: &'static str,
    },
    /// A program on the host that answers: `claude` or `codex`.
    Cli(Answerer),
    /// Antigravity (`agy`), through ACP, in Scout chat only.
    Agy,
    /// GitHub Models' OpenAI-compatible API, with the token of `gh`'s sign-in.
    GitHubModels,
}

impl Api {
    /// The program on the host that the provider needs: the one that answers, or `gh`
    /// for its sign-in.
    pub(crate) fn program(self) -> Option<CliProgram> {
        match self {
            Self::Cli(answerer) => Some(answerer.into()),
            Self::Agy => Some(CliProgram::Agy),
            Self::GitHubModels => Some(CliProgram::Gh),
            Self::None | Self::Anthropic | Self::OpenAi { .. } => None,
        }
    }
}

/// GitHub Models' address, as the Next.js version used.
pub(crate) const GITHUB_MODELS_ENDPOINT: &str = "https://models.inference.ai.azure.com";

/// One provider, as the settings page shows it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProviderDescriptor {
    /// What the settings store.
    pub id: &'static str,
    pub label: &'static str,
    /// For the status indicator.
    pub short_label: &'static str,
    /// Filled in when the user picks the provider. Only for providers whose address the
    /// user may change.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default_endpoint: Option<&'static str>,
    /// Used when the user leaves the model empty.
    pub default_model: &'static str,
    /// The models to choose from. Without them, the user types a model's name.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub models: Option<&'static [&'static str]>,
    pub auth_type: AuthType,
    pub is_cli_provider: bool,
    pub available_in_remote: bool,
    pub requires_api_key: bool,
    /// The key sent to a provider that needs none, such as a local server.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub placeholder_key: Option<&'static str>,
    pub endpoint_editable: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cli_description: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cli_env_var: Option<&'static str>,
    /// Still being tried out. The settings page says so.
    pub experimental: bool,
    /// It answers only in Scout chat, and is chosen as the chat provider. Everything
    /// else uses the main provider.
    pub chat_only: bool,
    /// Offered only in the desktop app.
    #[serde(skip)]
    pub(crate) desktop_only: bool,
    #[serde(skip)]
    pub(crate) api: Api,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum AuthType {
    ApiKey,
    Cli,
    None,
}

const NONE: ProviderDescriptor = ProviderDescriptor {
    id: "none",
    label: "Disabled",
    short_label: "Disabled",
    default_endpoint: None,
    default_model: "",
    models: None,
    auth_type: AuthType::None,
    is_cli_provider: false,
    available_in_remote: true,
    requires_api_key: false,
    placeholder_key: None,
    endpoint_editable: false,
    cli_description: None,
    cli_env_var: None,
    experimental: false,
    chat_only: false,
    desktop_only: false,
    api: Api::None,
};

/// OpenRouter's address.
const OPENROUTER_ENDPOINT: &str = "https://openrouter.ai/api/v1";

/// Where Ollama listens unless the user gives another address.
const LOCAL_ENDPOINT: &str = "http://localhost:11434/v1";

/// Google's OpenAI-compatible address for Gemini.
pub(crate) const GEMINI_ENDPOINT: &str = "https://generativelanguage.googleapis.com/v1beta/openai";

/// Every provider, in the order the settings page lists them. The Gemini CLI provider is
/// gone: migration 0005 moved its users to Gemini with an API key.
pub const PROVIDERS: &[ProviderDescriptor] = &[
    NONE,
    ProviderDescriptor {
        id: "anthropic",
        label: "Claude (API Key)",
        short_label: "Claude",
        default_model: "claude-sonnet-4-20250514",
        models: Some(&["claude-sonnet-4-20250514", "claude-haiku-4-20250506"]),
        auth_type: AuthType::ApiKey,
        requires_api_key: true,
        api: Api::Anthropic,
        ..NONE
    },
    ProviderDescriptor {
        id: "openai-compat",
        label: "OpenAI-compatible (API Key)",
        short_label: "OpenAI",
        default_model: "gpt-4o-mini",
        models: Some(&["gpt-4o", "gpt-4o-mini", "custom"]),
        auth_type: AuthType::ApiKey,
        requires_api_key: true,
        endpoint_editable: true,
        api: Api::OpenAi {
            default_endpoint: "https://api.openai.com/v1",
        },
        ..NONE
    },
    ProviderDescriptor {
        id: "openrouter",
        label: "OpenRouter (API Key)",
        short_label: "OpenRouter",
        default_endpoint: Some(OPENROUTER_ENDPOINT),
        default_model: "openai/gpt-4o-mini",
        auth_type: AuthType::ApiKey,
        requires_api_key: true,
        endpoint_editable: true,
        api: Api::OpenAi {
            default_endpoint: OPENROUTER_ENDPOINT,
        },
        ..NONE
    },
    ProviderDescriptor {
        id: "local",
        label: "Local AI (Ollama / LM Studio)",
        short_label: "Local AI",
        default_endpoint: Some(LOCAL_ENDPOINT),
        default_model: "llama3.1",
        placeholder_key: Some("ollama"),
        endpoint_editable: true,
        api: Api::OpenAi {
            default_endpoint: LOCAL_ENDPOINT,
        },
        ..NONE
    },
    ProviderDescriptor {
        id: "gemini",
        label: "Gemini (API Key)",
        short_label: "Gemini",
        default_model: "gemini-2.5-flash",
        models: Some(&["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"]),
        auth_type: AuthType::ApiKey,
        requires_api_key: true,
        api: Api::OpenAi {
            default_endpoint: GEMINI_ENDPOINT,
        },
        ..NONE
    },
    ProviderDescriptor {
        id: "codex-cli",
        label: "OpenAI Codex CLI",
        short_label: "Codex",
        default_model: super::cli::DEFAULT_MODEL,
        models: Some(&[super::cli::DEFAULT_MODEL, "gpt-5-codex", "gpt-5"]),
        auth_type: AuthType::Cli,
        is_cli_provider: true,
        available_in_remote: false,
        cli_description: Some(
            "Runs your own `codex` on the computer RepoVault runs on, with your own sign-in. \
             Its own tools are switched off. `default` leaves the model to `codex`.",
        ),
        api: Api::Cli(Answerer::Codex),
        ..NONE
    },
    ProviderDescriptor {
        id: "claude-cli",
        label: "Claude Code CLI",
        short_label: "Claude",
        default_model: "sonnet",
        models: Some(&["sonnet", "opus", "haiku"]),
        auth_type: AuthType::Cli,
        is_cli_provider: true,
        available_in_remote: false,
        cli_description: Some(
            "Runs your own `claude -p` on the computer RepoVault runs on, with your own \
             sign-in, including a Claude subscription. RepoVault never reads it. Its own tools \
             are switched off.",
        ),
        api: Api::Cli(Answerer::Claude),
        ..NONE
    },
    ProviderDescriptor {
        id: "github-copilot",
        label: "GitHub Models",
        short_label: "GitHub Models",
        default_model: "gpt-4o-mini",
        models: Some(&[
            "gpt-4o",
            "gpt-4o-mini",
            "claude-sonnet-4",
            "claude-sonnet-4.5",
            "gemini-2.5-pro",
            "gpt-4.1",
        ]),
        auth_type: AuthType::Cli,
        is_cli_provider: true,
        available_in_remote: false,
        cli_description: Some(
            "Uses the sign-in of your own GitHub CLI (`gh auth token`) on the computer \
             RepoVault runs on. In Docker, set GH_TOKEN in your environment.",
        ),
        cli_env_var: Some("GH_TOKEN"),
        api: Api::GitHubModels,
        ..NONE
    },
    ProviderDescriptor {
        id: "antigravity-cli",
        label: "Antigravity (experimental)",
        short_label: "Antigravity",
        default_model: super::cli::DEFAULT_MODEL,
        models: Some(&[super::cli::DEFAULT_MODEL]),
        auth_type: AuthType::Cli,
        is_cli_provider: true,
        available_in_remote: false,
        cli_description: Some(
            "Runs your own `agy` on this computer, with your own sign-in, for Scout chat \
             only. RepoVault never reads it. It may use RepoVault's read-only tools and \
             nothing else. Choose another provider for everything else.",
        ),
        experimental: true,
        chat_only: true,
        desktop_only: true,
        api: Api::Agy,
        ..NONE
    },
];

/// The provider with this ID, if it exists and the installation offers it.
pub(crate) fn provider(
    id: &str,
    mode: DeploymentMode,
    policy: CliPolicy,
) -> Option<&'static ProviderDescriptor> {
    offered_providers(mode, policy).find(|provider| provider.id == id)
}

/// The providers the mode offers, in order, without those offered only on desktop.
pub fn available_providers(
    mode: DeploymentMode,
) -> impl Iterator<Item = &'static ProviderDescriptor> {
    offered_providers(mode, CliPolicy::Web)
}

/// The providers the mode offers, in order, with those offered only on desktop when this
/// is the desktop app.
pub(crate) fn offered_providers(
    mode: DeploymentMode,
    policy: CliPolicy,
) -> impl Iterator<Item = &'static ProviderDescriptor> {
    PROVIDERS.iter().filter(move |provider| {
        (mode == DeploymentMode::Local || provider.available_in_remote)
            && (!provider.desktop_only || policy == CliPolicy::Desktop)
    })
}

/// Whether prompts may go to this address: `https`, or `http` to `localhost` or
/// `127.0.0.1`. In remote mode an `https` address may not be `localhost` or a private,
/// loopback, link-local or unspecified IP address either. Names aren't looked up, as in
/// the Next.js version.
pub fn is_allowed_endpoint(text: &str, mode: DeploymentMode) -> bool {
    let Ok(url) = Url::parse(text) else {
        return false;
    };
    match url.scheme() {
        "https" => {
            mode == DeploymentMode::Local || !url.host().is_some_and(|host| is_private(&host))
        }
        "http" => matches!(
            url.host(),
            Some(Host::Domain("localhost") | Host::Ipv4(Ipv4Addr::LOCALHOST))
        ),
        _ => false,
    }
}

fn is_private(host: &Host<&str>) -> bool {
    match host {
        Host::Domain(name) => *name == "localhost",
        Host::Ipv4(address) => is_private_ip(IpAddr::V4(*address)),
        Host::Ipv6(address) => is_private_ip(IpAddr::V6(*address)),
    }
}

fn is_private_ip(address: IpAddr) -> bool {
    match address {
        IpAddr::V4(address) => {
            address.is_loopback()
                || address.is_private()
                || address.is_link_local()
                || address.is_unspecified()
        }
        IpAddr::V6(address) => address == Ipv6Addr::LOCALHOST || address.is_unspecified(),
    }
}
