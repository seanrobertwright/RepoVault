//! Langfuse traces of AI calls. Each call to a provider is one trace of one generation,
//! sent as OpenTelemetry (OTLP) JSON over HTTP to Langfuse's OTLP endpoint, with the
//! attributes Langfuse reads.
//!
//! Nothing is sent unless Langfuse has an address, a public key and a secret key. A trace
//! is sent in the background, after the call, so a slow or failing Langfuse never holds up
//! or breaks an answer. The keys sent to the provider are blanked out of everything a
//! trace carries.
//!
//! A provider that moves to Rust later traces its calls the same way: it fills in a
//! [`Generation`] and hands it to `Ai::trace`.

use std::{
    collections::BTreeMap,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use reqwest::Client;
use secrecy::{ExposeSecret, SecretString};
use serde_json::{Value, json};
use url::Url;

use super::{Ai, stream::Usage, usage::estimate_cost};
use crate::{Database, FieldKey, InstanceSetting};

/// The Langfuse settings that environment variables set. Each wins over the one saved on
/// the Settings → Instance page.
#[derive(Debug, Default)]
pub struct LangfuseSettings {
    pub base_url: Option<Url>,
    pub public_key: Option<String>,
    pub secret_key: Option<SecretString>,
}

/// How long Langfuse has to take a trace.
const SEND_TIME_LIMIT: Duration = Duration::from_secs(10);

/// What blanked-out text reads.
const BLANKED: &str = "[redacted]";

/// The names that the Next.js version's instrumentation gave each kind of call, so traces
/// group as they did.
pub(crate) mod names {
    /// What the OpenInference Anthropic instrumentation named a Messages API call.
    pub const ANTHROPIC: &str = "Anthropic Messages";
    /// What `observeOpenAI` of `@langfuse/openai` named a chat completions call.
    pub const OPENAI: &str = "OpenAI.chat";
}

/// What one AI call asked and answered.
pub(crate) struct Generation<'a> {
    /// The trace's name. See [`names`].
    pub name: &'static str,
    pub provider: &'a str,
    /// The feature that asked, such as `prSummary`.
    pub feature: &'a str,
    /// The model the provider answered with, or the one asked for.
    pub model: &'a str,
    pub max_tokens: u32,
    pub temperature: f32,
    /// The messages sent, as JSON.
    pub input: Value,
    /// The answer, or what went wrong.
    pub output: Result<&'a str, String>,
    /// The tokens the provider counted, when it said.
    pub usage: Option<Usage>,
    /// When the call was sent. It ended when it is traced.
    pub started: SystemTime,
    /// Keys used for the call, which are blanked out of the trace.
    pub secrets: &'a [&'a SecretString],
}

/// Sends traces to Langfuse.
#[derive(Debug)]
pub(crate) struct Tracer {
    client: Client,
    environment: LangfuseSettings,
}

/// What a call sent: the name its trace takes, its messages as JSON, and the key it
/// carried, if any. A program signs in by itself and carries none.
pub(crate) struct Request<'a> {
    pub name: &'static str,
    pub input: Value,
    pub key: Option<&'a SecretString>,
}

/// Where traces go, and the header that lets them in.
struct Destination {
    address: String,
    authorization: SecretString,
}

impl Tracer {
    pub fn new(environment: LangfuseSettings) -> Self {
        Self {
            // It carries a key, so it has a time limit and never follows a redirect.
            client: Client::builder()
                .timeout(SEND_TIME_LIMIT)
                .connect_timeout(Duration::from_secs(5))
                .redirect(reqwest::redirect::Policy::none())
                .user_agent("RepoVault")
                .build()
                .expect("the HTTP client can start"),
            environment,
        }
    }

    /// Where traces go: each setting from the environment, or else the saved one. `None`
    /// unless all three are set.
    async fn destination(&self, database: &Database, key: &FieldKey) -> Option<Destination> {
        let mut saved = database.instance_settings(key).await.ok()?;
        let mut take = |setting| {
            saved
                .remove(&setting)
                .map(|value: SecretString| value.expose_secret().trim().to_owned())
                .filter(|value| !value.is_empty())
        };
        let base_url = match &self.environment.base_url {
            Some(address) => address.clone(),
            None => Url::parse(&take(InstanceSetting::LangfuseBaseUrl)?).ok()?,
        };
        let public_key = match &self.environment.public_key {
            Some(key) => key.clone(),
            None => take(InstanceSetting::LangfusePublicKey)?,
        };
        let secret_key = match &self.environment.secret_key {
            Some(key) => key.expose_secret().to_owned(),
            None => take(InstanceSetting::LangfuseSecretKey)?,
        };
        if public_key.is_empty() || secret_key.is_empty() {
            return None;
        }
        use base64::Engine;
        let credentials =
            base64::engine::general_purpose::STANDARD.encode(format!("{public_key}:{secret_key}"));
        Some(Destination {
            address: format!(
                "{}/api/public/otel/v1/traces",
                base_url.as_str().trim_end_matches('/')
            ),
            authorization: format!("Basic {credentials}").into(),
        })
    }

