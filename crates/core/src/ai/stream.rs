//! Streamed answers that may ask for tools: Anthropic's Messages API, the OpenAI chat
//! completions API that OpenAI, OpenRouter, Gemini, GitHub Models and local servers share,
//! and the `claude` and `codex` programs, which ask in text. Each call is one round. The
//! caller runs the tools the model asked for, and asks again with their results.

use secrecy::SecretString;
use serde_json::{Value, json};

use super::{
    Ai,
    cli::{self, Answerer, CliProgram, Priority},
    client::{Api, Http, ProviderError},
    trace::{Request, names},
};

/// A tool the model may ask for.
pub(crate) struct Tool {
    pub name: &'static str,
    pub description: &'static str,
    /// JSON Schema of its input.
    pub input_schema: Value,
}

/// The tokens a provider counted.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Usage {
    pub input_tokens: i32,
    pub output_tokens: i32,
}

/// A tool the model asked for.
#[derive(Clone, Debug)]
pub(crate) struct ToolCall {
    pub id: String,
    pub name: String,
    pub input: Value,
    /// The input as the model wrote it, which the OpenAI API wants back.
    arguments: String,
}

impl ToolCall {
    pub fn new(id: String, name: String, input: Value) -> Self {
        let arguments = input.to_string();
        Self {
            id,
            name,
            input,
            arguments,
        }
    }
}

/// What one round of an answer brought.
pub(crate) struct Round {
    pub tool_calls: Vec<ToolCall>,
    /// What the provider counted, when it said.
    pub usage: Option<Usage>,
    /// The text of this round.
    pub text: String,
}

/// The request settings that stay the same for every round.
pub(crate) struct Settings<'a> {
    pub model: &'a str,
    pub max_tokens: u32,
    pub temperature: f32,
    pub tools: &'a [Tool],
}

/// A conversation in the form its provider takes, which grows with each round.
pub(crate) enum Conversation {
    Anthropic {
        key: SecretString,
        system: String,
        messages: Vec<Value>,
    },
    OpenAi {
        key: SecretString,
        /// The API's base address, such as `https://api.openai.com/v1`.
        endpoint: String,
        messages: Vec<Value>,
    },
    /// A program, which keeps nothing between runs: each round sends the whole
    /// conversation as text, with RepoVault's tools in the text format of #25.
    Cli {
        program: Answerer,
        /// The instructions and the conversation so far.
        transcript: String,
    },
}

impl Conversation {
    /// What the next round sends, as its trace shows it: the trace's name, the messages
    /// besides the settings and tools, and the key, when it carries one.
    pub fn request(&self) -> Request<'_> {
        match self {
            Self::Anthropic {
                key,
                system,
                messages,
            } => Request {
                name: names::ANTHROPIC,
                input: json!({ "system": system, "messages": messages }),
                key: Some(key),
            },
            Self::OpenAi { key, messages, .. } => Request {
                name: names::OPENAI,
                input: json!(messages),
                key: Some(key),
            },
            // A program signs in by itself, so the request carries no key.
            Self::Cli {
                program,
                transcript,
            } => Request {
                name: CliProgram::from(*program).name(),
                input: json!(transcript),
                key: None,
            },
        }
    }

    /// Asks for the next round. `on_text` gets each piece of text as it arrives.
    pub async fn round(
        &self,
        ai: &Ai,
        settings: &Settings<'_>,
        on_text: &mut (dyn FnMut(&str) + Send),
    ) -> Result<Round, RoundError> {
        let http = &ai.0.http;
        Ok(match self {
            Self::Anthropic {
                key,
                system,
                messages,
            } => anthropic_round(http, key, system, messages, settings, on_text).await?,
            Self::OpenAi {
                key,
                endpoint,
                messages,
            } => openai_round(http, key, endpoint, messages, settings, on_text).await?,
            Self::Cli {
                program,
                transcript,
            } => {
                let prompt = format!(
                    "{transcript}\n\n{}\n\nWrite the assistant's next reply.",
                    cli::instructions(settings.tools)
                );
                let mut holdback = cli::Holdback::default();
                let reply =
                    ai.0.clis
                        .ask(
                            *program,
                            settings.model,
                            prompt,
                            Priority::Chat,
                            &mut |piece| {
                                let shown = holdback.push(piece);
                                if !shown.is_empty() {
                                    on_text(&shown);
                                }
                            },
                        )
                        .await?;
                let (rest, tool_calls) = holdback.finish();
                if !rest.is_empty() {
                    on_text(&rest);
                }
                Round {
                    tool_calls,
                    usage: reply.usage,
                    text: reply.text,
                }
            }
        })
    }

    /// Adds what the model said in `round`, and the results of the tools it asked for,
    /// in the order it asked for them.
    pub fn add_round(&mut self, round: &Round, results: &[String]) {
        match self {
            Self::Anthropic { messages, .. } => {
                let mut content = Vec::new();
                if !round.text.is_empty() {
                    content.push(json!({ "type": "text", "text": round.text }));
                }
                content.extend(round.tool_calls.iter().map(|call| {
                    json!({ "type": "tool_use", "id": call.id, "name": call.name, "input": call.input })
                }));
                messages.push(json!({ "role": "assistant", "content": content }));
                let results: Vec<Value> = round
                    .tool_calls
                    .iter()
                    .zip(results)
                    .map(|(call, result)| {
                        json!({ "type": "tool_result", "tool_use_id": call.id, "content": result })
                    })
                    .collect();
                messages.push(json!({ "role": "user", "content": results }));
            }
            Self::Cli { transcript, .. } => {
                let text = match round.text.find("<tool_call>") {
                    Some(start) => &round.text[..start],
                    None => &round.text,
                };
                cli::push_turn(transcript, "Assistant", text.trim());
                for call in &round.tool_calls {
                    transcript.push('\n');
                    transcript.push_str(&cli::request(call));
                }
                transcript.push_str("\n\nTool results:");
                for (call, result) in round.tool_calls.iter().zip(results) {
                    transcript.push('\n');
                    transcript.push_str(&cli::result(call, result));
                }
            }
            Self::OpenAi { messages, .. } => {
                let calls: Vec<Value> = round
                    .tool_calls
                    .iter()
                    .map(|call| {
                        json!({
                            "id": call.id,
                            "type": "function",
                            "function": { "name": call.name, "arguments": call.arguments },
                        })
                    })
                    .collect();
                messages.push(json!({
                    "role": "assistant",
                    "content": round.text,
                    "tool_calls": calls,
                }));
                for (call, result) in round.tool_calls.iter().zip(results) {
                    messages.push(
                        json!({ "role": "tool", "tool_call_id": call.id, "content": result }),
                    );
                }
            }
        }
    }
}

