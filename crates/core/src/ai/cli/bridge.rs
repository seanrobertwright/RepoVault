//! How RepoVault's tools reach `agy`, and how `agy` is kept to them.
//!
//! - **The endpoint.** For each ACP session RepoVault listens on a private named pipe (a
//!   Unix socket in a private folder elsewhere) with a random name, and serves its tools
//!   there as an MCP server. A connection must first send the session's one-time token.
//!   Only the first connection that does is served; every other is closed.
//! - **The bridge.** `agy` can only start MCP servers, so it starts RepoVault's helper
//!   program with `mcp-bridge`, which connects to the endpoint with the token from its
//!   environment and copies MCP messages both ways.
//! - **The hook.** The session folder's `.agents/hooks.json` runs the helper with
//!   `agy-hook` before every tool. It allows RepoVault's tools and denies the rest. Hooks
//!   fail open, so the ACP client also ends the session when any other tool completes.

use std::{
    ffi::OsString,
    io::{Read, Write},
    path::Path,
    process::ExitCode,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use serde_json::{Value, json};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader},
    sync::{mpsc, oneshot},
    task::JoinHandle,
};

use crate::new_id;

/// The variable that gives the bridge the endpoint's address.
pub(super) const ADDRESS_VARIABLE: &str = "REPOVAULT_BRIDGE";
/// The variable that gives the bridge the one-time token.
pub(super) const TOKEN_VARIABLE: &str = "REPOVAULT_BRIDGE_TOKEN";
/// The MCP server's name, which `agy` puts before each of its tools.
pub(super) const SERVER_NAME: &str = "repovault";
/// How `agy` names RepoVault's tools: `mcp_repovault_github_search`.
pub(super) const TOOL_PREFIX: &str = "mcp_repovault_";

/// How long a connection may take to send its token.
const TOKEN_WAIT: Duration = Duration::from_secs(5);

/// Runs RepoVault's side of `agy` when `arguments` (the program's own, its name first)
/// ask for it: `mcp-bridge` or `agy-hook`. `None` for any other arguments, so that the
/// program goes on as usual. The desktop app calls this before anything else.
pub fn run_agy_helper(arguments: &[OsString]) -> Option<ExitCode> {
    match arguments.get(1)?.to_str()? {
        "mcp-bridge" => Some(bridge()),
        "agy-hook" => Some(hook()),
        _ => None,
    }
}

/// Whether `agy`'s name for a tool is one of RepoVault's.
pub(super) fn is_ours(tool: &str) -> bool {
    tool.starts_with(TOOL_PREFIX)
}

/// The `PreToolUse` hook: reads the tool call on standard input, and allows it only when
/// it is one of RepoVault's tools.
fn hook() -> ExitCode {
    let mut input = String::new();
    let _ = std::io::stdin().read_to_string(&mut input);
    let tool = serde_json::from_str::<Value>(&input)
        .ok()
        .and_then(|call| call["toolCall"]["name"].as_str().map(str::to_owned))
        .unwrap_or_default();
    let decision = if is_ours(&tool) {
        json!({ "decision": "allow" })
    } else {
        json!({ "decision": "deny",
            "reason": "RepoVault allows only its own tools in Scout chat." })
    };
    let mut stdout = std::io::stdout();
    let _ = writeln!(stdout, "{decision}").and_then(|()| stdout.flush());
    ExitCode::SUCCESS
}

/// The MCP bridge: connects to the endpoint and copies messages both ways until either
/// side ends.
fn bridge() -> ExitCode {
    let (Some(address), Ok(token)) = (
        std::env::var_os(ADDRESS_VARIABLE),
        std::env::var(TOKEN_VARIABLE),
    ) else {
        eprintln!("The MCP bridge needs {ADDRESS_VARIABLE} and {TOKEN_VARIABLE}.");
        return ExitCode::from(2);
    };
    let Ok(runtime) = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    else {
        return ExitCode::from(1);
    };
    runtime.block_on(relay(address, token))
}

