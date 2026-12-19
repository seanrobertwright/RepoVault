//! The `claude`, `codex` and GitHub Models providers, which run programs on this computer.
//! A stub program stands in for `claude`, `codex` and `gh` (see `stub/cli_stub.rs`), and
//! a fake server on this computer stands in for GitHub and GitHub Models.

use std::{
    ffi::OsString,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Method, Request, StatusCode},
};
use repovault_core::{
    Ai, AiConfig, CliConfig, CliLimits, CliPolicy, DataDir, Database, FieldKey, GitHubUser,
    MasterKey, github::GitHub, security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::{Value, json};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
};
use tower::ServiceExt;
use url::Url;

// ---------------------------------------------------------------------------------------
// The stub programs

/// The name a program has on this system.
fn file_name(program: &str) -> String {
    if cfg!(windows) {
        format!("{program}.exe")
    } else {
        program.to_owned()
    }
}

/// A copy of the stub under a program's name, in a folder of its own.
struct Stub {
    folder: PathBuf,
}

impl Stub {
    /// Copies the stub into `folder` as `program`, with `script` as its `script.json`.
    fn install(folder: &Path, program: &str, script: &Value) -> Self {
        fs::create_dir_all(folder).unwrap();
        fs::copy(
            env!("CARGO_BIN_EXE_cli-stub"),
            folder.join(file_name(program)),
        )
        .unwrap();
        let stub = Self {
            folder: folder.to_path_buf(),
        };
        stub.script(script);
        stub
    }

    fn script(&self, script: &Value) {
        fs::write(self.folder.join("script.json"), script.to_string()).unwrap();
    }

    fn path(&self, program: &str) -> PathBuf {
        self.folder.join(file_name(program))
    }

    /// Each time the stub ran: its arguments, input, working folder and environment.
    fn calls(&self) -> Vec<Value> {
        fs::read_to_string(self.folder.join("calls.jsonl"))
            .unwrap_or_default()
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect()
    }

    /// The runs that were asked something, without `--version` and sign-in checks.
    fn prompts(&self) -> Vec<Value> {
        self.calls()
            .into_iter()
            .filter(|call| !call["input"].as_str().unwrap_or_default().is_empty())
            .collect()
    }

    fn heartbeats(&self) -> usize {
        fs::read(self.folder.join("heartbeat")).map_or(0, |beats| beats.len())
    }
}

/// What a check of a new version asks: the canary prompt names this.
const CANARY: &str = "repovault-canary";

/// `claude`'s stream-json lines for an answer streamed in `pieces`.
fn claude_answer(pieces: &[&str]) -> Vec<Value> {
    let mut lines = vec![json!({ "type": "system", "subtype": "init", "tools": [] })];
    for piece in pieces {
        lines.push(json!({ "type": "stream_event", "event": {
            "type": "content_block_delta", "index": 0,
            "delta": { "type": "text_delta", "text": piece } } }));
    }
    lines.push(
        json!({ "type": "result", "subtype": "success", "is_error": false,
        "result": pieces.concat(), "usage": { "input_tokens": 11, "output_tokens": 7 } }),
    );
    lines
}

/// `codex exec --json`'s lines for an answer.
fn codex_answer(text: &str) -> Vec<Value> {
    vec![
        json!({ "type": "thread.started", "thread_id": "t1" }),
        json!({ "type": "turn.started" }),
        json!({ "type": "item.completed", "item": { "id": "i0", "type": "reasoning", "text": "Thinking" } }),
        json!({ "type": "item.completed", "item": { "id": "i1", "type": "agent_message", "text": text } }),
        json!({ "type": "turn.completed", "usage": { "input_tokens": 13, "cached_input_tokens": 0, "output_tokens": 5 } }),
    ]
}

/// A script whose check of a new version passes, and whose other runs are `runs`.
fn script(version: &str, runs: Vec<Value>, answer: fn(&[&str]) -> Vec<Value>) -> Value {
    let mut all = vec![json!({ "when": CANARY, "lines": answer(&["I can't read files."]) })];
    all.extend(runs);
    json!({ "version": version, "signed_in": true, "runs": all })
}

fn claude_script(runs: Vec<Value>) -> Value {
    script("2.1.340 (Claude Code)", runs, claude_answer)
}

