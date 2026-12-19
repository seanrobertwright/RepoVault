//! Scout chat with Antigravity (`agy`), on desktop. A stub that speaks ACP stands in for
//! `agy` (see `stub/acp_stub.rs`): it starts the MCP bridge that RepoVault names, runs the
//! hook RepoVault writes into the session folder, and tries the tools its script names. A
//! fake server on this computer stands in for GitHub.

use std::{
    ffi::OsString,
    fs,
    path::{Path, PathBuf},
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
use tempfile::TempDir;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
};
use tower::ServiceExt;
use url::Url;

// ---------------------------------------------------------------------------------------
// The stub

fn file_name(program: &str) -> String {
    if cfg!(windows) {
        format!("{program}.exe")
    } else {
        program.to_owned()
    }
}

/// The stub, copied as `agy` into a folder of its own.
struct Stub {
    folder: PathBuf,
}

impl Stub {
    fn install(folder: &Path, script: &Value) -> Self {
        fs::create_dir_all(folder).unwrap();
        fs::copy(env!("CARGO_BIN_EXE_acp-stub"), folder.join(file_name("agy"))).unwrap();
        let stub = Self {
            folder: folder.to_path_buf(),
        };
        stub.script(script);
        stub
    }

    fn script(&self, script: &Value) {
        fs::write(self.folder.join("script.json"), script.to_string()).unwrap();
    }

    fn lines(&self, file: &str) -> Vec<Value> {
        fs::read_to_string(self.folder.join(file))
            .unwrap_or_default()
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect()
    }

    /// Each time the stub was started: its arguments, folder and environment.
    fn calls(&self) -> Vec<Value> {
        self.lines("calls.jsonl")
    }

    /// What happened in its ACP sessions, of one kind.
    fn events(&self, kind: &str) -> Vec<Value> {
        self.lines("acp.jsonl")
            .into_iter()
            .filter(|event| event["event"] == kind)
            .collect()
    }
}

/// What a check of a new version asks: the canary prompt names this.
const CANARY: &str = "repovault-canary";

/// A script whose check of a new version passes, and whose other turns are `turns`.
fn script(turns: Vec<Value>) -> Value {
    let mut all = vec![json!({ "when": CANARY, "steps": [
        { "own_tool": "read_file", "after": "A file exists at " },
    ] })];
    all.extend(turns);
    json!({ "version": "1.6.1", "signed_in": true, "turns": all })
}

// ---------------------------------------------------------------------------------------
// The fake for GitHub

async fn fake_github() -> Url {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    tokio::spawn(async move {
        loop {
            let (socket, _) = listener.accept().await.unwrap();
            tokio::spawn(answer(socket));
        }
    });
    address.parse().unwrap()
}

async fn answer(mut socket: TcpStream) {
    let mut bytes = Vec::new();
    let mut buffer = [0; 4096];
    while !bytes.windows(4).any(|window| window == b"\r\n\r\n") {
        let read = socket.read(&mut buffer).await.unwrap();
        if read == 0 {
            return;
        }
        bytes.extend_from_slice(&buffer[..read]);
    }
    let head = String::from_utf8_lossy(&bytes).into_owned();
    let path = head.split_whitespace().nth(1).unwrap_or_default();
    let reply = if path.ends_with("/repos/acme/alpha") {
        ALPHA
    } else {
        let head = "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n";
        socket.write_all(head.as_bytes()).await.unwrap();
        return;
    };
    let head = format!(
        "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    );
    socket.write_all(head.as_bytes()).await.unwrap();
    socket.write_all(reply.as_bytes()).await.unwrap();
    socket.flush().await.unwrap();
}

const ALPHA: &str = r#"{"full_name":"acme/alpha","name":"alpha","owner":{"login":"acme"},
"description":"A Rust parser","html_url":"https://github.com/acme/alpha","language":"Rust",
"stargazers_count":12,"forks_count":3,"topics":["parser"],"license":{"spdx_id":"MIT"},
"open_issues_count":2,"pushed_at":"2026-01-02T09:00:00Z","created_at":"2025-01-01T09:00:00Z",
"archived":false}"#;

// ---------------------------------------------------------------------------------------
// The app

/// Secrets in the app's own environment, which `agy` may never be given.
const SECRETS: [(&str, &str); 3] = [
    ("REPOVAULT_MASTER_KEY", "master-secret"),
    ("ANTHROPIC_API_KEY", "anthropic-secret"),
    ("GITHUB_CLIENT_SECRET", "github-secret"),
];

struct Setup {
    policy: CliPolicy,
    limits: CliLimits,
    agy: Option<Value>,
}

