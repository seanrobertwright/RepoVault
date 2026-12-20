//! Each user's AI settings, keys, usage and spend, single answers from the API-key
//! providers and from the AI programs on this computer (see [`cli`]), AI search of their
//! own embeddings, and Scout's streamed answers in a chat.
//!
//! Every query names the user, so nobody reads or spends another user's key or usage. A
//! key from the environment serves everyone who has none of their own, and its calls are
//! recorded to the person who made them.

mod approvals;
mod cli;
mod client;
mod providers;
mod scout;
mod search;
mod settings;
mod stream;
mod trace;
mod usage;

use std::{
    collections::BTreeMap,
    sync::Arc,
    time::{Duration, SystemTime},
};

use secrecy::SecretString;
use serde::{Deserialize, Serialize};
use specta::Type;
use url::Url;

pub use cli::{
    CliConfig, CliError, CliLimits, CliPolicy, CliProgram, CliProviderStatus, CliState,
    CliStatuses, run_agy_helper,
};
pub use client::{Message, ProviderError, Role};
pub use providers::{
    AuthType, DeploymentMode, PROVIDERS, ProviderDescriptor, available_providers,
    is_allowed_endpoint,
};
pub use scout::{
    ChatEvent, ChatEvents, ReplyError, ScoutPage, ScoutQuestion, ScoutSuggestion, SuggestionRepo,
};
pub use search::{AiSearch, AiSearchError, AiSearchResult, AiSearchResults, EmbeddingSearch};
pub use settings::{AiSettings, AiSettingsChange};
pub use trace::LangfuseSettings;
pub use usage::{Spend, UsageRange, UsageRecord, UsageStats, UsageTotals};

use crate::{Database, Error, FieldKey};
use cli::{Answerer, Clis, Priority};
use client::{Http, Prompt};
use providers::{Api, GITHUB_MODELS_ENDPOINT, offered_providers, provider};
use stream::Usage;
use trace::{Generation, Tracer, names};
pub(crate) use usage::Call;

/// The message for an address that prompts may not go to. Unchanged from the Next.js
/// version.
pub const INVALID_ENDPOINT: &str = "Enter a valid URL. Remote deployments must use `https://`; local endpoints must use `http://localhost` or `127.0.0.1`.";

/// How long a provider has to answer.
pub const ANSWER_TIME_LIMIT: Duration = Duration::from_secs(120);

/// Keys from the environment that everyone may use, by provider. Each is sent only to its
/// provider's own address, never to one a user typed.
#[derive(Default)]
pub struct DefaultKeys(BTreeMap<&'static str, SecretString>);

impl DefaultKeys {
    /// The variables it reads, each with the provider it serves. The first one set wins.
    pub const VARIABLES: [(&'static str, &'static str); 5] = [
        ("ANTHROPIC_API_KEY", "anthropic"),
        ("OPENAI_API_KEY", "openai-compat"),
        ("OPENROUTER_API_KEY", "openrouter"),
        ("GEMINI_API_KEY", "gemini"),
        // The variable the Gemini CLI read.
        ("GOOGLE_GENERATIVE_AI_API_KEY", "gemini"),
    ];

    /// Reads each variable with `read`. An empty one counts as not set.
    pub fn read(mut read: impl FnMut(&str) -> Option<String>) -> Self {
        let mut keys = BTreeMap::new();
        for (variable, provider) in Self::VARIABLES {
            if let Some(key) = read(variable).filter(|key| !key.trim().is_empty()) {
                keys.entry(provider)
                    .or_insert_with(|| SecretString::from(key.trim().to_owned()));
            }
        }
        Self(keys)
    }
}

impl std::fmt::Debug for DefaultKeys {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_tuple("DefaultKeys")
            .field(&self.0.keys().collect::<Vec<_>>())
            .finish()
    }
}