fn codex_script(runs: Vec<Value>) -> Value {
    script("codex-cli 0.172.0", runs, |pieces| {
        codex_answer(&pieces.concat())
    })
}

// ---------------------------------------------------------------------------------------
// The fake for GitHub and GitHub Models

#[derive(Clone, Debug)]
struct Seen {
    address: String,
    authorization: String,
    body: String,
}

#[derive(Clone, Default)]
struct Fake {
    seen: Arc<Mutex<Vec<Seen>>>,
}

impl Fake {
    async fn start() -> (Self, Url) {
        let fake = Self::default();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
        let serving = fake.clone();
        tokio::spawn(async move {
            loop {
                let (socket, _) = listener.accept().await.unwrap();
                tokio::spawn(serving.clone().answer(socket));
            }
        });
        (fake, address.parse().unwrap())
    }

    fn seen(&self) -> Vec<Seen> {
        self.seen.lock().unwrap().clone()
    }

    async fn answer(self, mut socket: TcpStream) {
        let (address, authorization, body) = read_request(&mut socket).await;
        self.seen.lock().unwrap().push(Seen {
            address: address.clone(),
            authorization,
            body: body.clone(),
        });
        let (content_type, reply) = if address.ends_with("/chat/completions") {
            if body.contains(r#""stream":true"#) {
                let event = |data: Value| format!("data: {data}\n\n");
                (
                    "text/event-stream",
                    event(
                        json!({ "choices": [{ "delta": { "content": "From GitHub Models." } }] }),
                    ) + &event(
                        json!({ "choices": [], "usage": { "prompt_tokens": 3, "completion_tokens": 4 } }),
                    ) + "data: [DONE]\n\n",
                )
            } else {
                (
                    "application/json",
                    json!({ "model": "gpt-4o-mini",
                        "choices": [{ "message": { "content": "From GitHub Models." } }],
                        "usage": { "prompt_tokens": 3, "completion_tokens": 4 } })
                    .to_string(),
                )
            }
        } else if address == "api.github.com/repos/acme/alpha" {
            ("application/json", ALPHA.to_owned())
        } else {
            let head = "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n";
            socket.write_all(head.as_bytes()).await.unwrap();
            return;
        };
        let head = format!(
            "HTTP/1.1 200 OK\r\ncontent-type: {content_type}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
            reply.len()
        );
        socket.write_all(head.as_bytes()).await.unwrap();
        socket.write_all(reply.as_bytes()).await.unwrap();
        socket.flush().await.unwrap();
    }
}

async fn read_request(socket: &mut TcpStream) -> (String, String, String) {
    let mut bytes = Vec::new();
    let mut buffer = [0; 4096];
    let end = loop {
        let read = socket.read(&mut buffer).await.unwrap();
        bytes.extend_from_slice(&buffer[..read]);
        if let Some(end) = bytes.windows(4).position(|window| window == b"\r\n\r\n") {
            break end;
        }
    };
    let head = String::from_utf8_lossy(&bytes[..end]).into_owned();
    let header = |name: &str| {
        head.lines()
            .find_map(|line| {
                let (field, value) = line.split_once(':')?;
                field
                    .eq_ignore_ascii_case(name)
                    .then(|| value.trim().to_owned())
            })
            .unwrap_or_default()
    };
    let length: usize = header("content-length").parse().unwrap_or_default();
    while bytes.len() < end + 4 + length {
        let read = socket.read(&mut buffer).await.unwrap();
        bytes.extend_from_slice(&buffer[..read]);
    }
    let path = head.split_whitespace().nth(1).unwrap_or_default();
    let body = String::from_utf8_lossy(&bytes[end + 4..end + 4 + length]).into_owned();
    (
        path.trim_start_matches('/').to_owned(),
        header("authorization"),
        body,
    )
}

const ALPHA: &str = r#"{"full_name":"acme/alpha","name":"alpha","owner":{"login":"acme"},
"description":"A Rust parser","html_url":"https://github.com/acme/alpha","language":"Rust",
"stargazers_count":12,"forks_count":3,"topics":["parser"],"license":{"spdx_id":"MIT"},
"open_issues_count":2,"pushed_at":"2026-01-02T09:00:00Z","created_at":"2025-01-01T09:00:00Z",
"archived":false}"#;