async fn relay(address: OsString, token: String) -> ExitCode {
    let stream = match connect(&address).await {
        Ok(stream) => stream,
        Err(error) => {
            eprintln!("The MCP bridge can't reach RepoVault: {error}");
            return ExitCode::from(1);
        }
    };
    let (mut read, mut write) = tokio::io::split(stream);
    let mut answer = [0u8; 3];
    let accepted = write
        .write_all(format!("{token}\n").as_bytes())
        .await
        .is_ok()
        && read.read_exact(&mut answer).await.is_ok()
        && &answer == b"ok\n";
    if !accepted {
        eprintln!("RepoVault refused the MCP bridge.");
        return ExitCode::from(1);
    }
    // Standard input is read on a thread of its own, which needs nothing from the runtime.
    let (sender, mut received) = mpsc::unbounded_channel::<Vec<u8>>();
    std::thread::spawn(move || {
        let mut stdin = std::io::stdin().lock();
        let mut buffer = [0u8; 8192];
        loop {
            match stdin.read(&mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(read) => {
                    if sender.send(buffer[..read].to_vec()).is_err() {
                        break;
                    }
                }
            }
        }
    });
    let to_repovault = async {
        while let Some(bytes) = received.recv().await {
            if write.write_all(&bytes).await.is_err() {
                break;
            }
        }
        let _ = write.shutdown().await;
    };
    let from_repovault = async {
        let mut buffer = [0u8; 8192];
        let mut stdout = std::io::stdout();
        loop {
            match read.read(&mut buffer).await {
                Ok(0) | Err(_) => break,
                Ok(count) => {
                    if stdout
                        .write_all(&buffer[..count])
                        .and_then(|()| stdout.flush())
                        .is_err()
                    {
                        break;
                    }
                }
            }
        }
    };
    tokio::select! {
        () = to_repovault => {}
        () = from_repovault => {}
    }
    ExitCode::SUCCESS
}