/// How AI works on this installation.
#[derive(Debug, Default)]
pub struct AiConfig {
    pub mode: DeploymentMode,
    pub default_keys: DefaultKeys,
    /// For tests only: a server on this computer that stands in for the providers.
    pub upstream: Option<Url>,
    /// How long a provider has to answer. [`ANSWER_TIME_LIMIT`] when it's `None`.
    pub time_limit: Option<Duration>,
    /// The SearXNG server that Scout searches the web with, from the environment. It
    /// wins over the one saved on the Settings → Instance page.
    pub search_address: Option<Url>,
    /// Langfuse, from the environment. Each value wins over the one saved on the
    /// Settings → Instance page.
    pub langfuse: LangfuseSettings,
    /// How `claude`, `codex` and `gh` are found and run.
    pub cli: CliConfig,
}

/// What `GET /api/settings/ai` answers. It never holds a key.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AiSettingsView {
    pub provider: String,
    pub model: String,
    pub endpoint_url: String,
    pub features: BTreeMap<String, bool>,
    /// The provider can answer: it needs no key, or there is one.
    pub is_configured: bool,
    /// The user saved a key of their own.
    pub has_api_key: bool,
    /// A key from the environment serves the user's provider at its own address.
    pub has_default_key: bool,
    /// The user was moved from the Gemini CLI provider, and must enter a Gemini key.
    pub moved_from_gemini_cli: bool,
    /// The provider that answers in Scout chat, such as Antigravity. Empty for `provider`.
    pub chat_provider: String,
    /// Always true: keys are encrypted with the installation's own key.
    pub encryption_configured: bool,
    pub available_providers: Vec<ProviderDescriptor>,
}

/// What `POST /api/ai/chat` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
pub struct Question {
    /// The feature asking, which the user can turn off.
    pub feature: Option<String>,
    pub messages: Option<Vec<Message>>,
    pub options: Option<QuestionOptions>,
}

#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct QuestionOptions {
    /// 4,096 when it's left out.
    pub max_tokens: Option<u32>,
    /// 0.7 when it's left out.
    pub temperature: Option<f32>,
}

/// What `POST /api/ai/chat` answers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Answer {
    pub content: String,
    pub model: String,
    pub usage: AnswerUsage,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AnswerUsage {
    pub input_tokens: i32,
    pub output_tokens: i32,
}

/// Why settings weren't saved.
#[derive(Debug, thiserror::Error)]
pub enum SaveError {
    #[error("Provider is not available in this deployment mode")]
    UnavailableProvider,
    /// A provider that answers only in Scout chat, chosen for everything.
    #[error("{0} answers only in Scout chat. Choose it as the Scout chat provider.")]
    ChatOnly(&'static str),
    /// A provider that answers everything, chosen as the Scout chat provider.
    #[error("Only a provider that answers just in Scout chat can be chosen for it.")]
    NotChatOnly,
    #[error(
        "The Gemini CLI provider is no longer available. Choose Gemini (API Key) and enter your key."
    )]
    GeminiCliGone,
    #[error("{INVALID_ENDPOINT}")]
    InvalidEndpoint,
    /// The provider runs a program that can't answer now.
    #[error(transparent)]
    NotReady(CliError),
    #[error(transparent)]
    Database(#[from] Error),
}

