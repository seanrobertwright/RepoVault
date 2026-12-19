//! Scout's streamed answers in what the contract suite can't set up: every API-key
//! provider, a reader who goes away, the program listing and cancelling answers, and an
//! installation without web search. A fake server on this computer stands in for the
//! providers, SearXNG and GitHub.

use std::{
    fs,
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Method, Request, StatusCode},
};
use futures_util::StreamExt;
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, MasterKey, RunningWork, WorkKind,
    github::GitHub, security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::{Value, json};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::Notify,
};
use tower::ServiceExt;
use url::Url;

/// A request the fake received: its address without the fake's own, its key, and its body.
#[derive(Clone, Debug)]
struct Seen {
    address: String,
    key: String,
    body: String,
}

/// The fake server for every service. A provider at `stall.example` sends one piece of
/// text and then waits until the request is closed.
#[derive(Clone, Default)]
struct Fake {
    seen: Arc<Mutex<Vec<Seen>>>,
    /// Told when a request to `stall.example` is closed by the server under test.
    closed: Arc<Notify>,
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
        let (address, key, body) = read_request(&mut socket).await;
        self.seen.lock().unwrap().push(Seen {
            address: address.clone(),
            key,
            body: body.clone(),
        });
        if address.starts_with("stall.example/") {
            let head =
                "HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\nconnection: close\r\n\r\n";
            let first =
                openai_event(&json!({ "choices": [{ "delta": { "content": "Thinking" } }] }));
            socket.write_all(head.as_bytes()).await.unwrap();
            socket.write_all(first.as_bytes()).await.unwrap();
            socket.flush().await.unwrap();
            let mut rest = [0; 1024];
            // Reads until the server under test closes the request.
            while socket.read(&mut rest).await.is_ok_and(|read| read > 0) {}
            self.closed.notify_one();
            return;
        }
        let (content_type, reply) = if address.ends_with("/v1/messages") {
            ("text/event-stream", anthropic_reply(&body))
        } else if address.ends_with("/chat/completions") {
            ("text/event-stream", openai_reply(&body))
        } else if address.ends_with("/search") || address.contains("/search?") {
            let results = json!({ "results": [{ "title": "Parsers", "url": "https://example.com", "content": "A list" }] });
            ("application/json", results.to_string())
        } else if address == "api.github.com/repos/acme/alpha" {
            ("application/json", ALPHA.to_string())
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

/// The address, key and body of a request.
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
    let key = if header("x-api-key").is_empty() {
        header("authorization")
    } else {
        header("x-api-key")
    };
    let body = String::from_utf8_lossy(&bytes[end + 4..end + 4 + length]).into_owned();
    (path.trim_start_matches('/').to_owned(), key, body)
}

const ALPHA: &str = r#"{"full_name":"acme/alpha","name":"alpha","owner":{"login":"acme"},
"description":"A Rust parser","html_url":"https://github.com/acme/alpha","language":"Rust",
"stargazers_count":12,"forks_count":3,"topics":["parser"],"license":{"spdx_id":"MIT"},
"open_issues_count":2,"pushed_at":"2026-01-02T09:00:00Z","created_at":"2025-01-01T09:00:00Z",
"archived":false}"#;

fn anthropic_event(name: &str, data: &Value) -> String {
    format!("event: {name}\ndata: {data}\n\n")
}

/// Asks for a look at acme/alpha first, and suggests it once the tool has answered.
fn anthropic_reply(request: &str) -> String {
    let start = anthropic_event(
        "message_start",
        &json!({ "type": "message_start", "message": { "usage": { "input_tokens": 7, "output_tokens": 1 } } }),
    );
    let blocks = if request.contains("tool_result") {
        anthropic_event(
            "content_block_start",
            &json!({ "type": "content_block_start", "index": 0, "content_block": { "type": "text", "text": "" } }),
        ) + &anthropic_event(
            "content_block_delta",
            &json!({ "type": "content_block_delta", "index": 0, "delta": { "type": "text_delta", "text": "Try acme/alpha." } }),
        )
    } else {
        anthropic_event(
            "content_block_start",
            &json!({ "type": "content_block_start", "index": 0,
                     "content_block": { "type": "tool_use", "id": "toolu_1", "name": "github_repo_info", "input": {} } }),
        ) + &anthropic_event(
            "content_block_delta",
            &json!({ "type": "content_block_delta", "index": 0,
                     "delta": { "type": "input_json_delta", "partial_json": "{\"owner\":\"acme\",\"repo\":\"alpha\"}" } }),
        )
    };
    let end = anthropic_event(
        "message_delta",
        &json!({ "type": "message_delta", "usage": { "output_tokens": 9 } }),
    ) + &anthropic_event("message_stop", &json!({ "type": "message_stop" }));
    start + &blocks + &end
}

