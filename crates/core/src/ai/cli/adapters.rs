//! What is particular to `claude` and `codex`: the options that switch their own tools
//! off, and how to read what they write.

use serde_json::Value;

use super::{CliError, CliProgram};
use crate::ai::stream::Usage;

/// The arguments for one answer. The prompt goes on standard input.
pub(super) fn arguments(program: CliProgram, model: Option<&str>) -> Vec<String> {
    let mut arguments: Vec<&str> = match program {
        // The options #25 settled on: no tools, no settings files, no MCP servers, no
        // skills, and nothing saved.
        CliProgram::Claude => vec![
            "-p",
            "--output-format",
            "stream-json",
            "--verbose",
            "--include-partial-messages",
            "--tools",
            "",
            "--restricted",
            "--strict-mcp-config",
            "--disable-slash-commands",
            "--no-session-persistence",
        ],
        // A read-only sandbox, no user settings or rules, nothing saved, and no shell or
        // web search.
        CliProgram::Codex => vec![
            "exec",
            "--json",
            "--sandbox",
            "read-only",
            "--skip-git-repo-check",
            "--ephemeral",
            "--ignore-user-config",
            "--ignore-rules",
            "--disable",
            "shell_tool",
            "--disable",
            "unified_exec",
            "-c",
            "web_search=\"disabled\"",
        ],
        CliProgram::Gh => Vec::new(),
    };
    if let Some(model) = model.filter(|model| !model.is_empty() && *model != DEFAULT_MODEL) {
        arguments.extend(["--model", model]);
    }
    if program == CliProgram::Codex {
        // Read the prompt from standard input.
        arguments.push("-");
    }
    arguments.into_iter().map(str::to_owned).collect()
}

/// The model name that leaves the choice to the program.
pub(crate) const DEFAULT_MODEL: &str = "default";

/// What a program answered.
#[derive(Debug)]
pub(crate) struct CliReply {
    pub text: String,
    pub usage: Option<Usage>,
}

/// Reads one answer's lines as they come.
pub(super) struct Reader {
    program: CliProgram,
    text: String,
    /// Whether `claude` streamed the text in pieces, so its whole messages repeat it.
    streamed: bool,
    usage: Option<Usage>,
    /// The answer is complete.
    finished: bool,
    failure: Option<CliError>,
    /// `codex`'s latest error, which counts only if the turn never completes.
    last_error: Option<String>,
}

/// The content blocks that are only text. Anything else is a tool.
const TEXT_BLOCKS: [&str; 3] = ["text", "thinking", "redacted_thinking"];

/// `codex`'s items that are no tool.
const CODEX_ITEMS: [&str; 4] = ["agent_message", "reasoning", "todo_list", "error"];

impl Reader {
    pub fn new(program: CliProgram) -> Self {
        Self {
            program,
            text: String::new(),
            streamed: false,
            usage: None,
            finished: false,
            failure: None,
            last_error: None,
        }
    }

    /// Reads a line. `on_text` gets each new piece of the answer. `Err` stops the program:
    /// it used one of its own tools.
    pub fn line(
        &mut self,
        line: &str,
        on_text: &mut (dyn FnMut(&str) + Send),
    ) -> Result<(), CliError> {
        // A line that isn't JSON, such as a warning, says nothing about the answer.
        let Ok(event) = serde_json::from_str::<Value>(line) else {
            return Ok(());
        };
        match self.program {
            CliProgram::Claude => self.claude(&event, on_text),
            CliProgram::Codex => self.codex(&event, on_text),
            CliProgram::Gh => Ok(()),
        }
    }

    fn text(&mut self, piece: &str, on_text: &mut (dyn FnMut(&str) + Send)) {
        if !piece.is_empty() {
            self.text.push_str(piece);
            on_text(piece);
        }
    }

