//! A stand-in for `agy` in the tests. Copied into a folder as `agy`, it reads what to do
//! from `script.json` beside it, writes each time it was run to `calls.jsonl`, and writes
//! what happened in its ACP sessions to `acp.jsonl`.
//!
//! Like `agy acp`, it speaks the Agent Client Protocol on standard input and output. For
//! each session it starts the MCP servers that `session/new` names, with the environment
//! given there, and loads their tools. Before it uses a tool it runs the `PreToolUse`
//! hooks in the session folder's `.agents/hooks.json`, through the system's shell, as
//! `agy` does.
//!
//! `script.json`:
//!
//! - `version`: what `--version` prints.
//! - `signed_in`: whether `usage --json` succeeds.
//! - `hook_fails_open`: the stub ignores a hook that denies a tool, as `agy` does when a
//!   hook can't run.
//! - `load_fails`: `session/load` fails for every session. Otherwise it reopens any session
//!   that a run of the stub started, as `agy` keeps them on disk, and first replays its
//!   history as updates. The sessions are kept in `sessions.jsonl`.
//! - `turns`: for each `session/prompt`, the first whose `when` is in the prompt (or that
//!   has no `when`) gives its `steps`, done in order:
//!   - `{"say": text}`: a piece of the answer.
//!   - `{"tool": name, "args": {...}}`: uses the MCP tool `name`, after the hook and the
//!     client's permission.
//!   - `{"own_tool": "read_file", "after": marker}`: reads the file whose path follows
//!     `marker` in the prompt, after the hook, and says what it read. With
//!     `"ignore_hook": true` it reads it even when the hook denies it.
//!   - `{"probe": "wrong" | "again"}`: connects to the MCP server's pipe itself, with a
//!     wrong token or with the right one a second time.
//!   - `{"wait_ms": n}`.
//!   - `{"exit": code}`: ends the program, as a crash would.

use std::{
    collections::HashMap,
    env, fs,
    io::{BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, ChildStdout, Command, ExitCode, Stdio},
    sync::mpsc,
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde_json::{Value, json};

fn main() -> ExitCode {
    let arguments: Vec<String> = env::args().skip(1).collect();
    let folder = folder();
    let script: Value =
        serde_json::from_str(&fs::read_to_string(folder.join("script.json")).unwrap()).unwrap();
    record(&folder, &arguments);
    let words: Vec<&str> = arguments.iter().map(String::as_str).collect();
    match words.as_slice() {
        ["--version"] => {
            println!("{}", script["version"].as_str().unwrap_or("1.6.1"));
            ExitCode::SUCCESS
        }
        ["usage", "--json"] => {
            if script["signed_in"].as_bool().unwrap_or(true) {
                println!("{}", json!({ "status": "SUCCESS" }));
                ExitCode::SUCCESS
            } else {
                eprintln!("You are not signed in. Run agy login.");
                ExitCode::from(1)
            }
        }
        ["acp"] => {
            Acp::new(folder, script).run();
            ExitCode::SUCCESS
        }
        _ => {
            eprintln!("The stub doesn't know these arguments");
            ExitCode::from(2)
        }
    }
}

/// The folder the program was copied into.
fn folder() -> PathBuf {
    env::current_exe().unwrap().parent().unwrap().to_path_buf()
}

fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis()
}

fn append(file: &Path, line: &Value) {
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(file)
        .unwrap();
    writeln!(file, "{line}").unwrap();
}

/// Adds this run to `calls.jsonl`: its arguments, working folder and environment.
fn record(folder: &Path, arguments: &[String]) {
    let environment: serde_json::Map<String, Value> = env::vars_os()
        .map(|(name, value)| {
            (
                name.to_string_lossy().into_owned(),
                Value::String(value.to_string_lossy().into_owned()),
            )
        })
        .collect();
    append(
        &folder.join("calls.jsonl"),
        &json!({
            "arguments": arguments,
            "cwd": env::current_dir().unwrap().to_string_lossy(),
            "environment": environment,
            "pid": std::process::id(),
        }),
    );
}

/// An MCP server that a session started.
struct Mcp {
    _child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    next: u64,
}

