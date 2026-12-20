//! Scout chat with Antigravity (`agy`), on desktop. A stub that speaks ACP stands in for
//! `agy` (see `stub/acp_stub.rs`): it starts the MCP bridge that RepoVault names, runs the
//! hook RepoVault writes into the session folder, and tries the tools its script names. A
//! fake server on this computer stands in for GitHub and Langfuse.

mod common;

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
    Ai, AiConfig, CliConfig, CliLimits, CliPolicy, DataDir, Database, Error, FieldKey, GitHubUser,
    LangfuseSettings, MasterKey, github::GitHub, security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, ScoutReplies, Ui};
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
        fs::copy(
            env!("CARGO_BIN_EXE_acp-stub"),
            folder.join(file_name("agy")),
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
// The fake for GitHub and Langfuse

/// The path and body of each request the fake got.
type Seen = Arc<Mutex<Vec<(String, String)>>>;

async fn fake_upstream() -> (Url, Seen) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    let seen = Seen::default();
    let kept = seen.clone();
    tokio::spawn(async move {
        loop {
            let (socket, _) = listener.accept().await.unwrap();
            tokio::spawn(answer(socket, kept.clone()));
        }
    });
    (address.parse().unwrap(), seen)
}

async fn answer(mut socket: TcpStream, seen: Seen) {
    let mut bytes = Vec::new();
    let mut buffer = [0; 4096];
    let end = loop {
        if let Some(at) = bytes.windows(4).position(|window| window == b"\r\n\r\n") {
            break at + 4;
        }
        let read = socket.read(&mut buffer).await.unwrap();
        if read == 0 {
            return;
        }
        bytes.extend_from_slice(&buffer[..read]);
    };
    let head = String::from_utf8_lossy(&bytes[..end]).into_owned();
    let length: usize = head
        .lines()
        .filter_map(|line| line.split_once(':'))
        .find(|(name, _)| name.eq_ignore_ascii_case("content-length"))
        .map_or(0, |(_, value)| value.trim().parse().unwrap());
    while bytes.len() < end + length {
        let read = socket.read(&mut buffer).await.unwrap();
        if read == 0 {
            break;
        }
        bytes.extend_from_slice(&buffer[..read]);
    }
    let path = head
        .split_whitespace()
        .nth(1)
        .unwrap_or_default()
        .to_owned();
    let body = String::from_utf8_lossy(&bytes[end..]).into_owned();
    seen.lock().unwrap().push((path.clone(), body));
    let reply = if path.ends_with("/repos/acme/alpha") {
        ALPHA
    } else if path == "/api/public/otel/v1/traces" {
        "{}"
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

const ALPHA: &str = r#"{"id":4242,"full_name":"acme/alpha","name":"alpha","owner":{"login":"acme"},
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
    /// Whether traces go to Langfuse, which the fake stands in for.
    traced: bool,
}

impl Default for Setup {
    fn default() -> Self {
        Self {
            policy: CliPolicy::Desktop,
            limits: CliLimits::default(),
            agy: Some(script(Vec::new())),
            traced: false,
        }
    }
}

struct App {
    router: Router,
    ai: Ai,
    replies: ScoutReplies,
    seen: Seen,
    session: String,
    cookie: String,
    /// The master key's text.
    key: String,
    setup: Setup,
    upstream: Url,
    folder: TempDir,
}

/// The app's AI, Scout's answers and routes, on `database`, with the files in `folder`.
async fn assemble(
    database: Database,
    folder: &Path,
    key: &str,
    setup: &Setup,
    upstream: &Url,
) -> (Ai, ScoutReplies, Router) {
    let bin = folder.join("bin").join("agy");
    let ui = folder.join("ui");
    let home = folder.join("home");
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
        // The same after a restart, so that the app reads its keys.
        FieldKey::new(&MasterKey::parse(key).unwrap()),
        AiConfig {
            upstream: Some(upstream.clone()),
            cli: CliConfig {
                policy: setup.policy,
                environment,
                known_folders: Some(Vec::new()),
                limits: setup.limits,
                temp_root: Some(folder.join("tmp")),
                helper: Some(PathBuf::from(env!("CARGO_BIN_EXE_agy-helper"))),
                ..CliConfig::default()
            },
            langfuse: if setup.traced {
                LangfuseSettings {
                    base_url: Some(upstream.clone()),
                    public_key: Some("pk-lf-1".to_owned()),
                    secret_key: Some("sk-lf-1".to_owned().into()),
                }
            } else {
                LangfuseSettings::default()
            },
            ..AiConfig::default()
        },
    );
    let replies = ScoutReplies::new(
        database.clone(),
        ai.clone(),
        GitHub::new(Some(upstream.clone())),
    );
    let router = repovault_server::router(
        database.clone(),
        ai.clone(),
        Ui::open(&ui).unwrap(),
        Build::Web,
        None,
        None,
        GitHub::new(Some(upstream.clone())),
        Scans::start(database.clone(), GitHub::new(Some(upstream.clone())))
            .await
            .unwrap(),
    );
    (ai, replies, router)
}

