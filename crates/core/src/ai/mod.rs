//! Each user's AI settings, keys, usage and spend, single answers from the API-key
//! providers, AI search of their own embeddings, and Scout's streamed answers in a chat.
//!
//! Every query names the user, so nobody reads or spends another user's key or usage. A
//! key from the environment serves everyone who has none of their own, and its calls are
//! recorded to the person who made them.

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
use client::{Http, Prompt};
use providers::{Api, provider};
use stream::Usage;
use trace::{Generation, Tracer, names};
use usage::Call;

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
    #[error(
        "The Gemini CLI provider is no longer available. Choose Gemini (API Key) and enter your key."
    )]
    GeminiCliGone,
    #[error("{INVALID_ENDPOINT}")]
    InvalidEndpoint,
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
    /// A provider that runs a program, which #72 brings.
    #[error("{0} can't answer here yet. Choose a provider with an API key in Settings > AI.")]
    NotAvailableYet(&'static str),
    #[error("{INVALID_ENDPOINT}")]
    InvalidEndpoint,
    #[error(transparent)]
    Provider(#[from] ProviderError),
    #[error(transparent)]
    Database(#[from] Error),
}

/// AI for everyone on the installation. Cheap to clone.
#[derive(Clone, Debug)]
pub struct Ai(Arc<Inner>);

#[derive(Debug)]
struct Inner {
    database: Database,
    key: FieldKey,
    mode: DeploymentMode,
    default_keys: DefaultKeys,
    http: Http,
    /// See [`AiConfig::search_address`].
    search_address: Option<Url>,
    tracer: Tracer,
}

/// The provider a user's settings name, and the key to send it, if they can answer.
struct Choice {
    provider: &'static ProviderDescriptor,
    /// `None` for a provider that runs a program.
    key: Option<SecretString>,
    endpoint: Option<String>,
}

impl Ai {
    pub fn new(database: Database, key: FieldKey, config: AiConfig) -> Self {
        Self(Arc::new(Inner {
            database,
            key,
            mode: config.mode,
            default_keys: config.default_keys,
            http: Http::new(
                config.time_limit.unwrap_or(ANSWER_TIME_LIMIT),
                config.upstream,
            ),
            search_address: config.search_address,
            tracer: Tracer::new(config.langfuse),
        }))
    }

    /// The user's settings, as the settings page shows them.
    pub async fn settings(&self, user_id: &str) -> Result<AiSettingsView, Error> {
        let settings = self.0.database.ai_settings(user_id, &self.0.key).await?;
        let has_default_key = provider(&settings.provider, self.0.mode)
            .is_some_and(|provider| self.default_key(provider, &settings).is_some());
        Ok(AiSettingsView {
            is_configured: self.choice(&settings).is_some(),
            has_api_key: settings.api_key.is_some(),
            has_default_key,
            moved_from_gemini_cli: settings.moved_from_gemini_cli,
            encryption_configured: true,
            available_providers: available_providers(self.0.mode).cloned().collect(),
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
            if provider(id, self.0.mode).is_none() {
                return Err(SaveError::UnavailableProvider);
            }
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
        let Some(key) = &choice.key else {
            return Err(AnswerError::NotAvailableYet(choice.provider.label));
        };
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
        let started = SystemTime::now();
        let (name, reply) = match (choice.provider.api, &choice.endpoint) {
            (Api::Anthropic, _) => (names::ANTHROPIC, self.0.http.anthropic(key, &prompt).await),
            (Api::OpenAi { .. }, Some(endpoint)) => {
                // Checked again, in case the mode changed since the address was saved.
                if !is_allowed_endpoint(endpoint, self.0.mode) {
                    return Err(AnswerError::InvalidEndpoint);
                }
                (
                    names::OPENAI,
                    self.0.http.openai(endpoint, key, &prompt).await,
                )
            }
            _ => return Err(AnswerError::NotConfigured),
        };
        self.trace(&Generation {
            name,
            provider: choice.provider.id,
            feature,
            model: reply.as_ref().map_or(model, |reply| &reply.model),
            max_tokens: prompt.max_tokens,
            temperature: prompt.temperature,
            input: serde_json::json!(messages),
            output: reply
                .as_ref()
                .map(|reply| reply.content.as_str())
                .map_err(ToString::to_string),
            usage: reply.as_ref().ok().map(|reply| Usage {
                input_tokens: reply.input_tokens,
                output_tokens: reply.output_tokens,
            }),
            started,
            secrets: &[key],
        });
        let reply = reply?;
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
        let provider = provider(&settings.provider, self.0.mode)?;
        let endpoint = match provider.api {
            Api::None => return None,
            Api::Cli => {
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