#[cfg(windows)]
async fn connect(
    address: &OsString,
) -> std::io::Result<tokio::net::windows::named_pipe::NamedPipeClient> {
    use tokio::net::windows::named_pipe::ClientOptions;
    // The endpoint makes the next instance of its pipe just after one connects.
    const ERROR_PIPE_BUSY: i32 = 231;
    let mut tries = 0;
    loop {
        match ClientOptions::new().open(address) {
            Err(error) if error.raw_os_error() == Some(ERROR_PIPE_BUSY) && tries < 40 => {
                tries += 1;
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            other => return other,
        }
    }
}

#[cfg(unix)]
async fn connect(address: &OsString) -> std::io::Result<tokio::net::UnixStream> {
    tokio::net::UnixStream::connect(address).await
}

/// A tool call `agy` made, for the answer that is running.
#[derive(Debug)]
pub(crate) struct ToolRequest {
    /// The tool's own name, such as `github_search`.
    pub name: String,
    pub input: Value,
    /// Where the result goes, as JSON text.
    pub reply: oneshot::Sender<String>,
}

/// The tools one session offers, and the answer whose tool calls they serve now.
#[derive(Debug)]
pub(super) struct Desk {
    /// Each tool as MCP lists it.
    tools: Vec<Value>,
    names: Vec<String>,
    current: Mutex<Option<mpsc::UnboundedSender<ToolRequest>>>,
}

impl Desk {
    pub fn new(tools: &[super::super::stream::Tool]) -> Arc<Self> {
        Arc::new(Self {
            tools: tools
                .iter()
                .map(|tool| {
                    json!({ "name": tool.name, "description": tool.description,
                        "inputSchema": tool.input_schema })
                })
                .collect(),
            names: tools.iter().map(|tool| tool.name.to_owned()).collect(),
            current: Mutex::default(),
        })
    }

    /// Whether the session offers a tool of this name. A tool that changes data runs
    /// only once the user allows it (see [`crate::ai::approvals`]).
    pub fn offers(&self, name: &str) -> bool {
        self.names.iter().any(|offered| offered == name)
    }

    /// Sends the tool calls to `answer` until `close`.
    pub fn open(&self, answer: mpsc::UnboundedSender<ToolRequest>) {
        *self.current.lock().expect("the desk isn't poisoned") = Some(answer);
    }

    pub fn close(&self) {
        *self.current.lock().expect("the desk isn't poisoned") = None;
    }

    async fn call(&self, name: &str, input: Value) -> Result<String, String> {
        if !self.offers(name) {
            return Err(format!("Unknown tool: {name}"));
        }
        let (reply, result) = oneshot::channel();
        let sent = self
            .current
            .lock()
            .expect("the desk isn't poisoned")
            .as_ref()
            .is_some_and(|answer| {
                answer
                    .send(ToolRequest {
                        name: name.to_owned(),
                        input,
                        reply,
                    })
                    .is_ok()
            });
        if !sent {
            return Err("No answer is running.".to_owned());
        }
        result.await.map_err(|_| "The answer stopped.".to_owned())
    }
}

/// Where one session's bridge connects. Dropping it stops listening.
#[derive(Debug)]
pub(super) struct Endpoint {
    pub address: String,
    pub token: String,
    listening: JoinHandle<()>,
    /// The private folder of the socket, on Unix.
    _folder: Option<tempfile::TempDir>,
}

impl Drop for Endpoint {
    fn drop(&mut self) {
        self.listening.abort();
    }
}

impl Endpoint {
    /// Starts listening, with a new address and token. `root` is where a socket's folder
    /// goes, on Unix.
    pub fn open(root: &Path, desk: Arc<Desk>) -> std::io::Result<Self> {
        let token = format!("{}{}", new_id(), new_id());
        let used = Arc::new(AtomicBool::new(false));
        let serve = {
            let token = token.clone();
            move |stream| {
                let desk = desk.clone();
                let token = token.clone();
                let used = used.clone();
                tokio::spawn(async move {
                    if let Some(stream) = admit(stream, &token, &used).await {
                        serve(stream, &desk).await;
                    }
                });
            }
        };
        #[cfg(windows)]
        {
            let _ = root;
            let address = format!(r"\\.\pipe\repovault-agy-{}", new_id());
            let listening = listen_pipe(&address, serve)?;
            Ok(Self {
                address,
                token,
                listening,
                _folder: None,
            })
        }
        #[cfg(unix)]
        {
            // Only this user may enter the folder.
            let folder = tempfile::Builder::new()
                .prefix("repovault-bridge-")
                .tempdir_in(root)?;
            let path = folder.path().join("bridge.sock");
            let listener = tokio::net::UnixListener::bind(&path)?;
            let listening = tokio::spawn(async move {
                while let Ok((stream, _)) = listener.accept().await {
                    serve(stream);
                }
            });
            Ok(Self {
                address: path.to_string_lossy().into_owned(),
                token,
                listening,
                _folder: Some(folder),
            })
        }
    }
}

/// Listens on the named pipe, which only this computer may open, and gives `serve` each
/// connection. A new instance of the pipe waits as soon as one connects.
#[cfg(windows)]
fn listen_pipe(
    address: &str,
    mut serve: impl FnMut(tokio::net::windows::named_pipe::NamedPipeServer) + Send + 'static,
) -> std::io::Result<JoinHandle<()>> {
    use tokio::net::windows::named_pipe::ServerOptions;
    let mut waiting = ServerOptions::new()
        .first_pipe_instance(true)
        .reject_remote_clients(true)
        .create(address)?;
    let address = address.to_owned();
    Ok(tokio::spawn(async move {
        loop {
            if waiting.connect().await.is_err() {
                return;
            }
            let Ok(next) = ServerOptions::new()
                .reject_remote_clients(true)
                .create(&address)
            else {
                return;
            };
            serve(std::mem::replace(&mut waiting, next));
        }
    }))
}

/// Reads the token a connection sends first. The stream is kept only if it is right and
/// nobody used it before.
async fn admit<S: AsyncRead + AsyncWrite + Unpin>(
    stream: S,
    token: &str,
    used: &AtomicBool,
) -> Option<S> {
    let mut stream = stream;
    let mut sent = Vec::new();
    let read = tokio::time::timeout(TOKEN_WAIT, async {
        let mut byte = [0u8; 1];
        while sent.len() <= token.len() {
            if stream.read_exact(&mut byte).await.is_err() {
                return false;
            }
            if byte[0] == b'\n' {
                return true;
            }
            sent.push(byte[0]);
        }
        false
    })
    .await;
    if read != Ok(true) || !same(&sent, token.as_bytes()) || used.swap(true, Ordering::SeqCst) {
        return None;
    }
    stream.write_all(b"ok\n").await.ok()?;
    Some(stream)
}

/// Compares in a time that doesn't depend on where they differ.
fn same(left: &[u8], right: &[u8]) -> bool {
    left.len() == right.len()
        && left
            .iter()
            .zip(right)
            .fold(0u8, |differ, (a, b)| differ | (a ^ b))
            == 0
}

/// Serves the session's tools to the bridge, as an MCP server, until it disconnects.
async fn serve<S: AsyncRead + AsyncWrite + Unpin>(stream: S, desk: &Desk) {
    let (read, mut write) = tokio::io::split(stream);
    let mut lines = BufReader::new(read).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        let Ok(message) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let id = message["id"].clone();
        if id.is_null() {
            // A notification, such as `notifications/initialized`.
            continue;
        }
        let params = &message["params"];
        let result = match message["method"].as_str().unwrap_or_default() {
            "initialize" => Ok(json!({
                "protocolVersion": params["protocolVersion"].as_str().unwrap_or("2025-06-18"),
                "capabilities": { "tools": {} },
                "serverInfo": { "name": SERVER_NAME, "version": env!("CARGO_PKG_VERSION") },
            })),
            // `agy` asks this first. An empty answer leads it to `initialize`.
            "server/discover" | "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": desk.tools })),
            "tools/call" => {
                let name = params["name"].as_str().unwrap_or_default();
                let input = params["arguments"].clone();
                Ok(match desk.call(name, input).await {
                    Ok(text) => {
                        json!({ "content": [{ "type": "text", "text": text }], "isError": false })
                    }
                    Err(why) => {
                        json!({ "content": [{ "type": "text", "text": why }], "isError": true })
                    }
                })
            }
            _ => Err(json!({ "code": -32601, "message": "Method not found" })),
        };
        let answer = match result {
            Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
            Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": error }),
        };
        if write
            .write_all(format!("{answer}\n").as_bytes())
            .await
            .is_err()
        {
            return;
        }
    }
}