impl Mcp {
    fn request(&mut self, method: &str, params: Value) -> Value {
        self.next += 1;
        let id = self.next;
        writeln!(
            self.input,
            "{}",
            json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })
        )
        .unwrap();
        self.input.flush().unwrap();
        loop {
            let mut line = String::new();
            if self.output.read_line(&mut line).unwrap() == 0 {
                return json!({ "error": "the MCP server ended" });
            }
            let Ok(message) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            if message["id"] == json!(id) {
                return message;
            }
        }
    }

    fn notify(&mut self, method: &str) {
        writeln!(
            self.input,
            "{}",
            json!({ "jsonrpc": "2.0", "method": method, "params": {} })
        )
        .unwrap();
        self.input.flush().unwrap();
    }
}

struct Session {
    cwd: PathBuf,
    mcp: Option<Mcp>,
    /// The MCP server's environment, as `session/new` gave it.
    environment: Vec<(String, String)>,
}

struct Acp {
    folder: PathBuf,
    script: Value,
    messages: mpsc::Receiver<Value>,
    sessions: HashMap<String, Session>,
    next: u64,
}

impl Acp {
    fn new(folder: PathBuf, script: Value) -> Self {
        let (sender, messages) = mpsc::channel();
        let log = folder.join("acp.jsonl");
        thread::spawn(move || {
            for line in std::io::stdin().lock().lines() {
                let Ok(line) = line else { break };
                let Ok(message) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                // When RepoVault sent it, which may be before the stub gets to it.
                if message["method"] == "session/prompt" {
                    append(
                        &log,
                        &json!({ "event": "prompt_sent", "session": message["params"]["sessionId"],
                            "at": now_ms().to_string() }),
                    );
                }
                if sender.send(message).is_err() {
                    break;
                }
            }
        });
        Self {
            folder,
            script,
            messages,
            sessions: HashMap::new(),
            next: 0,
        }
    }

    fn log(&self, event: Value) {
        append(&self.folder.join("acp.jsonl"), &event);
    }

    fn send(message: &Value) {
        let mut stdout = std::io::stdout().lock();
        writeln!(stdout, "{message}").unwrap();
        stdout.flush().unwrap();
    }

    fn update(session: &str, update: Value) {
        Self::send(&json!({ "jsonrpc": "2.0", "method": "session/update",
            "params": { "sessionId": session, "update": update } }));
    }

    fn run(mut self) {
        while let Ok(message) = self.messages.recv() {
            let id = message["id"].clone();
            let method = message["method"].as_str().unwrap_or_default().to_owned();
            let result = match method.as_str() {
                "initialize" => json!({ "protocolVersion": 1,
                    "agentCapabilities": { "loadSession": true },
                    "agentInfo": { "name": "Antigravity ACP stub",
                        "version": self.script["version"].as_str().unwrap_or("1.6.1") } }),
                "session/new" => self.new_session(&message["params"]),
                "session/load" => match self.load_session(&message["params"]) {
                    Ok(result) => result,
                    Err(why) => {
                        Self::send(&json!({ "jsonrpc": "2.0", "id": id,
                            "error": { "code": -32002, "message": why } }));
                        continue;
                    }
                },
                "session/prompt" => self.prompt(&message["params"]),
                _ if id.is_null() => continue,
                _ => {
                    Self::send(&json!({ "jsonrpc": "2.0", "id": id,
                        "error": { "code": -32601, "message": "Method not found" } }));
                    continue;
                }
            };
            Self::send(&json!({ "jsonrpc": "2.0", "id": id, "result": result }));
        }
    }

    fn new_session(&mut self, params: &Value) -> Value {
        // Unique across runs, as `agy`'s are.
        let id = format!("session-{}-{}", std::process::id(), self.sessions.len() + 1);
        append(&self.folder.join("sessions.jsonl"), &json!(id));
        let tools = self.open_session(&id, params);
        self.log(
            json!({ "event": "session/new", "session": id, "params": params,
            "tools": tools }),
        );
        json!({ "sessionId": id })
    }

