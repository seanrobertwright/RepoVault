//! Requests to the API-key providers: Anthropic's Messages API, and the OpenAI chat
//! completions API that OpenAI, OpenRouter, Gemini and local servers share. `Http` knows
//! where each request goes and with which key, and reads single answers and the events of
//! streamed ones.

use std::time::Duration;

use reqwest::{Client, RequestBuilder, Response, StatusCode, header::RETRY_AFTER};
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;
use url::{Position, Url};

/// Who wrote a message.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    System,
    User,
    Assistant,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
pub struct Message {
    pub role: Role,
    pub content: String,
}

/// Why a provider gave no answer. Its text is what to tell the user, so they can tell
/// whether to wait or to switch.
#[derive(Debug, thiserror::Error)]
pub enum ProviderError {
    /// The provider answered `429`. `retry_after` is its `Retry-After` header.
    #[error("The AI provider is limiting requests. Try again later.")]
    RateLimited { retry_after: Option<String> },
    #[error("The AI provider didn't answer in time.")]
    TimedOut,
    #[error("The AI provider can't be reached.")]
    Unreachable,
    /// Any other error status, with the provider's own message when it sent one.
    #[error("The AI provider answered {status}: {message}")]
    Refused { status: u16, message: String },
    #[error("The AI provider's answer can't be read.")]
    BadOutput,
    /// The provider sent an error part-way through a streamed answer.
    #[error("The AI provider stopped: {0}")]
    Stopped(String),
}

/// What a provider answered, and what it counted.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Reply {
    pub content: String,
    pub model: String,
    pub input_tokens: i32,
    pub output_tokens: i32,
}

/// One request for an answer.
pub(crate) struct Prompt<'a> {
    pub model: &'a str,
    pub messages: &'a [Message],
    pub max_tokens: u32,
    pub temperature: f32,
}

/// Sends requests to the providers. It never follows a redirect, so a key goes only to the
/// address it was meant for.
#[derive(Clone, Debug)]
pub(crate) struct Http {
    client: Client,
    /// For tests only: sends each request for `https://<host>/<path>` to
    /// `<upstream>/<host>/<path>` instead.
    upstream: Option<Url>,
}

const ANTHROPIC_MESSAGES: &str = "https://api.anthropic.com/v1/messages";

/// The API a request goes to, with the key it carries.
#[derive(Clone, Copy)]
pub(crate) enum Api<'a> {
    Anthropic {
        key: &'a SecretString,
    },
    OpenAi {
        /// The API's base address, such as `https://api.openai.com/v1`.
        endpoint: &'a str,
        key: &'a SecretString,
    },
}

impl Http {
    pub fn new(timeout: Duration, upstream: Option<Url>) -> Self {
        Self {
            client: Client::builder()
                .timeout(timeout)
                .connect_timeout(Duration::from_secs(10))
                .redirect(reqwest::redirect::Policy::none())
                .user_agent("RepoVault")
                .build()
                .expect("the HTTP client can start"),
            upstream,
        }
    }

    /// The address to send a request for `real` to.
    fn address(&self, real: &str) -> Result<Url, ProviderError> {
        let real = Url::parse(real).map_err(|_| ProviderError::Unreachable)?;
        let Some(upstream) = &self.upstream else {
            return Ok(real);
        };
        let authority = &real[Position::BeforeHost..Position::AfterPort];
        let rest = &real[Position::BeforePath..];
        Url::parse(&format!(
            "{}/{authority}{rest}",
            upstream.as_str().trim_end_matches('/')
        ))
        .map_err(|_| ProviderError::Unreachable)
    }