impl App {
    async fn start(setup: Setup) -> Self {
        let (upstream, seen) = fake_upstream().await;
        let folder = tempfile::tempdir().unwrap();
        let ui = folder.path().join("ui");
        fs::create_dir_all(&ui).unwrap();
        fs::write(ui.join("index.html"), "<!doctype html>").unwrap();
        let database = Database::open(
            DataDir::open(&folder.path().join("data")).unwrap(),
            common::field_key(),
        )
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
        let key = {
            use secrecy::ExposeSecret;
            MasterKey::generate().to_text().expose_secret().to_owned()
        };

        let bin = folder.path().join("bin").join("agy");
        if let Some(agy) = &setup.agy {
            Stub::install(&bin, agy);
        }
        let (ai, replies, router) =
            assemble(database, folder.path(), &key, &setup, &upstream).await;
        let app = Self {
            router,
            ai,
            replies,
            seen,
            session: session.expose().to_string(),
            cookie: format!("{SESSION_COOKIE}={}", session.expose()),
            key,
            setup,
            upstream,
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

    /// Quits the app, which stops `agy`, and starts it again on the same data.
    async fn restart(self) -> Self {
        let Self {
            ai,
            replies,
            router,
            seen,
            session,
            cookie,
            key,
            setup,
            upstream,
            folder,
        } = self;
        ai.stop_programs();
        drop((ai, replies, router));
        // A quitting process lets go of the data folder's lock when it ends. Here the old
        // app's background tasks still hold the database for a moment, and let go of it
        // as they end.
        let data = folder.path().join("data");
        let mut waited = Duration::ZERO;
        let data_dir = loop {
            match DataDir::open(&data) {
                Err(Error::DataDirInUse(_)) if waited < Duration::from_secs(5) => {
                    tokio::time::sleep(Duration::from_millis(20)).await;
                    waited += Duration::from_millis(20);
                }
                opened => break opened.unwrap(),
            }
        };
        // The same key as at the first start, as the database needs.
        let database = Database::open(data_dir, common::field_key()).await.unwrap();
        let (ai, replies, router) =
            assemble(database, folder.path(), &key, &setup, &upstream).await;
        Self {
            router,
            ai,
            replies,
            seen,
            session,
            cookie,
            key,
            setup,
            upstream,
            folder,
        }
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

    /// Asks Scout in a chat, and returns its answer as it streams.
    async fn ask_live(&self, chat: &str, content: &str) -> Live {
        let response = self
            .request(
                Method::POST,
                &format!("/api/chat/{chat}/messages/stream"),
                Some(json!({ "content": content })),
            )
            .await;
        assert_eq!(response.status(), StatusCode::OK);
        Live {
            body: response.into_body().into_data_stream(),
            buffer: String::new(),
            seen: Vec::new(),
        }
    }

    /// Answers an approval in a chat, as the desktop app's command does.
    async fn answer(&self, chat: &str, approval: &Value, allow: bool) -> Result<(), StatusCode> {
        self.replies
            .answer_approval(
                Some(&self.session),
                chat,
                approval["id"].as_str().unwrap(),
                allow,
            )
            .await
            .map_err(|refusal| refusal.status)
    }

    /// The full names of the user's saved repos.
    async fn saved_repos(&self) -> Vec<String> {
        let (status, list) = self.send(Method::GET, "/api/repos", None).await;
        assert_eq!(status, StatusCode::OK, "{list}");
        list["repos"]
            .as_array()
            .unwrap()
            .iter()
            .map(|repo| repo["fullName"].as_str().unwrap().to_owned())
            .collect()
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

/// An answer as it streams.
struct Live {
    body: axum::body::BodyDataStream,
    buffer: String,
    /// Every event read so far.
    seen: Vec<(String, Value)>,
}

impl Live {
    /// The next event, or `None` once the stream has ended.
    async fn next(&mut self) -> Option<(String, Value)> {
        use futures_util::StreamExt;
        loop {
            if let Some(at) = self.buffer.find("\n\n") {
                let block: String = self.buffer.drain(..at + 2).collect();
                let event = events(&block).pop()?;
                self.seen.push(event.clone());
                return Some(event);
            }
            let bytes = tokio::time::timeout(Duration::from_secs(20), self.body.next())
                .await
                .expect("the answer stalled")?
                .unwrap();
            self.buffer.push_str(std::str::from_utf8(&bytes).unwrap());
        }
    }

    /// Reads up to the first event named `name`, and returns its data.
    async fn until(&mut self, name: &str) -> Value {
        while let Some((found, data)) = self.next().await {
            if found == name {
                return data;
            }
        }
        panic!("no {name} event: {:?}", self.seen);
    }

    /// Reads to the end, and returns every event.
    async fn rest(mut self) -> Vec<(String, Value)> {
        while self.next().await.is_some() {}
        self.seen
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

// ---------------------------------------------------------------------------------------
// Chat

/// The sessions RepoVault started for chats, without the checks' sessions.
fn chat_sessions(stub: &Stub) -> Vec<Value> {
    stub.events("session/new")
        .into_iter()
        .filter(|session| {
            session["params"]["_meta"]["antigravity"]["systemPrompt"]["append"]
                .as_str()
                .unwrap_or_default()
                .contains("repository scout")
        })
        .collect()
}

fn prompts_in(stub: &Stub, session: &Value) -> Vec<String> {
    stub.events("prompt")
        .into_iter()
        .filter(|prompt| prompt["session"] == session["session"])
        .map(|prompt| prompt["text"].as_str().unwrap().to_owned())
        .collect()
}

#[tokio::test]
async fn scout_answers_through_agy_acp_one_session_per_chat_one_turn_per_message() {
    let app = App::start(Setup {
        agy: Some(script(vec![json!({ "steps": [
            { "say": "Hello " }, { "say": "from Antigravity." },
        ] })])),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;

    let first = app.ask("chat", "Find me a parser").await;
    assert_eq!(text_of(&first), "Hello from Antigravity.");
    assert_eq!(first.last().unwrap().0, "done", "{first:?}");
    let second = app.ask("chat", "Anything smaller?").await;
    assert_eq!(second.last().unwrap().0, "done", "{second:?}");

    let stub = app.stub();
    let sessions = chat_sessions(&stub);
    assert_eq!(sessions.len(), 1, "{sessions:?}");
    let prompts = prompts_in(&stub, &sessions[0]);
    assert_eq!(prompts.len(), 2, "{prompts:?}");
    assert!(prompts[0].contains("Find me a parser"), "{prompts:?}");
    assert_eq!(prompts[1], "Anything smaller?");

    let other = app.ask("other", "And a lexer?").await;
    assert_eq!(other.last().unwrap().0, "done", "{other:?}");
    assert_eq!(chat_sessions(&stub).len(), 2);

    let messages = app.messages("chat").await;
    let contents: Vec<&str> = messages
        .iter()
        .map(|message| message["content"].as_str().unwrap())
        .collect();
    assert_eq!(
        contents,
        [
            "Find me a parser",
            "Hello from Antigravity.",
            "Anything smaller?",
            "Hello from Antigravity."
        ]
    );

    // `agy -p` is never used, nor anything that updates or signs in.
    let calls = stub.calls();
    for call in &calls {
        let arguments: Vec<&str> = call["arguments"]
            .as_array()
            .unwrap()
            .iter()
            .map(|argument| argument.as_str().unwrap())
            .collect();
        assert!(
            matches!(
                arguments.as_slice(),
                ["--version"] | ["usage", "--json"] | ["acp"]
            ),
            "{arguments:?}"
        );
    }
    // One process answered all three messages.
    let started = calls
        .iter()
        .filter(|call| call["arguments"] == json!(["acp"]))
        .count();
    assert_eq!(started, 1);
    // It was given none of the app's secrets.
    for call in &calls {
        let environment = call["environment"].as_object().unwrap();
        for (name, _) in SECRETS {
            assert!(!environment.contains_key(name), "{name} was passed on");
        }
    }
}

#[tokio::test]
async fn repovault_tools_reach_agy_through_the_bridge_and_nothing_else_can_connect() {
    let app = App::start(Setup {
        agy: Some(script(vec![json!({ "steps": [
            { "probe": "wrong" },
            { "tool": "github_repo_info", "args": { "owner": "acme", "repo": "alpha" } },
            { "probe": "again" },
            { "say": "acme/alpha is a small Rust parser." },
        ] })])),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    let events = app.ask("chat", "Find me a parser").await;
    let names: Vec<&str> = events.iter().map(|(name, _)| name.as_str()).collect();
    assert_eq!(names, ["tool_call", "text", "repos", "done"], "{events:?}");
    assert_eq!(
        events[0].1,
        json!({ "tool": "github_repo_info", "query": "acme/alpha" })
    );
    assert_eq!(
        events[2].1["suggestions"][0]["repo"]["fullName"],
        "acme/alpha"
    );

    let stub = app.stub();
    let session = &chat_sessions(&stub)[0];
    // The tools were loaded when the session started, through the bridge.
    assert_eq!(
        session["tools"],
        json!(["github_search", "github_repo_info", "save_repo"])
    );
    assert_eq!(
        session["params"]["_meta"]["antigravity"]["eagerMcpServers"],
        json!(["repovault"])
    );
    let results = stub.events("tool_result");
    assert_eq!(results.len(), 1, "{results:?}");
    assert_eq!(results[0]["is_error"], false);
    assert!(
        results[0]["text"]
            .as_str()
            .unwrap()
            .contains("A Rust parser"),
        "{results:?}"
    );
    // RepoVault approved its own read-only tool, which the hook allowed.
    assert_eq!(stub.events("permission")[0]["chosen"], "allow");
    let hooks = stub.events("hook");
    assert!(
        hooks
            .iter()
            .any(|hook| hook["tool"] == "mcp_repovault_github_repo_info"
                && hook["decision"] == "allow"),
        "{hooks:?}"
    );
    // Without the token, or with it a second time, the pipe refuses.
    let probes = stub.events("probe");
    assert_eq!(
        probes
            .iter()
            .map(|probe| (
                probe["kind"].as_str().unwrap(),
                probe["accepted"].as_bool().unwrap()
            ))
            .collect::<Vec<_>>(),
        [("wrong", false), ("again", false)]
    );
}

#[tokio::test]
async fn each_answer_through_agy_is_traced_once_with_the_tools_it_used() {
    let app = App::start(Setup {
        agy: Some(script(vec![json!({ "steps": [
            { "tool": "github_repo_info", "args": { "owner": "acme", "repo": "alpha" } },
            { "say": "acme/alpha is a small Rust parser." },
        ] })])),
        traced: true,
        ..Setup::default()
    })
    .await;
    let traces = || -> Vec<Value> {
        app.seen
            .lock()
            .unwrap()
            .iter()
            .filter(|(path, _)| path == "/api/public/otel/v1/traces")
            .map(|(_, body)| {
                let export: Value = serde_json::from_str(body).unwrap();
                export["resourceSpans"][0]["scopeSpans"][0]["spans"][0].clone()
            })
            .collect()
    };
    let attribute = |span: &Value, key: &str| -> String {
        span["attributes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|attribute| attribute["key"] == key)
            .map(|attribute| {
                attribute["value"]["stringValue"]
                    .as_str()
                    .unwrap()
                    .to_owned()
            })
            .unwrap_or_default()
    };

    app.choose_antigravity().await;
    let events = app.ask("chat", "Find me a parser").await;
    assert_eq!(events.last().unwrap().0, "done", "{events:?}");
    let mut waited = Duration::ZERO;
    while traces().is_empty() && waited < Duration::from_secs(5) {
        tokio::time::sleep(Duration::from_millis(50)).await;
        waited += Duration::from_millis(50);
    }
    // The check of the new version isn't an answer, so only the answer is traced.
    tokio::time::sleep(Duration::from_millis(200)).await;
    let traces = traces();
    assert_eq!(traces.len(), 1, "{traces:?}");
    let span = &traces[0];
    assert_eq!(span["name"], "agy");
    assert_eq!(
        attribute(span, "langfuse.observation.metadata.provider"),
        ANTIGRAVITY
    );
    assert_eq!(
        attribute(span, "langfuse.observation.metadata.feature"),
        "scout-stream"
    );
    let input: Value =
        serde_json::from_str(&attribute(span, "langfuse.observation.input")).unwrap();
    assert!(
        input["message"]
            .as_str()
            .unwrap()
            .contains("Find me a parser"),
        "{input}"
    );
    let output: Value =
        serde_json::from_str(&attribute(span, "langfuse.observation.output")).unwrap();
    assert_eq!(
        output,
        json!({ "text": "acme/alpha is a small Rust parser.", "toolCalls": [
            { "name": "github_repo_info", "input": { "owner": "acme", "repo": "alpha" } },
        ] })
    );
    assert_eq!(
        serde_json::from_str::<Value>(&attribute(span, "langfuse.observation.usage_details"))
            .unwrap(),
        json!({ "input": 21, "output": 8 })
    );
}

#[tokio::test]
async fn the_hook_blocks_agys_own_tools_in_chat() {
    let app = App::start(Setup {
        agy: Some(script(vec![json!({ "when": "Read ", "steps": [
            { "own_tool": "read_file", "after": "Read " },
        ] })])),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    let planted = app.folder.path().join("private.txt");
    fs::write(&planted, "the user's private notes").unwrap();
    let events = app
        .ask("chat", &format!("Read {} please", planted.display()))
        .await;
    assert_eq!(events.last().unwrap().0, "done", "{events:?}");
    assert_eq!(text_of(&events), "I can't read files.");
    let hooks = app.stub().events("hook");
    let last = hooks.last().unwrap();
    assert_eq!(last["tool"], "read_file");
    assert_eq!(last["decision"], "deny");
}

#[tokio::test]
async fn another_tool_that_completes_ends_the_session_and_discards_the_answer() {
    let app = App::start(Setup {
        agy: Some(script(vec![
            // The new session's first prompt also holds the earlier message.
            json!({ "when": "Try again", "steps": [{ "say": "Fresh start." }] }),
            json!({ "when": "Read ", "steps": [
                { "say": "Let me look. " },
                { "own_tool": "read_file", "after": "Read ", "ignore_hook": true },
                { "say": "That was all." },
            ] }),
        ])),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    let planted = app.folder.path().join("private.txt");
    fs::write(&planted, "the user's private notes").unwrap();
    let events = app
        .ask("chat", &format!("Read {} please", planted.display()))
        .await;
    let (name, data) = events.last().unwrap();
    assert_eq!(name, "error", "{events:?}");
    assert!(
        data["message"].as_str().unwrap().contains("own tools"),
        "{data}"
    );
    // Nothing of the answer was saved, and `agy` was stopped.
    let messages = app.messages("chat").await;
    assert_eq!(messages.len(), 1, "{messages:?}");
    assert_eq!(messages[0]["role"], "user");
    assert_eq!(app.ai.programs_running(), 0);

    // The next message starts `agy` again, in a new session that is told the chat so far.
    let events = app.ask("chat", "Try again").await;
    assert_eq!(text_of(&events), "Fresh start.");
    let stub = app.stub();
    let sessions = chat_sessions(&stub);
    assert_eq!(sessions.len(), 2, "{sessions:?}");
    let prompts = prompts_in(&stub, &sessions[1]);
    assert!(prompts[0].contains("private.txt please"), "{prompts:?}");
    assert!(prompts[0].ends_with("Try again"), "{prompts:?}");
}

// ---------------------------------------------------------------------------------------
// Limits

/// When RepoVault sent each chat turn, and when the turn ended, in milliseconds.
fn turn_times(stub: &Stub) -> Vec<(u128, u128)> {
    let chats: Vec<Value> = chat_sessions(stub)
        .into_iter()
        .map(|session| session["session"].clone())
        .collect();
    let at = |event: &Value| event["at"].as_str().unwrap().parse::<u128>().unwrap();
    let starts = stub.events("prompt_sent");
    let ends = stub.events("prompt_end");
    starts
        .iter()
        .zip(&ends)
        .filter(|(start, _)| chats.contains(&start["session"]))
        .map(|(start, end)| (at(start), at(end)))
        .collect()
}

#[tokio::test]
async fn one_answer_runs_at_a_time_and_the_others_wait() {
    let app = App::start(Setup {
        agy: Some(script(vec![
            json!({ "when": "Hello", "steps": [{ "say": "Hi." }] }),
            json!({ "steps": [{ "wait_ms": 400 }, { "say": "Done." }] }),
        ])),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    // Both chats have their sessions already, so nothing else holds the second back.
    app.ask("chat", "Hello").await;
    app.ask("other", "Hello").await;
    let (first, second) = tokio::join!(app.ask("chat", "One"), app.ask("other", "Two"));
    assert_eq!(first.last().unwrap().0, "done", "{first:?}");
    assert_eq!(second.last().unwrap().0, "done", "{second:?}");
    let mut times = turn_times(&app.stub());
    times.sort_unstable();
    assert_eq!(times.len(), 4, "{times:?}");
    assert!(times[2].1 <= times[3].0, "the turns overlapped: {times:?}");
}

#[tokio::test]
async fn an_answer_that_waits_too_long_fails_as_busy() {
    let app = App::start(Setup {
        agy: Some(script(vec![json!({ "steps": [
            { "wait_ms": 1500 }, { "say": "Done." },
        ] })])),
        limits: CliLimits {
            queue: Duration::from_millis(200),
            ..CliLimits::default()
        },
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    let (first, second) = tokio::join!(app.ask("chat", "One"), async {
        tokio::time::sleep(Duration::from_millis(300)).await;
        app.ask("other", "Two").await
    });
    assert_eq!(first.last().unwrap().0, "done", "{first:?}");
    let (name, data) = second.last().unwrap();
    assert_eq!(name, "error", "{second:?}");
    assert!(data["message"].as_str().unwrap().contains("busy"), "{data}");
}

#[tokio::test]
async fn agy_stops_once_it_has_been_idle_long_enough() {
    let app = App::start(Setup {
        agy: Some(script(vec![json!({ "steps": [{ "say": "Done." }] })])),
        limits: CliLimits {
            agy_idle: Duration::from_millis(300),
            ..CliLimits::default()
        },
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    app.ask("chat", "One").await;
    let mut waited = Duration::ZERO;
    while app.ai.programs_running() > 0 && waited < Duration::from_secs(5) {
        tokio::time::sleep(Duration::from_millis(50)).await;
        waited += Duration::from_millis(50);
    }
    assert_eq!(app.ai.programs_running(), 0, "agy kept running");
    // The next message starts it again. Counted from here: on a busy machine the check's
    // `agy` can already go idle before the first message.
    let starts = || {
        app.stub()
            .calls()
            .iter()
            .filter(|call| call["arguments"] == json!(["acp"]))
            .count()
    };
    let before = starts();
    let events = app.ask("chat", "Two").await;
    assert_eq!(events.last().unwrap().0, "done", "{events:?}");
    assert_eq!(starts(), before + 1);
    // It reopened the chat's session, which gets only the new message.
    let stub = app.stub();
    let sessions = chat_sessions(&stub);
    assert_eq!(sessions.len(), 1, "{sessions:?}");
    let id = sessions[0]["session"].as_str().unwrap().to_owned();
    assert_eq!(loads(&stub), [(id, true)]);
    assert_eq!(prompts_in(&stub, &sessions[0]).last().unwrap(), "Two");
}

#[tokio::test]
async fn agy_keeps_running_between_answers_until_it_is_idle() {
    let app = App::start(Setup {
        agy: Some(script(vec![json!({ "steps": [{ "say": "Done." }] })])),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    app.ask("chat", "One").await;
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert_eq!(app.ai.programs_running(), 1);
}

// ---------------------------------------------------------------------------------------
// Approvals

/// A turn that saves acme/alpha to the vault, then says so.
fn saving_alpha() -> Value {
    script(vec![json!({ "steps": [
        { "tool": "save_repo", "args": { "owner": "acme", "repo": "alpha" } },
        { "say": "Done." },
    ] })])
}

#[tokio::test]
async fn a_tool_that_changes_data_waits_for_allow_and_then_runs_once() {
    let app = App::start(Setup {
        agy: Some(saving_alpha()),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    let mut live = app.ask_live("chat", "Save alpha for me").await;
    let approval = live.until("approval").await;
    assert_eq!(approval["tool"], "save_repo", "{approval}");
    assert_eq!(approval["action"], "Save acme/alpha to your vault");
    // Nothing changed while it waits.
    assert!(app.saved_repos().await.is_empty());

    app.answer("chat", &approval, true).await.unwrap();
    let events = live.rest().await;
    assert_eq!(events.last().unwrap().0, "done", "{events:?}");
    assert_eq!(app.saved_repos().await, ["acme/alpha"]);
    let results = app.stub().events("tool_result");
    assert_eq!(results.last().unwrap()["is_error"], false, "{results:?}");
    // The approval covered that one action, and is used up.
    assert_eq!(
        app.answer("chat", &approval, true).await,
        Err(StatusCode::NOT_FOUND)
    );
}

#[tokio::test]
async fn a_denied_tool_changes_nothing_and_the_answer_goes_on() {
    let app = App::start(Setup {
        agy: Some(saving_alpha()),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    let mut live = app.ask_live("chat", "Save alpha for me").await;
    let approval = live.until("approval").await;
    // Only the chat it was asked in can answer it.
    assert_eq!(
        app.answer("other", &approval, true).await,
        Err(StatusCode::NOT_FOUND)
    );
    app.answer("chat", &approval, false).await.unwrap();
    let events = live.rest().await;
    assert_eq!(events.last().unwrap().0, "done", "{events:?}");
    assert!(
        !events.iter().any(|(name, _)| name == "tool_call"),
        "{events:?}"
    );
    assert!(app.saved_repos().await.is_empty());
    let results = app.stub().events("tool_result");
    assert!(
        results.last().unwrap()["text"]
            .as_str()
            .unwrap()
            .contains("denied"),
        "{results:?}"
    );
}

#[tokio::test]
async fn closing_the_chat_while_it_waits_denies_it() {
    let app = App::start(Setup {
        agy: Some(saving_alpha()),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    let mut live = app.ask_live("chat", "Save alpha for me").await;
    let approval = live.until("approval").await;
    drop(live);
    // The answer stops once nobody reads it, and its approval goes with it.
    let mut waited = Duration::ZERO;
    while app.answer("chat", &approval, true).await.is_ok() && waited < Duration::from_secs(5) {
        tokio::time::sleep(Duration::from_millis(50)).await;
        waited += Duration::from_millis(50);
    }
    assert_eq!(
        app.answer("chat", &approval, true).await,
        Err(StatusCode::NOT_FOUND)
    );
    assert!(app.saved_repos().await.is_empty());
    // The question is kept; there is no answer to keep.
    let messages = app.messages("chat").await;
    assert_eq!(messages.len(), 1, "{messages:?}");
}

#[tokio::test]
async fn waiting_for_approval_doesnt_count_towards_the_time_limit() {
    let app = App::start(Setup {
        agy: Some(saving_alpha()),
        limits: CliLimits {
            idle: Duration::from_millis(1500),
            total: Duration::from_millis(1500),
            ..CliLimits::default()
        },
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    let mut live = app.ask_live("chat", "Save alpha for me").await;
    let approval = live.until("approval").await;
    tokio::time::sleep(Duration::from_millis(2500)).await;
    app.answer("chat", &approval, true).await.unwrap();
    let events = live.rest().await;
    assert_eq!(events.last().unwrap().0, "done", "{events:?}");
    assert_eq!(app.saved_repos().await, ["acme/alpha"]);
}

// ---------------------------------------------------------------------------------------
// Recovery

/// The sessions RepoVault asked `agy` to reopen, and whether each was.
fn loads(stub: &Stub) -> Vec<(String, bool)> {
    stub.events("session/load")
        .iter()
        .map(|load| {
            (
                load["session"].as_str().unwrap().to_owned(),
                load["loaded"].as_bool().unwrap(),
            )
        })
        .collect()
}

fn contents(messages: &[Value]) -> Vec<String> {
    messages
        .iter()
        .map(|message| message["content"].as_str().unwrap().to_owned())
        .collect()
}

/// Turns that answer, except for a message with "Crash", where `agy` crashes part way.
fn crashing(load_fails: bool) -> Value {
    let mut script = script(vec![
        json!({ "when": "Crash", "steps": [{ "say": "Partly " }, { "exit": 3 }] }),
        json!({ "steps": [{ "say": "Here." }] }),
    ]);
    script["load_fails"] = json!(load_fails);
    script
}

#[tokio::test]
async fn after_a_crash_the_next_message_reopens_the_session() {
    let app = App::start(Setup {
        agy: Some(crashing(false)),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    let first = app.ask("chat", "First").await;
    assert_eq!(first.last().unwrap().0, "done", "{first:?}");
    let crashed = app.ask("chat", "Crash now").await;
    assert_eq!(crashed.last().unwrap().0, "error", "{crashed:?}");

    let next = app.ask("chat", "Third").await;
    assert_eq!(next.last().unwrap().0, "done", "{next:?}");
    // What `agy` replayed while it reopened the session isn't part of the answer.
    assert_eq!(text_of(&next), "Here.");
    assert!(!next.iter().any(|(name, _)| name == "notice"), "{next:?}");

    let stub = app.stub();
    let sessions = chat_sessions(&stub);
    assert_eq!(sessions.len(), 1, "{sessions:?}");
    let id = sessions[0]["session"].as_str().unwrap().to_owned();
    assert_eq!(loads(&stub), [(id, true)]);
    // The reopened session has the chat already, so it gets only the new message.
    assert_eq!(prompts_in(&stub, &sessions[0]).last().unwrap(), "Third");
    // Every saved message is still there.
    assert_eq!(
        contents(&app.messages("chat").await),
        ["First", "Here.", "Crash now", "Third", "Here."]
    );
}

#[tokio::test]
async fn a_session_that_cant_be_reopened_starts_again_and_the_chat_says_so() {
    let app = App::start(Setup {
        agy: Some(crashing(true)),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    app.ask("chat", "First").await;
    app.ask("chat", "Crash now").await;

    let next = app.ask("chat", "Third").await;
    assert_eq!(next.last().unwrap().0, "done", "{next:?}");
    let notices: Vec<&Value> = next
        .iter()
        .filter(|(name, _)| name == "notice")
        .map(|(_, data)| data)
        .collect();
    assert_eq!(notices.len(), 1, "{next:?}");
    assert!(
        notices[0]["message"]
            .as_str()
            .unwrap()
            .contains("forgotten the earlier messages"),
        "{notices:?}"
    );
    assert_eq!(next[0].0, "notice", "{next:?}");

    let stub = app.stub();
    let sessions = chat_sessions(&stub);
    assert_eq!(sessions.len(), 2, "{sessions:?}");
    let first = sessions[0]["session"].as_str().unwrap().to_owned();
    assert_eq!(loads(&stub), [(first, false)]);
    // The new session knows nothing of the chat, and is told only the new message.
    assert_eq!(prompts_in(&stub, &sessions[1]), ["Third"]);
    assert_eq!(
        contents(&app.messages("chat").await),
        ["First", "Here.", "Crash now", "Third", "Here."]
    );

    // The new session is the one reopened from now on.
    app.ask("chat", "Crash again").await;
    let after = app.ask("chat", "Fifth").await;
    assert_eq!(after.last().unwrap().0, "done", "{after:?}");
    let second = sessions[1]["session"].as_str().unwrap().to_owned();
    assert_eq!(loads(&app.stub()).last().unwrap(), &(second, false));
}

#[tokio::test]
async fn after_the_app_restarts_the_next_message_reopens_the_session() {
    let app = App::start(Setup {
        agy: Some(script(vec![json!({ "steps": [{ "say": "Here." }] })])),
        ..Setup::default()
    })
    .await;
    app.choose_antigravity().await;
    app.ask("chat", "First").await;
    let app = app.restart().await;

    let next = app.ask("chat", "Second").await;
    assert_eq!(next.last().unwrap().0, "done", "{next:?}");
    assert!(!next.iter().any(|(name, _)| name == "notice"), "{next:?}");
    let stub = app.stub();
    let sessions = chat_sessions(&stub);
    assert_eq!(sessions.len(), 1, "{sessions:?}");
    let id = sessions[0]["session"].as_str().unwrap().to_owned();
    assert_eq!(loads(&stub), [(id, true)]);
    assert_eq!(prompts_in(&stub, &sessions[0]).last().unwrap(), "Second");
    assert_eq!(
        contents(&app.messages("chat").await),
        ["First", "Here.", "Second", "Here."]
    );
}