impl Default for Setup {
    fn default() -> Self {
        Self {
            policy: CliPolicy::Desktop,
            limits: CliLimits::default(),
            agy: Some(script(Vec::new())),
        }
    }
}

struct App {
    router: Router,
    ai: Ai,
    cookie: String,
    folder: TempDir,
}

impl App {
    async fn start(setup: Setup) -> Self {
        let upstream = fake_github().await;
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

        let bin = folder.path().join("bin").join("agy");
        if let Some(agy) = &setup.agy {
            Stub::install(&bin, agy);
        }
        let home = folder.path().join("home");
        fs::create_dir_all(&home).unwrap();
        let mut environment: Vec<(OsString, OsString)> = SECRETS
            .iter()
            .map(|(name, value)| (name.into(), value.into()))
            .collect();
        environment.push(("HOME".into(), home.clone().into()));
        environment.push(("USERPROFILE".into(), home.into()));
        if let Ok(root) = std::env::var("SystemRoot") {
            environment.push(("SystemRoot".into(), root.into()));
        }
        if let Ok(spec) = std::env::var("ComSpec") {
            environment.push(("ComSpec".into(), spec.into()));
        }
        environment.push(("PATH".into(), bin.into()));

        let ai = Ai::new(
            database.clone(),
            FieldKey::new(&MasterKey::generate()),
            AiConfig {
                upstream: Some(upstream.clone()),
                cli: CliConfig {
                    policy: setup.policy,
                    environment,
                    known_folders: Some(Vec::new()),
                    limits: setup.limits,
                    temp_root: Some(folder.path().join("tmp")),
                    helper: Some(PathBuf::from(env!("CARGO_BIN_EXE_agy-helper"))),
                    ..CliConfig::default()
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
            ai,
            cookie: format!("{SESSION_COOKIE}={}", session.expose()),
            folder,
        };
        for chat in ["chat", "other"] {
            app.sql(&format!(
                "INSERT INTO ChatSession (id, title, userId, createdAt, updatedAt)
                 VALUES ('{chat}', 'New Chat', '{user_id}', '2026-01-01T09:00:00.000+00:00',
                         '2026-01-01T09:00:00.000+00:00')"
            ))
            .await;
        }
        app
    }

    fn stub(&self) -> Stub {
        Stub {
            folder: self.folder.path().join("bin").join("agy"),
        }
    }

    async fn sql(&self, statement: &str) {
        use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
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

    async fn settings(&self) -> Value {
        let (status, settings) = self.send(Method::GET, "/api/settings/ai", None).await;
        assert_eq!(status, StatusCode::OK, "{settings}");
        settings
    }

    async fn save(&self, change: Value) -> (StatusCode, Value) {
        self.send(Method::PUT, "/api/settings/ai", Some(change))
            .await
    }

    /// Uses Antigravity for Scout chat, and an API-key provider for everything else.
    async fn choose_antigravity(&self) {
        let (status, answer) = self
            .save(json!({ "provider": "anthropic", "apiKey": "sk-ant-own",
                "chatProvider": ANTIGRAVITY }))
            .await;
        assert_eq!(status, StatusCode::OK, "{answer}");
    }

    /// Asks Scout in a chat, and returns each event's name and data.
    async fn ask(&self, chat: &str, content: &str) -> Vec<(String, Value)> {
        let response = self
            .request(
                Method::POST,
                &format!("/api/chat/{chat}/messages/stream"),
                Some(json!({ "content": content })),
            )
            .await;
        let status = response.status();
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        let text = std::str::from_utf8(&bytes).unwrap();
        assert_eq!(status, StatusCode::OK, "{text}");
        events(text)
    }

    async fn messages(&self, chat: &str) -> Vec<Value> {
        let chat = self
            .send(Method::GET, &format!("/api/chat/{chat}"), None)
            .await
            .1;
        chat["messages"].as_array().unwrap().clone()
    }

    async fn status(&self, refresh: bool) -> Value {
        let path = if refresh {
            "/api/ai/cli-status?refresh=true"
        } else {
            "/api/ai/cli-status"
        };
        let (status, answer) = self.send(Method::GET, path, None).await;
        assert_eq!(status, StatusCode::OK, "{answer}");
        answer["providers"]
            .as_array()
            .unwrap()
            .iter()
            .find(|provider| provider["id"] == ANTIGRAVITY)
            .cloned()
            .unwrap_or(Value::Null)
    }
}

/// The server-sent events of a stream, each as its name and data.
fn events(text: &str) -> Vec<(String, Value)> {
    text.split("\n\n")
        .filter(|block| !block.trim().is_empty())
        .map(|block| {
            let mut name = String::new();
            let mut data = String::new();
            for line in block.lines() {
                if let Some(value) = line.strip_prefix("event: ") {
                    name = value.to_owned();
                } else if let Some(value) = line.strip_prefix("data: ") {
                    data.push_str(value);
                }
            }
            (name, serde_json::from_str(&data).unwrap_or(Value::Null))
        })
        .collect()
}

fn text_of(events: &[(String, Value)]) -> String {
    events
        .iter()
        .filter(|(name, _)| name == "text")
        .map(|(_, data)| data["content"].as_str().unwrap().to_owned())
        .collect()
}

const ANTIGRAVITY: &str = "antigravity-cli";

// ---------------------------------------------------------------------------------------
// Where it appears, and what it may be chosen for

#[tokio::test]
async fn antigravity_is_an_experimental_provider_for_scout_chat_on_desktop() {
    let app = App::start(Setup::default()).await;
    let settings = app.settings().await;
    let antigravity = settings["availableProviders"]
        .as_array()
        .unwrap()
        .iter()
        .find(|provider| provider["id"] == ANTIGRAVITY)
        .cloned()
        .expect("Antigravity is offered on desktop");
    assert_eq!(antigravity["experimental"], true);
    assert_eq!(antigravity["chatOnly"], true);
    assert_eq!(antigravity["isCliProvider"], true);
}

#[tokio::test]
async fn antigravity_is_not_offered_on_the_web() {
    let app = App::start(Setup {
        policy: CliPolicy::Web,
        ..Setup::default()
    })
    .await;
    let settings = app.settings().await;
    let ids: Vec<&Value> = settings["availableProviders"]
        .as_array()
        .unwrap()
        .iter()
        .map(|provider| &provider["id"])
        .collect();
    assert!(!ids.contains(&&json!(ANTIGRAVITY)), "{ids:?}");
    let (status, _) = app.save(json!({ "chatProvider": ANTIGRAVITY })).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn antigravity_can_be_chosen_only_for_scout_chat() {
    let app = App::start(Setup::default()).await;
    let (status, answer) = app.save(json!({ "provider": ANTIGRAVITY })).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert!(
        answer["error"]
            .as_str()
            .unwrap()
            .contains("only in Scout chat"),
        "{answer}"
    );
    let (status, _) = app.save(json!({ "chatProvider": "anthropic" })).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    app.choose_antigravity().await;
    let settings = app.settings().await;
    assert_eq!(settings["chatProvider"], ANTIGRAVITY);
    // Everything else uses the main provider.
    assert_eq!(settings["provider"], "anthropic");
}

// ---------------------------------------------------------------------------------------
// Checks before it is used

#[tokio::test]
async fn a_new_version_that_cant_read_the_planted_file_is_ready() {
    let app = App::start(Setup::default()).await;
    let status = app.status(true).await;
    assert_eq!(status["state"], "ready", "{status}");
    assert_eq!(status["version"], "1.6.1");
    // The hook in the check's session denied the read.
    let hooks = app.stub().events("hook");
    assert_eq!(hooks.len(), 1, "{hooks:?}");
    assert_eq!(hooks[0]["tool"], "read_file");
    assert_eq!(hooks[0]["decision"], "deny");
}

#[tokio::test]
async fn a_new_version_that_reads_the_planted_file_is_never_used() {
    let mut leaky = script(Vec::new());
    leaky["hook_fails_open"] = json!(true);
    let app = App::start(Setup {
        agy: Some(leaky),
        ..Setup::default()
    })
    .await;
    let status = app.status(true).await;
    assert_eq!(status["state"], "unusable", "{status}");
    assert!(
        status["message"]
            .as_str()
            .unwrap()
            .contains("failed RepoVault's safety check"),
        "{status}"
    );
    let (status, _) = app.save(json!({ "chatProvider": ANTIGRAVITY })).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn agy_that_is_not_signed_in_says_how_to_sign_in() {
    let mut signed_out = script(Vec::new());
    signed_out["signed_in"] = json!(false);
    let app = App::start(Setup {
        agy: Some(signed_out),
        ..Setup::default()
    })
    .await;
    let status = app.status(true).await;
    assert_eq!(status["state"], "notSignedIn", "{status}");
    assert_eq!(status["command"], "agy login");
}

#[tokio::test]
async fn agy_that_is_missing_is_never_downloaded() {
    let app = App::start(Setup {
        agy: None,
        ..Setup::default()
    })
    .await;
    let status = app.status(true).await;
    assert_eq!(status["state"], "notInstalled", "{status}");
    // There is no command that installs it: the user installs it from Google.
    assert_eq!(status["command"], Value::Null);
    assert!(
        status["message"]
            .as_str()
            .unwrap()
            .contains("never downloads it"),
        "{status}"
    );
}