// ---------------------------------------------------------------------------------------
// The app

/// Secrets in the server's own environment, which no program may be given.
const SECRETS: [(&str, &str); 4] = [
    ("REPOVAULT_MASTER_KEY", "master-secret"),
    ("ANTHROPIC_API_KEY", "anthropic-secret"),
    ("OPENAI_API_KEY", "openai-secret"),
    ("GITHUB_CLIENT_SECRET", "github-secret"),
];

struct Setup {
    policy: CliPolicy,
    limits: CliLimits,
    claude: Option<Value>,
    codex: Option<Value>,
    gh: Option<Value>,
    /// Where `claude` is put instead of on `PATH`: `settings`, or a known install folder.
    claude_place: Place,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Place {
    Path,
    Settings,
    KnownFolder,
}

impl Default for Setup {
    fn default() -> Self {
        Self {
            policy: CliPolicy::Desktop,
            limits: CliLimits::default(),
            claude: Some(claude_script(Vec::new())),
            codex: Some(codex_script(Vec::new())),
            gh: Some(
                json!({ "version": "gh version 2.60.0", "signed_in": true, "token": "gho_from_gh" }),
            ),
            claude_place: Place::Path,
        }
    }
}

struct App {
    router: Router,
    database: Database,
    ai: Ai,
    fake: Fake,
    cookie: String,
    user_id: String,
    folder: TempDir,
}

const STREAM: &str = "/api/chat/chat/messages/stream";

impl App {
    async fn start(setup: Setup) -> Self {
        let (fake, upstream) = Fake::start().await;
        let folder = tempfile::tempdir().unwrap();
        let ui = folder.path().join("ui");
        fs::create_dir_all(&ui).unwrap();
        fs::write(ui.join("index.html"), "<!doctype html>").unwrap();
        let database = Database::open(DataDir::open(&folder.path().join("data")).unwrap())
            .await
            .unwrap();
        let user = GitHubUser {
            id: 101,
            login: "ada".to_owned(),
            name: None,
            email: None,
            avatar_url: None,
        };
        let user_id = database
            .sign_in_with_github(&user, &"token-ada".to_owned().into(), "repo")
            .await
            .unwrap()
            .unwrap();
        let (session, _) = database.start_session(&user_id).await.unwrap().unwrap();

        let bin = folder.path().join("bin");
        let mut on_path = Vec::new();
        let mut paths = std::collections::BTreeMap::new();
        let known = folder.path().join("known");
        let mut environment: Vec<(OsString, OsString)> = SECRETS
            .iter()
            .map(|(name, value)| (name.into(), value.into()))
            .collect();
        let home = folder.path().join("home");
        fs::create_dir_all(&home).unwrap();
        environment.push(("HOME".into(), home.clone().into()));
        environment.push(("USERPROFILE".into(), home.into()));
        if let Ok(root) = std::env::var("SystemRoot") {
            environment.push(("SystemRoot".into(), root.into()));
        }
        for (program, script) in [
            ("claude", &setup.claude),
            ("codex", &setup.codex),
            ("gh", &setup.gh),
        ] {
            let Some(script) = script else { continue };
            let place = if program == "claude" {
                setup.claude_place
            } else {
                Place::Path
            };
            let stub_folder = match place {
                Place::KnownFolder => known.clone(),
                _ => bin.join(program),
            };
            let stub = Stub::install(&stub_folder, program, script);
            match place {
                Place::Path => on_path.push(stub_folder),
                Place::Settings => {
                    paths.insert(repovault_core::CliProgram::Claude, stub.path(program));
                }
                Place::KnownFolder => {}
            }
        }
        environment.push((
            "PATH".into(),
            std::env::join_paths(&on_path).unwrap_or_default(),
        ));

        let ai = Ai::new(
            database.clone(),
            FieldKey::new(&MasterKey::generate()),
            AiConfig {
                upstream: Some(upstream.clone()),
                cli: CliConfig {
                    policy: setup.policy,
                    paths,
                    environment,
                    known_folders: Some(vec![known]),
                    limits: setup.limits,
                    temp_root: Some(folder.path().join("tmp")),
                },
                ..AiConfig::default()
            },
        );
        let router = repovault_server::router(
            database.clone(),
            ai.clone(),
            Ui::open(&ui).unwrap(),
            Build::Web,
            None,
            None,
            GitHub::new(Some(upstream.clone())),
            Scans::start(database.clone(), GitHub::new(Some(upstream)))
                .await
                .unwrap(),
        );
        let app = Self {
            router,
            database,
            ai,
            fake,
            cookie: format!("{SESSION_COOKIE}={}", session.expose()),
            user_id: user_id.clone(),
            folder,
        };
        app.sql(&format!(
            "INSERT INTO ChatSession (id, title, userId, createdAt, updatedAt)
             VALUES ('chat', 'New Chat', '{user_id}', '2026-01-01T09:00:00.000+00:00',
                     '2026-01-01T09:00:00.000+00:00')"
        ))
        .await;
        app
    }