    fn claude(
        &mut self,
        event: &Value,
        on_text: &mut (dyn FnMut(&str) + Send),
    ) -> Result<(), CliError> {
        let used_tool = Err(CliError::UsedOwnTool(self.program));
        match event["type"].as_str().unwrap_or_default() {
            "stream_event" => {
                let inner = &event["event"];
                match inner["type"].as_str().unwrap_or_default() {
                    "content_block_start" => {
                        let kind = inner["content_block"]["type"].as_str().unwrap_or_default();
                        if !TEXT_BLOCKS.contains(&kind) {
                            return used_tool;
                        }
                    }
                    "content_block_delta" => {
                        let delta = &inner["delta"];
                        match delta["type"].as_str().unwrap_or_default() {
                            "text_delta" => {
                                self.streamed = true;
                                self.text(delta["text"].as_str().unwrap_or_default(), on_text);
                            }
                            "thinking_delta" | "signature_delta" => {}
                            _ => return used_tool,
                        }
                    }
                    _ => {}
                }
            }
            "assistant" => {
                let blocks = event["message"]["content"].as_array().cloned();
                for block in blocks.unwrap_or_default() {
                    let kind = block["type"].as_str().unwrap_or_default();
                    if !TEXT_BLOCKS.contains(&kind) {
                        return used_tool;
                    }
                    if kind == "text" && !self.streamed {
                        self.text(block["text"].as_str().unwrap_or_default(), on_text);
                    }
                }
            }
            // Only a tool's result comes back as the user's turn.
            "user" => return used_tool,
            "result" => {
                let text = event["result"].as_str().unwrap_or_default();
                if event["is_error"].as_bool() == Some(true)
                    || event["subtype"]
                        .as_str()
                        .is_some_and(|kind| kind != "success")
                {
                    self.failure = Some(classify(self.program, text));
                } else if self.text.is_empty() {
                    self.text(text, on_text);
                }
                self.usage = usage(&event["usage"]);
                self.finished = true;
            }
            _ => {}
        }
        Ok(())
    }

    fn codex(
        &mut self,
        event: &Value,
        on_text: &mut (dyn FnMut(&str) + Send),
    ) -> Result<(), CliError> {
        match event["type"].as_str().unwrap_or_default() {
            "item.started" | "item.updated" | "item.completed" => {
                let item = &event["item"];
                let kind = item["type"].as_str().unwrap_or_default();
                if !CODEX_ITEMS.contains(&kind) {
                    return Err(CliError::UsedOwnTool(self.program));
                }
                if kind == "agent_message" && event["type"] == "item.completed" {
                    if !self.text.is_empty() {
                        self.text("\n\n", on_text);
                    }
                    self.text(item["text"].as_str().unwrap_or_default(), on_text);
                }
            }
            "turn.completed" => {
                self.usage = usage(&event["usage"]);
                self.finished = true;
            }
            "turn.failed" => {
                let message = event["error"]["message"].as_str().unwrap_or_default();
                self.failure = Some(classify(self.program, message));
                self.finished = true;
            }
            "error" => {
                self.last_error = event["message"].as_str().map(str::to_owned);
            }
            _ => {}
        }
        Ok(())
    }

    /// The answer, once the program ended with `code`, having written `stderr`.
    pub fn finish(self, code: Option<i32>, stderr: &str) -> Result<CliReply, CliError> {
        if let Some(failure) = self.failure {
            return Err(failure);
        }
        if self.finished {
            return Ok(CliReply {
                text: self.text,
                usage: self.usage,
            });
        }
        let message = self.last_error.as_deref().unwrap_or(stderr);
        if code == Some(0) && message.trim().is_empty() {
            return Err(CliError::BadOutput(self.program));
        }
        Err(classify(self.program, message))
    }
}

/// The error that a program's message describes.
pub(super) fn classify(program: CliProgram, message: &str) -> CliError {
    let message = message.to_lowercase();
    let says = |words: &[&str]| words.iter().any(|word| message.contains(word));
    if says(&[
        "rate limit",
        "rate_limit",
        "usage limit",
        "limit reached",
        "too many requests",
        "429",
        "overloaded",
        "quota",
    ]) {
        CliError::RateLimited(program)
    } else if says(&[
        "not logged in",
        "/login",
        "log in",
        "login",
        "sign in",
        "invalid api key",
        "authentication",
        "unauthorized",
        "401",
    ]) {
        CliError::NotSignedIn(program)
    } else {
        CliError::BadOutput(program)
    }
}

fn usage(value: &Value) -> Option<Usage> {
    let count = |name: &str| {
        value[name]
            .as_i64()
            .map(|count| i32::try_from(count).unwrap_or(i32::MAX))
    };
    Some(Usage {
        input_tokens: count("input_tokens")?,
        output_tokens: count("output_tokens").unwrap_or_default(),
    })
}