/// Why there is no answer.
#[derive(Debug, thiserror::Error)]
pub enum AnswerError {
    #[error("feature and messages required")]
    MissingInput,
    #[error("AI not configured. Set up a provider in Settings > AI.")]
    NotConfigured,
    #[error("Feature \"{0}\" is disabled")]
    FeatureOff(String),
    #[error("{INVALID_ENDPOINT}")]
    InvalidEndpoint,
    #[error(transparent)]
    Provider(#[from] ProviderError),
    /// A provider that runs a program.
    #[error(transparent)]
    Cli(#[from] CliError),
    #[error(transparent)]
    Database(#[from] Error),
}

/// AI for everyone on the installation. Cheap to clone.
#[derive(Clone, Debug)]
pub struct Ai(Arc<Inner>);

#[derive(Debug)]
struct Inner {
    database: Database,
    key: Arc<FieldKey>,
    mode: DeploymentMode,
    /// Whether this is the desktop app, which offers providers the web doesn't.
    policy: CliPolicy,
    default_keys: DefaultKeys,
    http: Http,
    /// See [`AiConfig::search_address`].
    search_address: Option<Url>,
    clis: Clis,
    tracer: Tracer,
    /// The approvals Scout's answers wait for.
    approvals: Arc<approvals::Approvals>,
}

/// The provider a user's settings name, and the key to send it, if they can answer.
struct Choice {
    provider: &'static ProviderDescriptor,
    /// `None` for a provider that runs a program, or takes `gh`'s token.
    key: Option<SecretString>,
    endpoint: Option<String>,
}

impl Ai {
    pub fn new(database: Database, key: FieldKey, config: AiConfig) -> Self {
        let key = Arc::new(key);
        Self(Arc::new(Inner {
            mode: config.mode,
            policy: config.cli.policy,
            default_keys: config.default_keys,
            http: Http::new(
                config.time_limit.unwrap_or(ANSWER_TIME_LIMIT),
                config.upstream,
            ),
            search_address: config.search_address,
            clis: Clis::new(database.clone(), key.clone(), config.cli),
            tracer: Tracer::new(config.langfuse),
            approvals: Arc::default(),
            database,
            key,
        }))
    }

    /// Gives the user's answer to an approval that an answer in their chat waits for:
    /// `allow` lets the one call it was asked for run. Returns `false`, and changes
    /// nothing, when no answer in that chat of theirs waits for it, as when it was
    /// answered already or the answer stopped.
    pub fn answer_approval(&self, user_id: &str, chat_id: &str, id: &str, allow: bool) -> bool {
        self.0.approvals.answer(user_id, chat_id, id, allow)
    }

    /// Whether each provider that runs a program can answer, and what fixes it when it
    /// can't. Checked again when `refresh`, or when the status is a minute old.
    pub async fn cli_statuses(&self, refresh: bool) -> CliStatuses {
        let mut providers = Vec::new();
        for provider in offered_providers(self.0.mode, self.0.policy) {
            let Some(program) = provider.api.program() else {
                continue;
            };
            let status = self.0.clis.status(program, refresh).await;
            providers.push(cli::provider_status(provider.id, program, status));
        }
        CliStatuses { providers }
    }

    /// Stops every program running now, with what each started. For when the program
    /// stops.
    pub fn stop_programs(&self) {
        self.0.clis.stop_all();
    }

    /// How many programs are running now.
    pub fn programs_running(&self) -> usize {
        self.0.clis.running()
    }

    /// The user's settings, as the settings page shows them.
    pub async fn settings(&self, user_id: &str) -> Result<AiSettingsView, Error> {
        let settings = self.0.database.ai_settings(user_id, &self.0.key).await?;
        let has_default_key = provider(&settings.provider, self.0.mode, self.0.policy)
            .is_some_and(|provider| self.default_key(provider, &settings).is_some());
        Ok(AiSettingsView {
            is_configured: self.choice(&settings).is_some(),
            has_api_key: settings.api_key.is_some(),
            has_default_key,
            moved_from_gemini_cli: settings.moved_from_gemini_cli,
            encryption_configured: true,
            available_providers: offered_providers(self.0.mode, self.0.policy)
                .cloned()
                .collect(),
            chat_provider: settings.chat_provider,
            provider: settings.provider,
            model: settings.model,
            endpoint_url: settings.endpoint_url,
            features: settings.features,
        })
    }

    /// Saves the user's own settings, after checking the provider and the address.
    pub async fn save_settings(
        &self,
        user_id: &str,
        change: &AiSettingsChange,
    ) -> Result<(), SaveError> {
        if let Some(id) = &change.provider {
            if id == "gemini-cli" {
                return Err(SaveError::GeminiCliGone);
            }
            let Some(chosen) = provider(id, self.0.mode, self.0.policy) else {
                return Err(SaveError::UnavailableProvider);
            };
            if chosen.chat_only {
                return Err(SaveError::ChatOnly(chosen.short_label));
            }
            let saved = self.0.database.ai_settings(user_id, &self.0.key).await?;
            self.ready_if_new(chosen, &saved.provider).await?;
        }
        if let Some(id) = change.chat_provider.as_deref().filter(|id| !id.is_empty()) {
            let Some(chosen) = provider(id, self.0.mode, self.0.policy) else {
                return Err(SaveError::UnavailableProvider);
            };
            if !chosen.chat_only {
                return Err(SaveError::NotChatOnly);
            }
            let saved = self.0.database.ai_settings(user_id, &self.0.key).await?;
            self.ready_if_new(chosen, &saved.chat_provider).await?;
        }
        if let Some(endpoint) = change.endpoint_url.as_deref().filter(|url| !url.is_empty())
            && !is_allowed_endpoint(endpoint, self.0.mode)
        {
            return Err(SaveError::InvalidEndpoint);
        }
        self.0
            .database
            .save_ai_settings(user_id, change, &self.0.key)
            .await?;
        Ok(())
    }

    /// Checks that a newly chosen provider that runs a program can answer now. One that
    /// was already chosen is kept as it is.
    async fn ready_if_new(
        &self,
        chosen: &ProviderDescriptor,
        saved: &str,
    ) -> Result<(), SaveError> {
        if let Some(program) = chosen.api.program()
            && saved != chosen.id
        {
            self.0
                .clis
                .status(program, false)
                .await
                .map_err(SaveError::NotReady)?;
        }
        Ok(())
    }

    /// Asks the user's provider, with their key or a default one, and records the call to
    /// the user.
    pub async fn answer(&self, user_id: &str, question: &Question) -> Result<Answer, AnswerError> {
        let feature = question.feature.as_deref().unwrap_or_default();
        let messages = question.messages.as_deref().unwrap_or_default();
        if feature.is_empty() || messages.is_empty() {
            return Err(AnswerError::MissingInput);
        }
        let settings = self.0.database.ai_settings(user_id, &self.0.key).await?;
        let choice = self.choice(&settings).ok_or(AnswerError::NotConfigured)?;
        if settings.features.get(feature) == Some(&false) {
            return Err(AnswerError::FeatureOff(feature.to_owned()));
        }
        let model = if settings.model.is_empty() {
            choice.provider.default_model
        } else {
            &settings.model
        };
        let options = question.options.clone().unwrap_or_default();
        let prompt = Prompt {
            model,
            messages,
            max_tokens: options.max_tokens.unwrap_or(4096),
            temperature: options.temperature.unwrap_or(0.7),
        };
        // The token `gh` lends GitHub Models, blanked out of the trace like a key.
        let mut token = None;
        let started = SystemTime::now();
        let (name, reply): (_, Result<(client::Reply, Option<Usage>), AnswerError>) =
            match (choice.provider.api, &choice.key, &choice.endpoint) {
                (Api::Cli(program), _, _) => {
                    let reply = self
                        .0
                        .clis
                        .ask(
                            program,
                            model,
                            cli_prompt(messages),
                            Priority::Background,
                            &mut |_| {},
                        )
                        .await;
                    let reply = reply.map_err(AnswerError::from).map(|reply| {
                        let usage = reply.usage.unwrap_or(Usage {
                            input_tokens: 0,
                            output_tokens: 0,
                        });
                        let answer = client::Reply {
                            content: reply.text,
                            model: model.to_owned(),
                            input_tokens: usage.input_tokens,
                            output_tokens: usage.output_tokens,
                        };
                        (answer, reply.usage)
                    });
                    (CliProgram::from(program).name(), reply)
                }
                (Api::GitHubModels, _, _) => {
                    let lent = token.insert(self.0.clis.github_token().await?);
                    let reply = self
                        .0
                        .http
                        .openai(GITHUB_MODELS_ENDPOINT, lent, &prompt)
                        .await;
                    (names::OPENAI, counted(reply))
                }
                (Api::Anthropic, Some(key), _) => (
                    names::ANTHROPIC,
                    counted(self.0.http.anthropic(key, &prompt).await),
                ),
                (Api::OpenAi { .. }, Some(key), Some(endpoint)) => {
                    // Checked again, in case the mode changed since the address was saved.
                    if !is_allowed_endpoint(endpoint, self.0.mode) {
                        return Err(AnswerError::InvalidEndpoint);
                    }
                    (
                        names::OPENAI,
                        counted(self.0.http.openai(endpoint, key, &prompt).await),
                    )
                }
                _ => return Err(AnswerError::NotConfigured),
            };
        let secrets: Vec<&SecretString> = choice.key.iter().chain(token.as_ref()).collect();
        self.trace(&Generation {
            name,
            provider: choice.provider.id,
            feature,
            model: reply.as_ref().map_or(model, |(reply, _)| &reply.model),
            max_tokens: prompt.max_tokens,
            temperature: prompt.temperature,
            input: serde_json::json!(messages),
            output: reply
                .as_ref()
                .map(|(reply, _)| reply.content.as_str())
                .map_err(ToString::to_string),
            usage: reply.as_ref().ok().and_then(|(_, usage)| *usage),
            started,
            secrets: &secrets,
        });
        let (reply, _) = reply?;
        self.0
            .database
            .record_ai_call(
                user_id,
                &Call {
                    feature,
                    provider: choice.provider.id,
                    model: &reply.model,
                    input_tokens: reply.input_tokens,
                    output_tokens: reply.output_tokens,
                },
            )
            .await?;
        Ok(Answer {
            content: reply.content,
            model: reply.model,
            usage: AnswerUsage {
                input_tokens: reply.input_tokens,
                output_tokens: reply.output_tokens,
            },
        })
    }

    /// The provider and key that answer for these settings, if any can.
    fn choice(&self, settings: &AiSettings) -> Option<Choice> {
        let provider = provider(&settings.provider, self.0.mode, self.0.policy)?;
        let endpoint = match provider.api {
            Api::None => return None,
            Api::Cli(_) | Api::GitHubModels | Api::Agy => {
                return Some(Choice {
                    provider,
                    key: None,
                    endpoint: None,
                });
            }
            Api::Anthropic => None,
            Api::OpenAi { default_endpoint } => Some(
                if provider.endpoint_editable && !settings.endpoint_url.is_empty() {
                    settings.endpoint_url.clone()
                } else {
                    default_endpoint.to_owned()
                },
            ),
        };
        let key = settings
            .api_key
            .clone()
            .or_else(|| self.default_key(provider, settings))
            .or_else(|| provider.placeholder_key.map(SecretString::from))?;
        Some(Choice {
            provider,
            key: Some(key),
            endpoint,
        })
    }

    /// The environment's key for the provider, unless the user sends prompts to an address
    /// of their own.
    fn default_key(
        &self,
        provider: &ProviderDescriptor,
        settings: &AiSettings,
    ) -> Option<SecretString> {
        let own_address = match provider.api {
            Api::OpenAi { default_endpoint } if provider.endpoint_editable => {
                let typed = settings.endpoint_url.trim_end_matches('/');
                typed.is_empty() || typed == default_endpoint
            }
            _ => true,
        };
        own_address
            .then(|| self.0.default_keys.0.get(provider.id).cloned())
            .flatten()
    }
}

/// The model that classifies commits, whatever provider the user chose.
pub(crate) const HAIKU: &str = "claude-haiku-4-5-20251001";

/// How commit classification reaches Claude Haiku 4.5 for a user.
pub(crate) enum Haiku {
    /// The `claude` CLI on this computer.
    Cli,
    /// Anthropic's API, with this key.
    Api(SecretString),
}

impl Haiku {
    /// The provider its calls are recorded to.
    pub(crate) fn provider(&self) -> &'static str {
        match self {
            Self::Cli => "claude-cli",
            Self::Api(_) => "anthropic",
        }
    }
}

/// What Claude Haiku answered, and the tokens it used, when it says.
pub(crate) struct HaikuReply {
    pub provider: &'static str,
    pub text: String,
    pub input_tokens: Option<i32>,
    pub output_tokens: Option<i32>,
}

impl Ai {
    /// How the user's commits can be classified: by the `claude` CLI when it can answer,
    /// else with the user's own Anthropic key if Anthropic is their provider, else with
    /// the installation's. `None` when neither can.
    pub(crate) async fn haiku(&self, user_id: &str) -> Result<Option<Haiku>, Error> {
        if self.0.clis.status(CliProgram::Claude, false).await.is_ok() {
            return Ok(Some(Haiku::Cli));
        }
        let settings = self.0.database.ai_settings(user_id, &self.0.key).await?;
        let own = (settings.provider == "anthropic")
            .then_some(settings.api_key)
            .flatten();
        Ok(own
            .or_else(|| self.0.default_keys.0.get("anthropic").cloned())
            .map(Haiku::Api))
    }

    /// Asks Claude Haiku once, with `instructions` apart from `data`, at temperature 0
    /// through the API.
    pub(crate) async fn ask_haiku(
        &self,
        haiku: &Haiku,
        instructions: &str,
        data: &str,
    ) -> Result<HaikuReply, AnswerError> {
        let messages = [
            Message {
                role: Role::System,
                content: instructions.to_owned(),
            },
            Message {
                role: Role::User,
                content: data.to_owned(),
            },
        ];
        let prompt = Prompt {
            model: HAIKU,
            messages: &messages,
            max_tokens: 4096,
            temperature: 0.0,
        };
        let started = SystemTime::now();
        let (name, reply): (_, Result<(HaikuReply, Option<Usage>), AnswerError>) = match haiku {
            Haiku::Cli => {
                let mut text = String::new();
                cli::push_turn(&mut text, "Instructions", instructions);
                cli::push_turn(&mut text, "Data", data);
                let reply = self
                    .0
                    .clis
                    .ask(
                        Answerer::Claude,
                        HAIKU,
                        text,
                        Priority::Background,
                        &mut |_| {},
                    )
                    .await
                    .map_err(AnswerError::from)
                    .map(|reply| {
                        let usage = reply.usage;
                        let answer = HaikuReply {
                            provider: haiku.provider(),
                            text: reply.text,
                            input_tokens: usage.as_ref().map(|usage| usage.input_tokens),
                            output_tokens: usage.as_ref().map(|usage| usage.output_tokens),
                        };
                        (answer, usage)
                    });
                (CliProgram::Claude.name(), reply)
            }
            Haiku::Api(key) => {
                let reply =
                    counted(self.0.http.anthropic(key, &prompt).await).map(|(reply, usage)| {
                        let answer = HaikuReply {
                            provider: haiku.provider(),
                            text: reply.content,
                            input_tokens: Some(reply.input_tokens),
                            output_tokens: Some(reply.output_tokens),
                        };
                        (answer, usage)
                    });
                (names::ANTHROPIC, reply)
            }
        };
        let secrets: Vec<&SecretString> = match haiku {
            Haiku::Api(key) => vec![key],
            Haiku::Cli => Vec::new(),
        };
        // Commit classification, which the Node.js server traced through the Anthropic SDK.
        self.trace(&Generation {
            name,
            provider: haiku.provider(),
            feature: "classifier",
            model: HAIKU,
            max_tokens: prompt.max_tokens,
            temperature: prompt.temperature,
            input: serde_json::json!(messages),
            output: reply
                .as_ref()
                .map(|(reply, _)| reply.text.as_str())
                .map_err(ToString::to_string),
            usage: reply.as_ref().ok().and_then(|(_, usage)| *usage),
            started,
            secrets: &secrets,
        });
        reply.map(|(reply, _)| reply)
    }
}

/// An API's reply, with the tokens it counted, which an API always says.
fn counted(
    reply: Result<client::Reply, ProviderError>,
) -> Result<(client::Reply, Option<Usage>), AnswerError> {
    let reply = reply?;
    let usage = Usage {
        input_tokens: reply.input_tokens,
        output_tokens: reply.output_tokens,
    };
    Ok((reply, Some(usage)))
}

/// A conversation as one prompt for a program, which takes text.
fn cli_prompt(messages: &[Message]) -> String {
    let mut prompt = String::new();
    for message in messages {
        let who = match message.role {
            Role::System => "Instructions",
            Role::User => "User",
            Role::Assistant => "Assistant",
        };
        cli::push_turn(&mut prompt, who, &message.content);
    }
    if !prompt.is_empty() {
        prompt.push_str("\n\n");
    }
    prompt.push_str("Write the assistant's next reply, and nothing else.");
    prompt
}