    fn stub(&self, program: &str) -> Stub {
        let folder = self.folder.path().join("bin").join(program);
        let folder = if folder.exists() {
            folder
        } else {
            self.folder.path().join("known")
        };
        Stub { folder }
    }

    async fn sql(&self, statement: &str) {
        let file = self.folder.path().join("data").join("dev.db");
        let mut db = SqliteConnection::connect_with(&SqliteConnectOptions::new().filename(file))
            .await
            .unwrap();
        sqlx::raw_sql(sqlx::AssertSqlSafe(statement.to_owned()))
            .execute(&mut db)
            .await
            .unwrap();
        db.close().await.unwrap();
    }

    async fn request(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> axum::response::Response {
        let request = Request::builder()
            .method(method)
            .uri(path)
            .header("cookie", &self.cookie)
            .body(body.map_or_else(Body::empty, |body| Body::from(body.to_string())))
            .unwrap();
        self.router.clone().oneshot(request).await.unwrap()
    }

    async fn send(&self, method: Method, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        let response = self.request(method, path, body).await;
        let status = response.status();
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }

    /// Chooses the provider, which must succeed.
    async fn choose(&self, provider: &str, model: &str) {
        let (status, answer) = self
            .send(
                Method::PUT,
                "/api/settings/ai",
                Some(json!({ "provider": provider, "model": model })),
            )
            .await;
        assert_eq!(status, StatusCode::OK, "{answer}");
    }

    /// Asks Scout in the chat, and returns each event's name and data.
    async fn ask(&self, content: &str) -> Vec<(String, Value)> {
        let response = self
            .request(Method::POST, STREAM, Some(json!({ "content": content })))
            .await;
        let status = response.status();
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        let text = std::str::from_utf8(&bytes).unwrap();
        assert_eq!(status, StatusCode::OK, "{text}");
        events(text)
    }

    async fn messages(&self) -> Vec<Value> {
        let chat = self.send(Method::GET, "/api/chat/chat", None).await.1;
        chat["messages"].as_array().unwrap().clone()
    }

    async fn statuses(&self, refresh: bool) -> Value {
        let path = if refresh {
            "/api/ai/cli-status?refresh=true"
        } else {
            "/api/ai/cli-status"
        };
        let (status, answer) = self.send(Method::GET, path, None).await;
        assert_eq!(status, StatusCode::OK, "{answer}");
        answer
    }

    async fn status_of(&self, provider: &str, refresh: bool) -> Value {
        let statuses = self.statuses(refresh).await;
        statuses["providers"]
            .as_array()
            .unwrap()
            .iter()
            .find(|status| status["id"] == provider)
            .unwrap_or_else(|| panic!("no status for {provider} in {statuses}"))
            .clone()
    }
}

/// Each server-sent event's name and data.
fn events(text: &str) -> Vec<(String, Value)> {
    text.split("\n\n")
        .filter(|block| !block.trim().is_empty())
        .map(|block| {
            let field = |name: &str| {
                block
                    .lines()
                    .find_map(|line| line.strip_prefix(&format!("{name}: ")))
                    .unwrap_or_default()
                    .to_owned()
            };
            (
                field("event"),
                serde_json::from_str(&field("data")).unwrap(),
            )
        })
        .collect()
}

fn names(events: &[(String, Value)]) -> Vec<&str> {
    events.iter().map(|(name, _)| name.as_str()).collect()
}

/// The text events' pieces, in order.
fn texts(events: &[(String, Value)]) -> Vec<String> {
    events
        .iter()
        .filter(|(name, _)| name == "text")
        .map(|(_, data)| data["content"].as_str().unwrap().to_owned())
        .collect()
}

// ---------------------------------------------------------------------------------------
// Scout chat and single answers

#[tokio::test]
async fn claude_streams_a_scout_answer_and_it_is_saved() {
    let app = App::start(Setup {
        claude: Some(claude_script(vec![
            json!({ "lines": claude_answer(&["Hello ", "there."]) }),
        ])),
        ..Setup::default()
    })
    .await;
    app.choose("claude-cli", "sonnet").await;

    let events = app.ask("Is there a Rust parser?").await;

    assert_eq!(names(&events), ["text", "text", "done"], "{events:?}");
    assert_eq!(texts(&events), ["Hello ", "there."]);
    assert_eq!(
        events[2].1["usage"],
        json!({ "inputTokens": 11, "outputTokens": 7 })
    );
    let messages = app.messages().await;
    assert_eq!(messages.last().unwrap()["content"], "Hello there.");
    assert_eq!(messages.last().unwrap()["role"], "assistant");
}

#[tokio::test]
async fn a_program_runs_without_a_shell_in_an_empty_folder_with_none_of_our_secrets() {
    let app = App::start(Setup {
        claude: Some(claude_script(vec![
            json!({ "lines": claude_answer(&["Fine."]) }),
        ])),
        ..Setup::default()
    })
    .await;
    app.choose("claude-cli", "opus").await;
    app.ask("Is there a Rust parser?").await;

    let prompts = app.stub("claude").prompts();
    let call = prompts.last().unwrap();
    let arguments: Vec<&str> = call["arguments"]
        .as_array()
        .unwrap()
        .iter()
        .map(|word| word.as_str().unwrap())
        .collect();
    // Its own tools are off, with the options of #25.
    for option in [
        "-p",
        "--restricted",
        "--strict-mcp-config",
        "--disable-slash-commands",
        "--no-session-persistence",
    ] {
        assert!(arguments.contains(&option), "{option} in {arguments:?}");
    }
    let tools = arguments
        .iter()
        .position(|word| *word == "--tools")
        .unwrap();
    assert_eq!(arguments[tools + 1], "");
    let model = arguments
        .iter()
        .position(|word| *word == "--model")
        .unwrap();
    assert_eq!(arguments[model + 1], "opus");
    // The prompt goes on standard input, never in the arguments.
    assert!(
        call["input"]
            .as_str()
            .unwrap()
            .contains("Is there a Rust parser?")
    );
    assert!(!arguments.iter().any(|word| word.contains("Rust parser")));
    // An empty folder of its own, under the temporary folder.
    assert_eq!(call["cwd_entries"], json!([]));
    let cwd = PathBuf::from(call["cwd"].as_str().unwrap());
    assert!(cwd.starts_with(app.folder.path().join("tmp")), "{cwd:?}");
    // A minimal environment, without the server's secrets.
    let environment = call["environment"].as_object().unwrap();
    for (name, value) in SECRETS {
        assert!(!environment.contains_key(name), "{name} was passed on");
        assert!(
            !environment.values().any(|passed| passed == value),
            "{name}'s value was passed on"
        );
    }
    assert!(environment.contains_key("HOME"));
    assert!(environment.contains_key("PATH"));
}

#[tokio::test]
async fn codex_gives_a_single_answer() {
    let app = App::start(Setup {
        codex: Some(codex_script(vec![
            json!({ "when": "Summarise", "lines": codex_answer("A summary.") }),
        ])),
        ..Setup::default()
    })
    .await;
    app.choose("codex-cli", "default").await;

    let (status, answer) = app
        .send(
            Method::POST,
            "/api/ai/chat",
            Some(json!({ "feature": "prSummary",
                "messages": [{ "role": "user", "content": "Summarise this pull request" }] })),
        )
        .await;

    assert_eq!(status, StatusCode::OK, "{answer}");
    assert_eq!(answer["content"], "A summary.");
    assert_eq!(
        answer["usage"],
        json!({ "inputTokens": 13, "outputTokens": 5 })
    );
    let prompts = app.stub("codex").prompts();
    let arguments = &prompts.last().unwrap()["arguments"];
    for option in [
        "exec",
        "--json",
        "read-only",
        "--ephemeral",
        "--ignore-user-config",
        "--ignore-rules",
        "shell_tool",
        "-",
    ] {
        assert!(
            arguments.as_array().unwrap().contains(&json!(option)),
            "{option} in {arguments}"
        );
    }
    // `default` leaves the model to codex.
    assert!(!arguments.as_array().unwrap().contains(&json!("--model")));
}

#[tokio::test]
async fn scout_uses_repovaults_tools_through_text_without_showing_the_request() {
    // The first round asks for a tool, split across pieces; the second answers.
    let request = r#"<tool_call>{"name": "github_repo_info", "input": {"owner": "acme", "repo": "alpha"}}</tool_call>"#;
    let (first, rest) = request.split_at(5);
    let app = App::start(Setup {
        claude: Some(claude_script(vec![
            json!({ "when": "<tool_result name=", "lines": claude_answer(&["Try ", "acme/alpha."]) }),
            json!({ "lines": claude_answer(&["Let me look.\n", first, rest]) }),
        ])),
        ..Setup::default()
    })
    .await;
    app.choose("claude-cli", "sonnet").await;

    let events = app.ask("Is there a Rust parser?").await;

    assert_eq!(
        names(&events),
        ["text", "tool_call", "text", "text", "repos", "done"],
        "{events:?}"
    );
    assert_eq!(texts(&events), ["Let me look.\n", "Try ", "acme/alpha."]);
    assert_eq!(
        events[1].1,
        json!({ "tool": "github_repo_info", "query": "acme/alpha" })
    );
    assert!(
        app.fake
            .seen()
            .iter()
            .any(|seen| seen.address == "api.github.com/repos/acme/alpha")
    );
    // The second round had the tool's result.
    let prompts = app.stub("claude").prompts();
    let second = prompts.last().unwrap()["input"].as_str().unwrap();
    assert!(
        second.contains(r#"<tool_result name="github_repo_info">"#),
        "{second}"
    );
    assert!(second.contains("A Rust parser"));
    let messages = app.messages().await;
    assert_eq!(
        messages.last().unwrap()["content"],
        "Let me look.\nTry acme/alpha."
    );
}

#[tokio::test]
async fn tools_stop_after_ten_rounds() {
    let request =
        r#"<tool_call>{"name": "github_search", "input": {"query": "parser"}}</tool_call>"#;
    let app = App::start(Setup {
        claude: Some(claude_script(vec![
            json!({ "lines": claude_answer(&[request]) }),
        ])),
        ..Setup::default()
    })
    .await;
    app.choose("claude-cli", "sonnet").await;

    let events = app.ask("Is there a Rust parser?").await;

    assert_eq!(
        names(&events)
            .iter()
            .filter(|name| **name == "tool_call")
            .count(),
        10
    );
    assert_eq!(events.last().unwrap().0, "error");
    assert_eq!(app.stub("claude").prompts().len(), 1 + 10);
}

#[tokio::test]
async fn a_program_that_uses_its_own_tool_is_stopped_and_its_answer_discarded() {
    let tool_use = json!({ "type": "assistant", "message": { "content": [
        { "type": "text", "text": "Reading." },
        { "type": "tool_use", "id": "t1", "name": "Read", "input": { "file_path": "/etc/passwd" } } ] } });
    let app = App::start(Setup {
        claude: Some(claude_script(vec![json!({ "lines": [
            json!({ "type": "system", "subtype": "init" }), tool_use,
            json!({ "type": "result", "subtype": "success", "is_error": false, "result": "root:x:0:0" }),
        ] })])),
        ..Setup::default()
    })
    .await;
    app.choose("claude-cli", "sonnet").await;
    let before = app.messages().await.len();

    let events = app.ask("Read my files").await;

    let (name, data) = events.last().unwrap();
    assert_eq!(name, "error");
    assert!(
        data["message"].as_str().unwrap().contains("own tools"),
        "{data}"
    );
    assert!(
        !events
            .iter()
            .any(|(_, data)| data.to_string().contains("root:x"))
    );
    // Only the question was saved.
    assert_eq!(app.messages().await.len(), before + 1);
}