/// Why a round gave no answer: an API's, or a program's.
#[derive(Debug, thiserror::Error)]
pub(crate) enum RoundError {
    #[error(transparent)]
    Provider(#[from] ProviderError),
    #[error(transparent)]
    Cli(#[from] cli::CliError),
}

async fn anthropic_round(
    http: &Http,
    key: &SecretString,
    system: &str,
    messages: &[Value],
    settings: &Settings<'_>,
    on_text: &mut (dyn FnMut(&str) + Send),
) -> Result<Round, ProviderError> {
    let tools: Vec<Value> = settings
        .tools
        .iter()
        .map(|tool| {
            json!({
                "name": tool.name,
                "description": tool.description,
                "input_schema": tool.input_schema,
            })
        })
        .collect();
    let mut body = json!({
        "model": settings.model,
        "max_tokens": settings.max_tokens,
        "temperature": settings.temperature,
        "messages": messages,
        "tools": tools,
        "stream": true,
    });
    if !system.is_empty() {
        body["system"] = system.into();
    }
    let mut events = http.stream(Api::Anthropic { key }, &body).await?;

    /// A block of the answer, by its index.
    enum Block {
        Text,
        Tool {
            id: String,
            name: String,
            input: Value,
            json: String,
        },
    }
    let mut blocks: Vec<(u64, Block)> = Vec::new();
    let mut text = String::new();
    let mut usage = Usage {
        input_tokens: 0,
        output_tokens: 0,
    };
    while let Some(data) = events.next().await? {
        let event: Value = serde_json::from_str(&data).map_err(|_| ProviderError::BadOutput)?;
        let index = event["index"].as_u64().unwrap_or_default();
        match event["type"].as_str().unwrap_or_default() {
            "message_start" => {
                usage.input_tokens = count(&event["message"]["usage"]["input_tokens"]);
                usage.output_tokens = count(&event["message"]["usage"]["output_tokens"]);
            }
            "content_block_start" => {
                let block = &event["content_block"];
                let block = if block["type"] == "tool_use" {
                    Block::Tool {
                        id: block["id"].as_str().unwrap_or_default().to_owned(),
                        name: block["name"].as_str().unwrap_or_default().to_owned(),
                        input: block["input"].clone(),
                        json: String::new(),
                    }
                } else {
                    Block::Text
                };
                blocks.push((index, block));
            }
            "content_block_delta" => {
                let delta = &event["delta"];
                match delta["type"].as_str().unwrap_or_default() {
                    "text_delta" => {
                        let piece = delta["text"].as_str().unwrap_or_default();
                        text.push_str(piece);
                        on_text(piece);
                    }
                    "input_json_delta" => {
                        let piece = delta["partial_json"].as_str().unwrap_or_default();
                        if let Some((_, Block::Tool { json, .. })) =
                            blocks.iter_mut().find(|(at, _)| *at == index)
                        {
                            json.push_str(piece);
                        }
                    }
                    _ => {}
                }
            }
            "message_delta" => {
                if let Some(output) = event["usage"]["output_tokens"].as_i64() {
                    usage.output_tokens = i32::try_from(output).unwrap_or(i32::MAX);
                }
            }
            "error" => {
                let message = event["error"]["message"]
                    .as_str()
                    .unwrap_or("an unknown error");
                return Err(ProviderError::Stopped(message.to_owned()));
            }
            _ => {}
        }
    }
    let tool_calls = blocks
        .into_iter()
        .filter_map(|(_, block)| match block {
            Block::Text => None,
            Block::Tool {
                id,
                name,
                input,
                json,
            } => {
                let input = if json.trim().is_empty() {
                    if input.is_object() { input } else { json!({}) }
                } else {
                    serde_json::from_str(&json).unwrap_or_else(|_| json!({ "raw": json }))
                };
                let arguments = input.to_string();
                Some(ToolCall {
                    id,
                    name,
                    input,
                    arguments,
                })
            }
        })
        .collect();
    Ok(Round {
        tool_calls,
        usage: Some(usage),
        text,
    })
}

async fn openai_round(
    http: &Http,
    key: &SecretString,
    endpoint: &str,
    messages: &[Value],
    settings: &Settings<'_>,
    on_text: &mut (dyn FnMut(&str) + Send),
) -> Result<Round, ProviderError> {
    let tools: Vec<Value> = settings
        .tools
        .iter()
        .map(|tool| {
            json!({
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": tool.input_schema,
                },
            })
        })
        .collect();
    let body = json!({
        "model": settings.model,
        "max_tokens": settings.max_tokens,
        "temperature": settings.temperature,
        "messages": messages,
        "tools": tools,
        "stream": true,
        "stream_options": { "include_usage": true },
    });
    let mut events = http.stream(Api::OpenAi { endpoint, key }, &body).await?;

    /// A tool call as it arrives in pieces, by its index.
    struct Pieces {
        index: u64,
        id: String,
        name: String,
        arguments: String,
    }
    let mut calls: Vec<Pieces> = Vec::new();
    let mut text = String::new();
    let mut usage = None;
    while let Some(data) = events.next().await? {
        if data.trim() == "[DONE]" {
            break;
        }
        let chunk: Value = serde_json::from_str(&data).map_err(|_| ProviderError::BadOutput)?;
        if let Some(error) = chunk.get("error") {
            let message = error["message"].as_str().unwrap_or("an unknown error");
            return Err(ProviderError::Stopped(message.to_owned()));
        }
        let delta = &chunk["choices"][0]["delta"];
        if let Some(piece) = delta["content"].as_str().filter(|piece| !piece.is_empty()) {
            text.push_str(piece);
            on_text(piece);
        }
        for call in delta["tool_calls"].as_array().into_iter().flatten() {
            let index = call["index"].as_u64().unwrap_or_default();
            let at = match calls.iter().position(|pieces| pieces.index == index) {
                Some(at) => at,
                None => {
                    calls.push(Pieces {
                        index,
                        id: String::new(),
                        name: String::new(),
                        arguments: String::new(),
                    });
                    calls.len() - 1
                }
            };
            let pieces = &mut calls[at];
            if let Some(id) = call["id"].as_str().filter(|id| !id.is_empty()) {
                id.clone_into(&mut pieces.id);
            }
            if let Some(name) = call["function"]["name"]
                .as_str()
                .filter(|name| !name.is_empty())
            {
                name.clone_into(&mut pieces.name);
            }
            if let Some(arguments) = call["function"]["arguments"].as_str() {
                pieces.arguments.push_str(arguments);
            }
        }
        // An answer without tools ends with its usage. One with tools goes on to them.
        if calls.is_empty() && chunk["usage"].is_object() {
            usage = Some(Usage {
                input_tokens: count(&chunk["usage"]["prompt_tokens"]),
                output_tokens: count(&chunk["usage"]["completion_tokens"]),
            });
            break;
        }
    }
    let tool_calls = calls
        .into_iter()
        .map(|pieces| ToolCall {
            input: serde_json::from_str(&pieces.arguments)
                .unwrap_or_else(|_| json!({ "raw": pieces.arguments })),
            id: pieces.id,
            name: pieces.name,
            arguments: pieces.arguments,
        })
        .collect();
    Ok(Round {
        tool_calls,
        usage,
        text,
    })
}

/// A whole number of tokens, or 0.
fn count(value: &Value) -> i32 {
    value
        .as_i64()
        .map_or(0, |count| i32::try_from(count).unwrap_or(i32::MAX))
}