fn openai_event(data: &Value) -> String {
    format!("data: {data}\n\n")
}

/// The same as [`anthropic_reply`], as an OpenAI-compatible API streams it.
fn openai_reply(request: &str) -> String {
    if request.contains(r#""role":"tool""#) {
        openai_event(&json!({ "choices": [{ "delta": { "content": "Try " } }] }))
            + &openai_event(&json!({ "choices": [{ "delta": { "content": "acme/alpha." } }] }))
            + &openai_event(
                &json!({ "choices": [], "usage": { "prompt_tokens": 5, "completion_tokens": 6 } }),
            )
            + "data: [DONE]\n\n"
    } else {
        openai_event(&json!({ "choices": [{ "delta": { "tool_calls": [
            { "index": 0, "id": "call_1", "function": { "name": "github_repo_info", "arguments": "{\"owner\":" } }
        ] } }] }))
            + &openai_event(&json!({ "choices": [{ "delta": { "tool_calls": [
                { "index": 0, "function": { "arguments": "\"acme\",\"repo\":\"alpha\"}" } }
            ] } }] }))
            + "data: [DONE]\n\n"
    }
}

struct App {
    router: Router,
    database: Database,
    fake: Fake,
    cookie: String,
    folder: TempDir,
}

/// The API for Ada, who has a chat with the ID `chat`, with a fake for every service.
/// `search_address` is SearXNG's address from the environment.
async fn app(search_address: Option<&str>) -> App {
    let (fake, upstream) = Fake::start().await;
    let folder = tempfile::tempdir().unwrap();
    let ui = folder.path().join("ui");
    fs::create_dir_all(&ui).unwrap();
    fs::write(ui.join("index.html"), "<!doctype html>").unwrap();
    let database = Database::open(
        DataDir::open(&folder.path().join("data")).unwrap(),
        repovault_core::FieldKey::new(&repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap()),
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
    let ai = Ai::new(
        database.clone(),
        FieldKey::new(&MasterKey::generate()),
        AiConfig {
            upstream: Some(upstream.clone()),
            search_address: search_address.map(|address| address.parse().unwrap()),
            ..AiConfig::default()
        },
    );
    let router = repovault_server::router(
        database.clone(),
        ai,
        Ui::open(&ui).unwrap(),
        Build::Web,
        None,
        None,
        GitHub::new(Some(upstream.clone())),
        Scans::start(database.clone(), GitHub::new(Some(upstream)))
            .await
            .unwrap(),
    );
    let app = App {
        router,
        database,
        fake,
        cookie: format!("{SESSION_COOKIE}={}", session.expose()),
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

impl App {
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

    async fn choose(&self, settings: Value) {
        let (status, answer) = self
            .send(Method::PUT, "/api/settings/ai", Some(settings))
            .await;
        assert_eq!(status, StatusCode::OK, "{answer}");
    }

    /// Asks Scout in the chat, and returns each event's name and data.
    async fn ask(&self) -> Vec<(String, Value)> {
        let response = self.request(Method::POST, STREAM, Some(question())).await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()["content-type"], "text/event-stream");
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        events(std::str::from_utf8(&bytes).unwrap())
    }

    async fn messages(&self) -> Vec<Value> {
        let chat = self.send(Method::GET, "/api/chat/chat", None).await.1;
        chat["messages"].as_array().unwrap().clone()
    }

    fn replies(&self) -> Vec<RunningWork> {
        self.database
            .running_work()
            .into_iter()
            .filter(|work| matches!(work.kind, WorkKind::Reply { .. }))
            .collect()
    }
}

const STREAM: &str = "/api/chat/chat/messages/stream";

fn question() -> Value {
    json!({ "content": "Is there a Rust parser?" })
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

/// Waits until `done` is true, for at most five seconds.
async fn until(mut done: impl FnMut() -> bool) {
    for _ in 0..100 {
        if done() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    panic!("it didn't happen within five seconds");
}

#[tokio::test]
async fn each_api_key_provider_streams_an_answer_that_uses_a_tool() {
    let providers = [
        (
            json!({ "provider": "anthropic", "apiKey": "key-a" }),
            "api.anthropic.com/v1/messages",
            "key-a",
        ),
        (
            json!({ "provider": "openai-compat", "apiKey": "key-o", "endpointUrl": "https://llm.example.com/v1" }),
            "llm.example.com/v1/chat/completions",
            "Bearer key-o",
        ),
        (
            json!({ "provider": "openrouter", "apiKey": "key-r", "endpointUrl": "https://openrouter.ai/api/v1" }),
            "openrouter.ai/api/v1/chat/completions",
            "Bearer key-r",
        ),
        (
            json!({ "provider": "local", "apiKey": "", "endpointUrl": "http://localhost:11434/v1" }),
            "localhost:11434/v1/chat/completions",
            "Bearer ollama",
        ),
        (
            json!({ "provider": "gemini", "apiKey": "key-g", "endpointUrl": "" }),
            "generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            "Bearer key-g",
        ),
    ];
    for (settings, address, key) in providers {
        let app = app(None).await;
        app.choose(settings.clone()).await;

        let events = app.ask().await;

        let expected_events: &[&str] = if address.contains("anthropic") {
            &["tool_call", "text", "repos", "done"]
        } else {
            &["tool_call", "text", "text", "repos", "done"]
        };
        assert_eq!(names(&events), expected_events, "{settings}");
        assert_eq!(
            events[0].1,
            json!({ "tool": "github_repo_info", "query": "acme/alpha" })
        );
        let suggestions = &events[events.len() - 2].1["suggestions"];
        assert_eq!(suggestions[0]["repo"]["fullName"], "acme/alpha");
        assert_eq!(suggestions[0]["why"], "Try acme/alpha.");
        let seen = app.fake.seen();
        let to_provider: Vec<&Seen> = seen.iter().filter(|seen| seen.address == address).collect();
        assert_eq!(
            to_provider.len(),
            2,
            "{settings}: one round of tools, then the answer"
        );
        assert!(to_provider.iter().all(|seen| seen.key == key), "{settings}");
        assert!(
            seen.iter()
                .any(|seen| seen.address == "api.github.com/repos/acme/alpha")
        );

        let messages = app.messages().await;
        assert_eq!(messages.len(), 2, "{settings}");
        assert_eq!(messages[1]["content"], "Try acme/alpha.");
        assert_eq!(events.last().unwrap().1["messageId"], messages[1]["id"]);
        let usage = app
            .send(Method::GET, "/api/settings/ai/usage", None)
            .await
            .1;
        assert_eq!(usage["records"][0]["provider"], settings["provider"]);
        assert_eq!(usage["records"][0]["feature"], "scout-stream");
        assert!(
            app.replies().is_empty(),
            "{settings}: the answer is no longer running"
        );
    }
}

#[tokio::test]
async fn closing_the_answer_stops_the_request_to_the_provider() {
    let app = app(None).await;
    app.choose(json!({ "provider": "openai-compat", "apiKey": "k", "endpointUrl": "https://stall.example/v1" }))
        .await;
    let closed = app.fake.closed.notified();

    let response = app.request(Method::POST, STREAM, Some(question())).await;
    let mut body = response.into_body().into_data_stream();
    let first = body.next().await.unwrap().unwrap();
    assert_eq!(
        events(std::str::from_utf8(&first).unwrap())[0].1["content"],
        "Thinking"
    );
    assert_eq!(app.replies().len(), 1);
    drop(body);

    tokio::time::timeout(Duration::from_secs(5), closed)
        .await
        .expect("the request to the provider is closed");
    until(|| app.replies().is_empty()).await;
    let messages = app.messages().await;
    assert_eq!(messages.len(), 1, "only the question is saved");
}

#[tokio::test]
async fn the_program_lists_running_answers_and_cancels_them() {
    let app = app(None).await;
    app.choose(json!({ "provider": "openai-compat", "apiKey": "k", "endpointUrl": "https://stall.example/v1" }))
        .await;
    let closed = app.fake.closed.notified();
    let response = app.request(Method::POST, STREAM, Some(question())).await;
    let mut body = response.into_body().into_data_stream();
    body.next().await.unwrap().unwrap();

    let replies = app.replies();
    assert_eq!(replies.len(), 1);
    assert_eq!(
        replies[0].kind,
        WorkKind::Reply {
            chat_id: "chat".to_owned()
        },
        "the chat it answers in"
    );
    assert!(app.database.cancel_work(&replies[0].id).await.unwrap());
    assert!(!app.database.cancel_work(&replies[0].id).await.unwrap());

    tokio::time::timeout(Duration::from_secs(5), closed)
        .await
        .expect("the request to the provider is closed");
    assert!(
        body.next().await.is_none(),
        "the stream ends without more events"
    );
    assert!(app.replies().is_empty());
    assert_eq!(app.messages().await.len(), 1, "no answer is saved");
}

#[tokio::test]
async fn without_a_search_address_scout_has_no_web_search_and_the_page_says_so() {
    let app = app(None).await;
    app.choose(json!({ "provider": "anthropic", "apiKey": "k" }))
        .await;
    assert_eq!(
        app.send(Method::GET, "/api/pages/scout", None).await,
        (StatusCode::OK, json!({ "webSearch": false }))
    );

    app.ask().await;

    let first = &app.fake.seen()[0];
    assert!(!first.body.contains("web_search"), "{}", first.body);
    assert!(
        first
            .body
            .contains("Web search is not set up on this installation")
    );
    assert!(first.body.contains("github_search"));
}

#[tokio::test]
async fn a_search_address_saved_on_the_instance_page_turns_web_search_on() {
    let app = app(None).await;
    app.choose(json!({ "provider": "anthropic", "apiKey": "k" }))
        .await;
    app.sql("INSERT INTO instance_setting (name, value) VALUES ('searxng_url', 'http://searxng.example:8080')")
        .await;

    assert_eq!(
        app.send(Method::GET, "/api/pages/scout", None).await,
        (StatusCode::OK, json!({ "webSearch": true }))
    );
    app.ask().await;
    assert!(app.fake.seen()[0].body.contains(r#""name":"web_search""#));
}

#[tokio::test]
async fn the_environments_search_address_wins_over_the_saved_one() {
    let app = app(Some("https://search.example")).await;
    app.choose(json!({ "provider": "anthropic", "apiKey": "k" }))
        .await;
    app.sql("INSERT INTO instance_setting (name, value) VALUES ('searxng_url', 'http://searxng.example:8080')")
        .await;

    assert_eq!(
        app.send(Method::GET, "/api/pages/scout", None).await,
        (StatusCode::OK, json!({ "webSearch": true }))
    );
    app.ask().await;
    assert!(app.fake.seen()[0].body.contains(r#""name":"web_search""#));
}

#[tokio::test]
async fn a_cli_provider_that_cant_answer_says_why_and_the_question_is_kept() {
    let app = app(None).await;
    // Saved before the programs were turned off on this server.
    app.choose(json!({ "provider": "anthropic", "apiKey": "key-a" }))
        .await;
    app.sql("UPDATE ai_settings SET provider = 'claude-cli'")
        .await;

    let events = app.ask().await;

    assert_eq!(names(&events), ["error"], "{events:?}");
    assert!(
        events[0].1["message"]
            .as_str()
            .unwrap()
            .contains("AI command-line tools are off")
    );
    assert_eq!(app.messages().await.len(), 1);
    assert!(app.fake.seen().is_empty());
}