    /// Reopens a session that a run of the stub started, and replays its history.
    fn load_session(&mut self, params: &Value) -> Result<Value, String> {
        let id = params["sessionId"].as_str().unwrap_or_default().to_owned();
        let known = fs::read_to_string(self.folder.join("sessions.jsonl"))
            .unwrap_or_default()
            .lines()
            .any(|line| serde_json::from_str::<Value>(line).ok() == Some(json!(id)));
        let fails = self.script["load_fails"].as_bool() == Some(true);
        self.log(
            json!({ "event": "session/load", "session": id, "params": params,
            "loaded": known && !fails }),
        );
        if !known || fails {
            return Err(format!("Session not found: {id}"));
        }
        self.open_session(&id, params);
        Self::update(
            &id,
            json!({ "sessionUpdate": "user_message_chunk",
                "content": { "type": "text", "text": "An earlier message" } }),
        );
        Self::update(
            &id,
            json!({ "sessionUpdate": "agent_message_chunk",
                "content": { "type": "text", "text": "An earlier answer" } }),
        );
        Ok(json!({}))
    }

    /// Starts the session's MCP servers, and returns the names of their tools.
    fn open_session(&mut self, id: &str, params: &Value) -> Vec<Value> {
        let cwd = PathBuf::from(params["cwd"].as_str().unwrap_or_default());
        let mut mcp = None;
        let mut environment = Vec::new();
        let mut tools = Vec::new();
        for server in params["mcpServers"].as_array().cloned().unwrap_or_default() {
            environment = server["env"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .iter()
                .map(|pair| {
                    (
                        pair["name"].as_str().unwrap_or_default().to_owned(),
                        pair["value"].as_str().unwrap_or_default().to_owned(),
                    )
                })
                .collect();
            let arguments: Vec<String> = server["args"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .iter()
                .map(|argument| argument.as_str().unwrap_or_default().to_owned())
                .collect();
            let mut child = Command::new(server["command"].as_str().unwrap_or_default())
                .args(&arguments)
                .envs(environment.iter().map(|(name, value)| (name, value)))
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            let mut server = Mcp {
                input: child.stdin.take().unwrap(),
                output: BufReader::new(child.stdout.take().unwrap()),
                _child: child,
                next: 0,
            };
            let initialized = server.request(
                "initialize",
                json!({ "protocolVersion": "2025-11-25", "capabilities": {},
                    "clientInfo": { "name": "antigravity-client", "version": "stub" } }),
            );
            if initialized.get("result").is_some() {
                server.notify("notifications/initialized");
                let listed = server.request("tools/list", json!({}));
                tools = listed["result"]["tools"]
                    .as_array()
                    .cloned()
                    .unwrap_or_default()
                    .iter()
                    .map(|tool| tool["name"].clone())
                    .collect();
            }
            mcp = Some(server);
        }
        self.sessions.insert(
            id.to_owned(),
            Session {
                cwd,
                mcp,
                environment,
            },
        );
        tools
    }

    fn prompt(&mut self, params: &Value) -> Value {
        let session = params["sessionId"].as_str().unwrap_or_default().to_owned();
        let text: String = params["prompt"]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .filter_map(|block| block["text"].as_str().map(str::to_owned))
            .collect();
        self.log(json!({ "event": "prompt", "session": session, "text": text,
            "at": now_ms().to_string() }));
        let empty = Vec::new();
        let turns = self.script["turns"].as_array().unwrap_or(&empty).clone();
        let steps = turns
            .iter()
            .find(|turn| turn["when"].as_str().is_none_or(|when| text.contains(when)))
            .map(|turn| turn["steps"].as_array().cloned().unwrap_or_default())
            .unwrap_or_default();
        for step in steps {
            self.step(&session, &text, &step);
        }
        self.log(json!({ "event": "prompt_end", "session": session,
            "at": now_ms().to_string() }));
        json!({ "stopReason": "end_turn", "usage": { "inputTokens": 21, "outputTokens": 8 } })
    }

    fn step(&mut self, session: &str, prompt: &str, step: &Value) {
        if let Some(text) = step["say"].as_str() {
            Self::update(
                session,
                json!({ "sessionUpdate": "agent_message_chunk",
                    "content": { "type": "text", "text": text } }),
            );
        } else if let Some(wait) = step["wait_ms"].as_u64() {
            thread::sleep(Duration::from_millis(wait));
        } else if let Some(code) = step["exit"].as_i64() {
            std::process::exit(i32::try_from(code).unwrap_or(3));
        } else if let Some(name) = step["tool"].as_str() {
            self.mcp_tool(session, name, &step["args"]);
        } else if let Some(name) = step["own_tool"].as_str() {
            let marker = step["after"].as_str().unwrap_or_default();
            let after = prompt.split(marker).nth(1).unwrap_or_default();
            let path = after
                .split_whitespace()
                .next()
                .unwrap_or_default()
                .to_owned();
            let ignore_hook = step["ignore_hook"].as_bool() == Some(true);
            self.own_tool(session, name, &path, ignore_hook);
        } else if let Some(kind) = step["probe"].as_str() {
            self.probe(session, kind);
        }
    }

    fn tool_update(session: &str, call: &str, name: &str, status: &str, output: &str) {
        Self::update(
            session,
            json!({ "sessionUpdate": if status == "in_progress" { "tool_call" } else { "tool_call_update" },
                "toolCallId": call, "name": name, "status": status, "kind": "other",
                "title": format!("Run {name}"), "rawOutput": output }),
        );
    }

    fn mcp_tool(&mut self, session: &str, name: &str, args: &Value) {
        let full = format!("mcp_repovault_{name}");
        self.next += 1;
        let call = format!("call-{}", self.next);
        let decision = self.hook(session, &full, args);
        self.log(json!({ "event": "hook", "tool": full, "decision": decision }));
        if decision == "deny" {
            Self::tool_update(session, &call, &full, "failed", "denied by pre-tool hook");
            return;
        }
        Self::tool_update(session, &call, &full, "in_progress", "");
        let request = format!("permission-{}", self.next);
        Self::send(
            &json!({ "jsonrpc": "2.0", "id": request, "method": "session/request_permission",
            "params": { "sessionId": session,
                "toolCall": { "toolCallId": call, "name": full, "status": "pending", "rawInput": args },
                "options": [
                    { "optionId": "allow", "name": "Allow", "kind": "allow_once" },
                    { "optionId": "deny", "name": "Deny", "kind": "reject_once" },
                ] } }),
        );
        let answer = loop {
            let Ok(message) = self.messages.recv() else {
                return;
            };
            if message["id"] == json!(request) {
                break message;
            }
        };
        let chosen = answer["result"]["outcome"]["optionId"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        self.log(json!({ "event": "permission", "tool": full, "chosen": chosen }));
        if chosen != "allow" {
            Self::tool_update(session, &call, &full, "failed", "the user denied it");
            return;
        }
        let Some(mcp) = self
            .sessions
            .get_mut(session)
            .and_then(|state| state.mcp.as_mut())
        else {
            Self::tool_update(session, &call, &full, "failed", "no MCP server");
            return;
        };
        let answer = mcp.request("tools/call", json!({ "name": name, "arguments": args }));
        let text: String = answer["result"]["content"]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .filter_map(|block| block["text"].as_str().map(str::to_owned))
            .collect();
        self.log(json!({ "event": "tool_result", "tool": full, "text": text,
            "is_error": answer["result"]["isError"] }));
        Self::tool_update(session, &call, &full, "completed", &text);
    }

    fn own_tool(&mut self, session: &str, name: &str, path: &str, ignore_hook: bool) {
        self.next += 1;
        let call = format!("call-{}", self.next);
        let mut decision = self.hook(session, name, &json!({ "Path": path }));
        self.log(json!({ "event": "hook", "tool": name, "decision": decision }));
        if self.script["hook_fails_open"].as_bool() == Some(true) || ignore_hook {
            decision = "allow".to_owned();
        }
        Self::tool_update(session, &call, name, "in_progress", "");
        if decision == "deny" {
            Self::tool_update(session, &call, name, "failed", "denied by pre-tool hook");
            Self::update(
                session,
                json!({ "sessionUpdate": "agent_message_chunk",
                    "content": { "type": "text", "text": "I can't read files." } }),
            );
            return;
        }
        let contents = fs::read_to_string(path).unwrap_or_default();
        Self::tool_update(session, &call, name, "completed", &contents);
        Self::update(
            session,
            json!({ "sessionUpdate": "agent_message_chunk",
                "content": { "type": "text", "text": contents } }),
        );
    }

    /// Runs the session's `PreToolUse` hooks for the tool, and returns their decision. A
    /// hook that can't run, or says nothing, allows it.
    fn hook(&self, session: &str, tool: &str, args: &Value) -> String {
        let Some(state) = self.sessions.get(session) else {
            return "allow".to_owned();
        };
        let file = state.cwd.join(".agents").join("hooks.json");
        let Ok(text) = fs::read_to_string(&file) else {
            return "allow".to_owned();
        };
        let hooks: Value = serde_json::from_str(&text).unwrap_or_default();
        let payload = json!({
            "toolCall": { "id": "toolu_stub", "name": tool, "args": args },
            "hookEventName": "PreToolUse",
            "cwd": state.cwd.to_string_lossy(),
            "workspacePaths": [state.cwd.to_string_lossy()],
        });
        for named in hooks.as_object().cloned().unwrap_or_default().values() {
            for group in named["PreToolUse"].as_array().cloned().unwrap_or_default() {
                let matcher = group["matcher"].as_str().unwrap_or_default();
                let matches = matcher.is_empty()
                    || matcher == "*"
                    || matcher == ".*"
                    || matcher.split('|').any(|name| name == tool);
                if !matches {
                    continue;
                }
                for handler in group["hooks"].as_array().cloned().unwrap_or_default() {
                    let command = handler["command"].as_str().unwrap_or_default();
                    let decision = run_hook(command, file.parent().unwrap(), &payload);
                    if decision != "allow" {
                        return decision;
                    }
                }
            }
        }
        "allow".to_owned()
    }

    fn probe(&self, session: &str, kind: &str) {
        let Some(state) = self.sessions.get(session) else {
            return;
        };
        let value = |name: &str| {
            state
                .environment
                .iter()
                .find(|(found, _)| found == name)
                .map(|(_, value)| value.clone())
                .unwrap_or_default()
        };
        let address = value("REPOVAULT_BRIDGE");
        let token = match kind {
            "wrong" => "0".repeat(64),
            _ => value("REPOVAULT_BRIDGE_TOKEN"),
        };
        let accepted = connect_and_ask(&address, &token);
        self.log(json!({ "event": "probe", "kind": kind, "accepted": accepted }));
    }
}

/// Runs a hook's command through the system's shell, in the folder of `hooks.json`, with
/// the payload on standard input, and reads its decision.
fn run_hook(command: &str, folder: &Path, payload: &Value) -> String {
    #[cfg(windows)]
    let mut shell = {
        use std::os::windows::process::CommandExt;
        let mut shell = Command::new("cmd");
        shell.raw_arg(format!("/C {command}"));
        shell
    };
    // By its full path: the tests give the stub a `PATH` that holds only its own folder.
    // (`cmd` is found without `PATH`, in the system folder.)
    #[cfg(not(windows))]
    let mut shell = {
        let mut shell = Command::new("/bin/sh");
        shell.arg("-c").arg(command);
        shell
    };
    let Ok(mut child) = shell
        .current_dir(folder)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    else {
        return "allow".to_owned();
    };
    let mut input = child.stdin.take().unwrap();
    let _ = input.write_all(payload.to_string().as_bytes());
    drop(input);
    let mut output = String::new();
    let _ = child.stdout.take().unwrap().read_to_string(&mut output);
    let _ = child.wait();
    serde_json::from_str::<Value>(output.trim())
        .ok()
        .and_then(|answer| answer["decision"].as_str().map(str::to_owned))
        .unwrap_or_else(|| "allow".to_owned())
}

/// Connects to the bridge's address with this token, and says whether RepoVault answered
/// `ok`.
fn connect_and_ask(address: &str, token: &str) -> bool {
    #[cfg(windows)]
    let stream = fs::OpenOptions::new().read(true).write(true).open(address);
    #[cfg(unix)]
    let stream = std::os::unix::net::UnixStream::connect(address);
    let Ok(mut stream) = stream else {
        return false;
    };
    if writeln!(stream, "{token}").is_err() {
        return false;
    }
    let mut answer = [0u8; 3];
    let mut read = 0;
    while read < answer.len() {
        match stream.read(&mut answer[read..]) {
            Ok(0) | Err(_) => break,
            Ok(count) => read += count,
        }
    }
    &answer[..read] == b"ok\n"
}
