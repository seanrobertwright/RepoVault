//! RepoVault's tools for a program, in plain text (#25). The program's own tools are off,
//! so the model asks for one of RepoVault's by writing
//!
//! ```text
//! <tool_call>{"name": "github_search", "input": {"query": "rust parser"}}</tool_call>
//! ```
//!
//! and RepoVault runs it and asks again with the result. Text that may be the start of a
//! request is held back until it is clear, so the chat never shows half of one.

use serde_json::{Value, json};

use crate::ai::stream::{Tool, ToolCall};

const OPEN: &str = "<tool_call>";
const CLOSE: &str = "</tool_call>";

/// How to ask for the tools, for the prompt.
pub(crate) fn instructions(tools: &[Tool]) -> String {
    let list: Vec<String> = tools
        .iter()
        .map(|tool| {
            format!(
                "- {}: {}\n  Input (JSON Schema): {}",
                tool.name, tool.description, tool.input_schema
            )
        })
        .collect();
    format!(
        "## Tools

You have no tools of your own. Don't try to read files, run commands or browse the web. \
RepoVault runs these tools for you instead:

{}

To use one, write a line with only this, and nothing after it:

{OPEN}{{\"name\": \"<tool name>\", \"input\": {{...}}}}{CLOSE}

You may ask for several, one per line. Then stop writing: RepoVault runs them and asks \
you again, with each result in a <tool_result> block. When you need no more tools, \
write your answer for the user without any {OPEN}.",
        list.join("\n")
    )
}

/// A tool's result, for the next prompt.
pub(crate) fn result(call: &ToolCall, result: &str) -> String {
    format!("<tool_result name=\"{}\">{result}</tool_result>", call.name)
}

/// The request as the model wrote it, for the next prompt.
pub(crate) fn request(call: &ToolCall) -> String {
    format!(
        "{OPEN}{}{CLOSE}",
        json!({ "name": call.name, "input": call.input })
    )
}

/// Splits an answer as it streams into the text to show and the tools asked for.
#[derive(Default)]
pub(crate) struct Holdback {
    /// Text not yet shown: perhaps the start of a request, or a request not yet closed.
    held: String,
    /// Inside a request.
    in_call: bool,
    calls: Vec<ToolCall>,
}

impl Holdback {
    /// Takes the next piece, and returns what may be shown now.
    pub fn push(&mut self, piece: &str) -> String {
        self.held.push_str(piece);
        let mut shown = String::new();
        loop {
            if self.in_call {
                let Some(end) = self.held.find(CLOSE) else {
                    return shown;
                };
                let body = self.held[..end].to_owned();
                self.held.drain(..end + CLOSE.len());
                self.in_call = false;
                self.calls.push(call(&body, self.calls.len()));
                continue;
            }
            if let Some(start) = self.held.find(OPEN) {
                if self.calls.is_empty() {
                    shown.push_str(&self.held[..start]);
                }
                self.held.drain(..start + OPEN.len());
                self.in_call = true;
                continue;
            }
            // Keep back an end that could be the start of a request.
            let keep = (1..OPEN.len())
                .rev()
                .find(|&length| self.held.ends_with(&OPEN[..length]))
                .unwrap_or(0);
            let cut = self.held.len() - keep;
            // Once the model asked for a tool, what follows isn't shown: it waits for the
            // results, which it may have made up.
            if self.calls.is_empty() {
                shown.push_str(&self.held[..cut]);
            }
            self.held.drain(..cut);
            return shown;
        }
    }

    /// The rest of the text to show, and the tools asked for. A request that was never
    /// closed is dropped.
    pub fn finish(mut self) -> (String, Vec<ToolCall>) {
        let rest = if self.in_call || !self.calls.is_empty() {
            String::new()
        } else {
            std::mem::take(&mut self.held)
        };
        (rest, self.calls)
    }
}

fn call(body: &str, index: usize) -> ToolCall {
    let value: Value = serde_json::from_str(body.trim()).unwrap_or_else(|_| json!({}));
    let name = value["name"].as_str().unwrap_or_default().to_owned();
    let input = if value["input"].is_object() {
        value["input"].clone()
    } else {
        json!({})
    };
    ToolCall::new(format!("call_{index}"), name, input)
}