    pub async fn anthropic(
        &self,
        key: &SecretString,
        prompt: &Prompt<'_>,
    ) -> Result<Reply, ProviderError> {
        let system: Vec<&str> = prompt
            .messages
            .iter()
            .filter(|message| message.role == Role::System)
            .map(|message| message.content.as_str())
            .collect();
        let messages: Vec<&Message> = prompt
            .messages
            .iter()
            .filter(|message| message.role != Role::System)
            .collect();
        let mut body = json!({
            "model": prompt.model,
            "max_tokens": prompt.max_tokens,
            "temperature": prompt.temperature,
            "messages": messages,
        });
        if !system.is_empty() {
            body["system"] = system.join("\n\n").into();
        }
        let answer: AnthropicAnswer = send(self.post(Api::Anthropic { key }, &body)?).await?;
        Ok(Reply {
            content: answer
                .content
                .into_iter()
                .filter(|block| block.kind == "text")
                .filter_map(|block| block.text)
                .collect(),
            model: answer.model,
            input_tokens: answer.usage.input_tokens,
            output_tokens: answer.usage.output_tokens,
        })
    }

    /// `endpoint` is the API's base address, such as `https://api.openai.com/v1`.
    pub async fn openai(
        &self,
        endpoint: &str,
        key: &SecretString,
        prompt: &Prompt<'_>,
    ) -> Result<Reply, ProviderError> {
        let body = json!({
            "model": prompt.model,
            "messages": prompt.messages,
            "max_tokens": prompt.max_tokens,
            "temperature": prompt.temperature,
        });
        let answer: OpenAiAnswer = send(self.post(Api::OpenAi { endpoint, key }, &body)?).await?;
        let content = answer
            .choices
            .into_iter()
            .next()
            .and_then(|choice| choice.message.content)
            .ok_or(ProviderError::BadOutput)?;
        let usage = answer.usage.unwrap_or_default();
        Ok(Reply {
            content,
            model: answer.model.unwrap_or_else(|| prompt.model.to_owned()),
            input_tokens: usage.prompt_tokens,
            output_tokens: usage.completion_tokens,
        })
    }

    /// Sends `body` to the API and returns the events of its streamed answer. Fails unless
    /// the provider answers with a success.
    pub(super) async fn stream(&self, api: Api<'_>, body: &Value) -> Result<Events, ProviderError> {
        let response = self.post(api, body)?.send().await.map_err(failure)?;
        let status = response.status();
        if !status.is_success() {
            return Err(refusal(status, response).await);
        }
        Ok(Events {
            response,
            buffer: String::new(),
            partial: Vec::new(),
            ended: false,
        })
    }

    /// A `GET` of `real` on the same client, such as a tool's search.
    pub(super) fn get(&self, real: &str) -> Result<RequestBuilder, ProviderError> {
        Ok(self.client.get(self.address(real)?))
    }

    /// A request to the API with its key and its `body`.
    fn post(&self, api: Api<'_>, body: &Value) -> Result<RequestBuilder, ProviderError> {
        let request = match api {
            Api::Anthropic { key } => self
                .client
                .post(self.address(ANTHROPIC_MESSAGES)?)
                .header("x-api-key", key.expose_secret())
                .header("anthropic-version", "2023-06-01"),
            Api::OpenAi { endpoint, key } => {
                let address = format!("{}/chat/completions", endpoint.trim_end_matches('/'));
                self.client
                    .post(self.address(&address)?)
                    .bearer_auth(key.expose_secret())
            }
        };
        Ok(request.json(body))
    }
}

/// The `data` of each server-sent event of a streamed answer, in order.
pub(crate) struct Events {
    response: Response,
    /// What arrived and hasn't been read yet.
    buffer: String,
    /// Bytes that end inside a character.
    partial: Vec<u8>,
    ended: bool,
}