    /// Sends one export to Langfuse, when it is set up. A refusal or an unreachable
    /// Langfuse is only logged, without any key.
    async fn send(&self, database: &Database, key: &FieldKey, export: String) {
        let Some(destination) = self.destination(database, key).await else {
            return;
        };
        let sent = self
            .client
            .post(&destination.address)
            .header(
                reqwest::header::AUTHORIZATION,
                destination.authorization.expose_secret(),
            )
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .body(export)
            .send()
            .await;
        match sent {
            Ok(response) if response.status().is_success() => {}
            Ok(response) => tracing::warn!(
                status = response.status().as_u16(),
                "Langfuse refused a trace"
            ),
            Err(error) => tracing::warn!(
                timed_out = error.is_timeout(),
                "Langfuse can't be reached, so a trace was dropped"
            ),
        }
    }
}

impl Ai {
    /// Sends the call's trace to Langfuse in the background, when Langfuse is set up. The
    /// call ended now.
    pub(crate) fn trace(&self, generation: &Generation<'_>) {
        let export = export(generation, SystemTime::now());
        let ai = self.clone();
        tokio::spawn(async move {
            let inner = &ai.0;
            inner.tracer.send(&inner.database, &inner.key, export).await;
        });
    }
}

/// The OTLP JSON export of one generation that ended at `ended`, with the keys blanked
/// out.
fn export(generation: &Generation<'_>, ended: SystemTime) -> String {
    let blank = |text: &str| blank_out(text, generation.secrets);
    let mut attributes: BTreeMap<&str, Value> = BTreeMap::new();
    let mut text = |key, value: String| attributes.insert(key, json!({ "stringValue": value }));
    text("langfuse.observation.type", "generation".to_owned());
    text(
        "langfuse.observation.model.name",
        generation.model.to_owned(),
    );
    text(
        "langfuse.observation.model.parameters",
        json!({
            "max_tokens": generation.max_tokens,
            "temperature": generation.temperature,
        })
        .to_string(),
    );
    text(
        "langfuse.observation.input",
        blank(&generation.input.to_string()),
    );
    text(
        "langfuse.observation.metadata.provider",
        generation.provider.to_owned(),
    );
    text(
        "langfuse.observation.metadata.feature",
        generation.feature.to_owned(),
    );
    match &generation.output {
        Ok(output) => {
            text("langfuse.observation.output", blank(output));
        }
        Err(error) => {
            text("langfuse.observation.level", "ERROR".to_owned());
            text("langfuse.observation.status_message", blank(error));
        }
    }
    if let Some(usage) = generation.usage {
        text(
            "langfuse.observation.usage_details",
            json!({ "input": usage.input_tokens, "output": usage.output_tokens }).to_string(),
        );
        text(
            "langfuse.observation.cost_details",
            json!({
                "total": estimate_cost(generation.model, usage.input_tokens, usage.output_tokens),
            })
            .to_string(),
        );
    }
    let attributes: Vec<Value> = attributes
        .into_iter()
        .map(|(key, value)| json!({ "key": key, "value": value }))
        .collect();
    let status = match &generation.output {
        Ok(_) => json!({ "code": 1 }),
        Err(error) => json!({ "code": 2, "message": blank(error) }),
    };
    json!({
        "resourceSpans": [{
            "resource": {
                "attributes": [{ "key": "service.name", "value": { "stringValue": "repovault" } }],
            },
            "scopeSpans": [{
                "scope": { "name": "repovault" },
                "spans": [{
                    "traceId": random_hex::<16>(),
                    "spanId": random_hex::<8>(),
                    "name": generation.name,
                    // Internal.
                    "kind": 1,
                    "startTimeUnixNano": unix_nanos(generation.started),
                    "endTimeUnixNano": unix_nanos(ended),
                    "attributes": attributes,
                    "status": status,
                }],
            }],
        }],
    })
    .to_string()
}

/// `text` with each secret replaced by [`BLANKED`].
fn blank_out(text: &str, secrets: &[&SecretString]) -> String {
    secrets
        .iter()
        .map(|secret| secret.expose_secret())
        .filter(|secret| !secret.is_empty())
        .fold(text.to_owned(), |text, secret| {
            text.replace(secret, BLANKED)
        })
}

/// `N` random bytes, in lowercase hexadecimal, as OTLP JSON writes IDs.
fn random_hex<const N: usize>() -> String {
    let mut random = [0u8; N];
    getrandom::fill(&mut random).expect("the system has random numbers");
    hex::encode(random)
}

/// Nanoseconds since 1970, as text, as OTLP JSON writes times.
fn unix_nanos(time: SystemTime) -> String {
    time.duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos()
        .to_string()
}