impl Events {
    /// The next event's data, or `None` at the end of the answer.
    pub(super) async fn next(&mut self) -> Result<Option<String>, ProviderError> {
        loop {
            if let Some(end) = self.buffer.find("\n\n") {
                let block: String = self.buffer.drain(..end + 2).collect();
                if let Some(data) = data_of(&block) {
                    return Ok(Some(data));
                }
                continue;
            }
            if self.ended {
                let rest = std::mem::take(&mut self.buffer);
                return Ok(data_of(&rest));
            }
            match self.response.chunk().await.map_err(failure)? {
                Some(bytes) => {
                    self.partial.extend_from_slice(&bytes);
                    let valid = match std::str::from_utf8(&self.partial) {
                        Ok(text) => text.len(),
                        Err(error) => error.valid_up_to(),
                    };
                    let text: Vec<u8> = self.partial.drain(..valid).collect();
                    let text = String::from_utf8(text).map_err(|_| ProviderError::BadOutput)?;
                    self.buffer.push_str(&text.replace("\r\n", "\n"));
                }
                None => self.ended = true,
            }
        }
    }
}

/// The data of one event, from its `data:` lines. `None` for an event without any, such
/// as a comment.
fn data_of(block: &str) -> Option<String> {
    let lines: Vec<&str> = block
        .lines()
        .filter_map(|line| line.strip_prefix("data:"))
        .map(|data| data.strip_prefix(' ').unwrap_or(data))
        .collect();
    (!lines.is_empty()).then(|| lines.join("\n"))
}

/// Sends the request, and reads a successful answer. There are no retries.
async fn send<T: for<'de> Deserialize<'de>>(request: RequestBuilder) -> Result<T, ProviderError> {
    let response = request.send().await.map_err(failure)?;
    let status = response.status();
    if status.is_success() {
        let bytes = response.bytes().await.map_err(failure)?;
        return serde_json::from_slice(&bytes).map_err(|_| ProviderError::BadOutput);
    }
    Err(refusal(status, response).await)
}

fn failure(error: reqwest::Error) -> ProviderError {
    if error.is_timeout() {
        ProviderError::TimedOut
    } else if error.is_decode() || error.is_body() {
        ProviderError::BadOutput
    } else {
        ProviderError::Unreachable
    }
}

async fn refusal(status: StatusCode, response: Response) -> ProviderError {
    if status == StatusCode::TOO_MANY_REQUESTS {
        let retry_after = response
            .headers()
            .get(RETRY_AFTER)
            .and_then(|value| value.to_str().ok())
            .map(str::to_owned);
        return ProviderError::RateLimited { retry_after };
    }
    if status == StatusCode::GATEWAY_TIMEOUT || status == StatusCode::REQUEST_TIMEOUT {
        return ProviderError::TimedOut;
    }
    let text = response.text().await.unwrap_or_default();
    ProviderError::Refused {
        status: status.as_u16(),
        message: provider_message(&text),
    }
}

/// The message in an error body, which both APIs put in `error.message`. Otherwise the
/// start of the body.
fn provider_message(text: &str) -> String {
    let message = serde_json::from_str::<Value>(text)
        .ok()
        .and_then(|body| body["error"]["message"].as_str().map(str::to_owned));
    message.unwrap_or_else(|| text.chars().take(200).collect())
}

#[derive(Deserialize)]
struct AnthropicAnswer {
    model: String,
    content: Vec<AnthropicBlock>,
    usage: AnthropicUsage,
}

#[derive(Deserialize)]
struct AnthropicBlock {
    #[serde(rename = "type")]
    kind: String,
    text: Option<String>,
}

#[derive(Deserialize)]
struct AnthropicUsage {
    input_tokens: i32,
    output_tokens: i32,
}

#[derive(Deserialize)]
struct OpenAiAnswer {
    model: Option<String>,
    choices: Vec<OpenAiChoice>,
    usage: Option<OpenAiUsage>,
}

#[derive(Deserialize)]
struct OpenAiChoice {
    message: OpenAiMessage,
}

#[derive(Deserialize)]
struct OpenAiMessage {
    content: Option<String>,
}

#[derive(Default, Deserialize)]
struct OpenAiUsage {
    prompt_tokens: i32,
    completion_tokens: i32,
}
