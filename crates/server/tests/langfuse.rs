//! Langfuse traces of AI calls. A fake server on this computer stands in for the AI
//! providers, and another for Langfuse, which records every export it receives. The tests
//! read the traces from that fake receiver.

use std::{
    fs,
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{
    Json, Router,
    body::{Body, Bytes, to_bytes},
    extract::{Path, State},
    http::{HeaderMap, Method, Request, StatusCode},
    response::{IntoResponse, Response},
    routing::post,
};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, LangfuseSettings, MasterKey,
    github::GitHub, security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::{Map, Value, json};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tower::ServiceExt;

/// The GitHub token of the signed-in user, which must never reach a trace.
const GITHUB_TOKEN: &str = "gho_github-token-of-ada";

/// `Basic` and the base64 of `pk-lf-1:sk-lf-1`.
const LANGFUSE_AUTHORIZATION: &str = "Basic cGstbGYtMTpzay1sZi0x";

/// Answers as Anthropic at its address and as an OpenAI-compatible API elsewhere, in one
/// piece or streamed, as the request asks. At `fails.example`, it refuses with a message
/// that repeats the key it was sent, as some providers do.
async fn provider(Path(address): Path<String>, headers: HeaderMap, body: Bytes) -> Response {
    let request: Value = serde_json::from_slice(&body).unwrap();
    let streamed = request["stream"] == true;
    if address.starts_with("fails.example/") {
        let key = headers["authorization"].to_str().unwrap().to_owned();
        let body = json!({ "error": { "message": format!("Invalid API key: {key}") } });
        return (StatusCode::UNAUTHORIZED, Json(body)).into_response();
    }
    if address == "api.anthropic.com/v1/messages" {
        if streamed {
            let event = |name: &str, data: Value| format!("event: {name}\ndata: {data}\n\n");
            let text = event(
                "message_start",
                json!({ "type": "message_start", "message": { "usage": { "input_tokens": 7, "output_tokens": 1 } } }),
            ) + &event(
                "content_block_start",
                json!({ "type": "content_block_start", "index": 0, "content_block": { "type": "text", "text": "" } }),
            ) + &event(
                "content_block_delta",
                json!({ "type": "content_block_delta", "index": 0, "delta": { "type": "text_delta", "text": "Try acme/alpha." } }),
            ) + &event(
                "message_delta",
                json!({ "type": "message_delta", "usage": { "output_tokens": 9 } }),
            ) + &event("message_stop", json!({ "type": "message_stop" }));
            return ([("content-type", "text/event-stream")], text).into_response();
        }
        let body = json!({
            "model": "claude-sonnet-4-20250514",
            "content": [{ "type": "text", "text": "From Claude" }],
            "usage": { "input_tokens": 3, "output_tokens": 4 },
        });
        return Json(body).into_response();
    }
    if streamed {
        let event = |data: Value| format!("data: {data}\n\n");
        let text = event(json!({ "choices": [{ "delta": { "content": "Try acme/alpha." } }] }))
            + &event(
                json!({ "choices": [], "usage": { "prompt_tokens": 5, "completion_tokens": 6 } }),
            )
            + "data: [DONE]\n\n";
        return ([("content-type", "text/event-stream")], text).into_response();
    }
    let body = json!({
        "model": "gpt-4o",
        "choices": [{ "message": { "role": "assistant", "content": "From OpenAI" } }],
        "usage": { "prompt_tokens": 5, "completion_tokens": 6 },
    });
    Json(body).into_response()
}

/// How the fake Langfuse answers.
#[derive(Clone, Copy)]
enum Behaviour {
    Accepts,
    /// Answers after a minute.
    Slow,
    /// Answers `500`.
    Fails,
}

/// One export that the fake Langfuse received.
#[derive(Clone, Debug)]
struct Export {
    path: String,
    authorization: String,
    content_type: String,
    body: String,
}

#[derive(Clone)]
struct Receiver {
    exports: Arc<Mutex<Vec<Export>>>,
    behaviour: Behaviour,
}

async fn receive(
    State(receiver): State<Receiver>,
    Path(path): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> StatusCode {
    let header = |name: &str| {
        headers
            .get(name)
            .map(|value| value.to_str().unwrap().to_owned())
            .unwrap_or_default()
    };
    receiver.exports.lock().unwrap().push(Export {
        path: format!("/{path}"),
        authorization: header("authorization"),
        content_type: header("content-type"),
        body: String::from_utf8(body.to_vec()).unwrap(),
    });
    match receiver.behaviour {
        Behaviour::Accepts => StatusCode::OK,
        Behaviour::Slow => {
            tokio::time::sleep(Duration::from_secs(60)).await;
            StatusCode::OK
        }
        Behaviour::Fails => StatusCode::INTERNAL_SERVER_ERROR,
    }
}

/// Serves `router` on a port of its own, and returns its address.
async fn serve(router: Router) -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    tokio::spawn(async move { axum::serve(listener, router).await });
    address
}

/// One span of a trace: its name and its attributes.
#[derive(Clone, Debug)]
struct Span {
    name: String,
    attributes: Map<String, Value>,
}

impl Span {
    fn text(&self, key: &str) -> &str {
        self.attributes[key]
            .as_str()
            .unwrap_or_else(|| panic!("{key} is text: {:?}", self.attributes))
    }

    /// An attribute that holds JSON text.
    fn json(&self, key: &str) -> Value {
        serde_json::from_str(self.text(key)).unwrap()
    }
}

/// The spans of an OTLP export in JSON, each attribute's value as JSON.
fn spans(export: &Export) -> Vec<Span> {
    let body: Value = serde_json::from_str(&export.body).unwrap();
    let mut spans = Vec::new();
    for resource in body["resourceSpans"].as_array().unwrap() {
        for scope in resource["scopeSpans"].as_array().unwrap() {
            for span in scope["spans"].as_array().unwrap() {
                let attributes = span["attributes"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|attribute| {
                        let value = &attribute["value"];
                        let value = if let Some(text) = value.get("stringValue") {
                            text.clone()
                        } else if let Some(number) = value.get("intValue") {
                            json!(number.as_str().unwrap().parse::<i64>().unwrap())
                        } else if let Some(number) = value.get("doubleValue") {
                            number.clone()
                        } else {
                            value.clone()
                        };
                        (attribute["key"].as_str().unwrap().to_owned(), value)
                    })
                    .collect();
                spans.push(Span {
                    name: span["name"].as_str().unwrap().to_owned(),
                    attributes,
                });
            }
        }
    }
    spans
}

struct App {
    router: Router,
    receiver: Receiver,
    langfuse: String,
    field_key: FieldKey,
    cookie: String,
    folder: TempDir,
}

/// The API for Ada, who has a chat with the ID `chat`, with fakes for the providers and
/// for Langfuse. `environment` is the Langfuse settings from environment variables.
async fn app_with(behaviour: Behaviour, environment: LangfuseSettings) -> App {
    let upstream = serve(Router::new().route("/{*address}", post(provider))).await;
    let receiver = Receiver {
        exports: Arc::default(),
        behaviour,
    };
    let langfuse = serve(
        Router::new()
            .route("/{*path}", post(receive))
            .with_state(receiver.clone()),
    )
    .await;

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
        .sign_in_with_github(&user, &GITHUB_TOKEN.to_owned().into(), "repo")
        .await
        .unwrap()
        .unwrap();
    let (session, _) = database.start_session(&user_id).await.unwrap().unwrap();
    let master_key = MasterKey::generate();
    let ai = Ai::new(
        database.clone(),
        FieldKey::new(&master_key),
        AiConfig {
            upstream: Some(upstream.parse().unwrap()),
            time_limit: Some(Duration::from_secs(5)),
            langfuse: environment,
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
        GitHub::new(Some(upstream.parse().unwrap())),
        Scans::start(database.clone(), GitHub::new(None))
            .await
            .unwrap(),
    );
    let app = App {
        router,
        receiver,
        langfuse,
        field_key: FieldKey::new(&master_key),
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

async fn app() -> App {
    app_with(Behaviour::Accepts, LangfuseSettings::default()).await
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

    /// Saves Langfuse on the Settings → Instance page, as the page stores it. `None`
    /// leaves a setting out.
    async fn save_langfuse(
        &self,
        address: Option<&str>,
        public: Option<&str>,
        secret: Option<&str>,
    ) {
        if let Some(address) = address {
            self.sql(&format!(
                "INSERT INTO instance_setting (name, value) VALUES ('langfuse_base_url', '{address}')"
            ))
            .await;
        }
        if let Some(public) = public {
            self.sql(&format!(
                "INSERT INTO instance_setting (name, value) VALUES ('langfuse_public_key', '{public}')"
            ))
            .await;
        }
        if let Some(secret) = secret {
            let stored = self.field_key.encrypt(secret);
            self.sql(&format!(
                "INSERT INTO instance_setting (name, value) VALUES ('langfuse_secret_key', '{stored}')"
            ))
            .await;
        }
    }

    /// Saves the fake Langfuse with both keys.
    async fn save_fake_langfuse(&self) {
        let address = self.langfuse.clone();
        self.save_langfuse(Some(&address), Some("pk-lf-1"), Some("sk-lf-1"))
            .await;
    }

    async fn send(&self, method: Method, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        let request = Request::builder()
            .method(method)
            .uri(path)
            .header("cookie", &self.cookie)
            .body(body.map_or_else(Body::empty, |body| Body::from(body.to_string())))
            .unwrap();
        let response = self.router.clone().oneshot(request).await.unwrap();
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

    async fn ask(&self, feature: &str, content: &str) -> (StatusCode, Value) {
        let question = json!({
            "feature": feature,
            "messages": [{ "role": "user", "content": content }],
            "options": { "maxTokens": 100, "temperature": 0.5 },
        });
        self.send(Method::POST, "/api/ai/chat", Some(question))
            .await
    }

    fn exports(&self) -> Vec<Export> {
        self.receiver.exports.lock().unwrap().clone()
    }

    /// Waits until the fake Langfuse has received `count` exports, for at most five
    /// seconds, and returns them.
    async fn received(&self, count: usize) -> Vec<Export> {
        for _ in 0..100 {
            if self.exports().len() >= count {
                return self.exports();
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        panic!(
            "Langfuse received {} exports, not {count}",
            self.exports().len()
        );
    }

    /// The spans of the first `count` exports.
    async fn spans(&self, count: usize) -> Vec<Span> {
        self.received(count).await.iter().flat_map(spans).collect()
    }
}

#[tokio::test]
async fn an_answer_is_traced_to_the_langfuse_address_in_the_instance_settings() {
    let app = app().await;
    app.save_fake_langfuse().await;
    app.choose(json!({ "provider": "anthropic", "apiKey": "key-a" }))
        .await;

    let (status, answer) = app.ask("prSummary", "Summarise this").await;

    assert_eq!(status, StatusCode::OK, "{answer}");
    let exports = app.received(1).await;
    assert_eq!(exports[0].path, "/api/public/otel/v1/traces");
    assert_eq!(exports[0].authorization, LANGFUSE_AUTHORIZATION);
    assert_eq!(exports[0].content_type, "application/json");
    let spans = spans(&exports[0]);
    assert_eq!(spans.len(), 1);
    let span = &spans[0];
    // The name the Anthropic instrumentation of the Next.js version gave it.
    assert_eq!(span.name, "Anthropic Messages");
    assert_eq!(span.text("langfuse.observation.type"), "generation");
    assert_eq!(
        span.text("langfuse.observation.model.name"),
        "claude-sonnet-4-20250514"
    );
    assert_eq!(
        span.json("langfuse.observation.usage_details"),
        json!({ "input": 3, "output": 4 })
    );
    // 3 input tokens at $0.003 a thousand, and 4 output tokens at $0.015 a thousand.
    let cost = span.json("langfuse.observation.cost_details")["total"]
        .as_f64()
        .unwrap();
    assert!((cost - 0.000_069).abs() < 1e-12, "{cost}");
    assert_eq!(
        span.json("langfuse.observation.model.parameters"),
        json!({ "max_tokens": 100, "temperature": 0.5 })
    );
    assert_eq!(
        span.json("langfuse.observation.input"),
        json!([{ "role": "user", "content": "Summarise this" }])
    );
    assert_eq!(span.text("langfuse.observation.output"), "From Claude");
    assert_eq!(
        span.text("langfuse.observation.metadata.provider"),
        "anthropic"
    );
    assert_eq!(
        span.text("langfuse.observation.metadata.feature"),
        "prSummary"
    );
}

#[tokio::test]
async fn each_openai_compatible_provider_is_traced_under_the_name_it_had() {
    let app = app().await;
    app.save_fake_langfuse().await;
    let providers = [
        json!({ "provider": "openai-compat", "apiKey": "key-o" }),
        json!({ "provider": "openrouter", "apiKey": "key-r" }),
        json!({ "provider": "local", "apiKey": "", "endpointUrl": "http://localhost:11434/v1" }),
        json!({ "provider": "gemini", "apiKey": "key-g", "endpointUrl": "" }),
    ];
    for (index, settings) in providers.iter().enumerate() {
        app.choose(settings.clone()).await;
        let (status, answer) = app.ask("issueTriage", "Triage this").await;
        assert_eq!(status, StatusCode::OK, "{settings}: {answer}");
        app.received(index + 1).await;
    }

    let spans = app.spans(providers.len()).await;
    let mut seen: Vec<(&str, &str)> = spans
        .iter()
        .map(|span| {
            (
                span.name.as_str(),
                span.text("langfuse.observation.metadata.provider"),
            )
        })
        .collect();
    seen.sort_unstable();
    // The name `observeOpenAI` of the Next.js version gave a chat completion.
    assert_eq!(
        seen,
        [
            ("OpenAI.chat", "gemini"),
            ("OpenAI.chat", "local"),
            ("OpenAI.chat", "openai-compat"),
            ("OpenAI.chat", "openrouter"),
        ]
    );
    for span in &spans {
        assert_eq!(span.text("langfuse.observation.model.name"), "gpt-4o");
        assert_eq!(span.text("langfuse.observation.output"), "From OpenAI");
        assert_eq!(
            span.json("langfuse.observation.usage_details"),
            json!({ "input": 5, "output": 6 })
        );
    }
}

#[tokio::test]
async fn an_ai_search_is_traced_as_an_embedding() {
    let app = app().await;
    app.save_fake_langfuse().await;
    app.choose(json!({ "provider": "anthropic", "apiKey": "key-a" }))
        .await;

    // The fake's answer isn't an embedding, so the search finds nothing, but it asked.
    app.send(
        Method::POST,
        "/api/ai/search",
        Some(json!({ "query": "parsers" })),
    )
    .await;

    let spans = app.spans(1).await;
    assert_eq!(spans[0].name, "Anthropic Messages");
    assert_eq!(
        spans[0].text("langfuse.observation.metadata.feature"),
        "embedding"
    );
    assert_eq!(
        spans[0].json("langfuse.observation.input")[1],
        json!({ "role": "user", "content": "parsers" })
    );
}

#[tokio::test]
async fn each_round_of_a_scout_answer_is_traced() {
    for (settings, name, input_tokens, output_tokens) in [
        (
            json!({ "provider": "anthropic", "apiKey": "key-a" }),
            "Anthropic Messages",
            7,
            9,
        ),
        (
            json!({ "provider": "openai-compat", "apiKey": "key-o" }),
            "OpenAI.chat",
            5,
            6,
        ),
    ] {
        let app = app().await;
        app.save_fake_langfuse().await;
        app.choose(settings.clone()).await;

        let (status, _) = app
            .send(
                Method::POST,
                "/api/chat/chat/messages/stream",
                Some(json!({ "content": "Is there a Rust parser?" })),
            )
            .await;

        assert_eq!(status, StatusCode::OK);
        let spans = app.spans(1).await;
        assert_eq!(spans.len(), 1, "{settings}");
        let span = &spans[0];
        assert_eq!(span.name, name, "{settings}");
        assert_eq!(
            span.text("langfuse.observation.metadata.feature"),
            "scout-stream"
        );
        assert_eq!(
            span.text("langfuse.observation.metadata.provider"),
            settings["provider"]
        );
        assert_eq!(span.text("langfuse.observation.output"), "Try acme/alpha.");
        assert_eq!(
            span.json("langfuse.observation.usage_details"),
            json!({ "input": input_tokens, "output": output_tokens })
        );
        let input = span.text("langfuse.observation.input");
        assert!(input.contains("Is there a Rust parser?"), "{input}");
    }
}

#[tokio::test]
async fn nothing_is_sent_without_both_keys_and_an_address() {
    for missing in ["address", "public key", "secret key"] {
        let app = app().await;
        let address = app.langfuse.clone();
        app.save_langfuse(
            (missing != "address").then_some(&address),
            (missing != "public key").then_some("pk-lf-1"),
            (missing != "secret key").then_some("sk-lf-1"),
        )
        .await;
        app.choose(json!({ "provider": "anthropic", "apiKey": "key-a" }))
            .await;

        let (status, _) = app.ask("prSummary", "Summarise this").await;

        assert_eq!(status, StatusCode::OK);
        tokio::time::sleep(Duration::from_millis(500)).await;
        assert!(app.exports().is_empty(), "without the {missing}");
    }
}

#[tokio::test]
async fn a_slow_or_failing_langfuse_never_slows_or_breaks_an_answer() {
    for behaviour in [Behaviour::Slow, Behaviour::Fails] {
        let app = app_with(behaviour, LangfuseSettings::default()).await;
        app.save_fake_langfuse().await;
        app.choose(json!({ "provider": "anthropic", "apiKey": "key-a" }))
            .await;

        for _ in 0..2 {
            let asked = std::time::Instant::now();
            let (status, answer) = app.ask("prSummary", "Summarise this").await;
            assert_eq!(status, StatusCode::OK, "{answer}");
            assert_eq!(answer["content"], "From Claude");
            assert!(
                asked.elapsed() < Duration::from_secs(2),
                "{:?}",
                asked.elapsed()
            );
            let (status, _) = app
                .send(
                    Method::POST,
                    "/api/chat/chat/messages/stream",
                    Some(json!({ "content": "Is there a Rust parser?" })),
                )
                .await;
            assert_eq!(status, StatusCode::OK);
            assert!(
                asked.elapsed() < Duration::from_secs(2),
                "{:?}",
                asked.elapsed()
            );
        }
        assert_eq!(app.received(4).await.len(), 4, "every call was sent");
    }
}

#[tokio::test]
async fn keys_tokens_and_session_cookies_never_appear_in_traces() {
    let app = app().await;
    app.save_fake_langfuse().await;
    let session = app.cookie.split_once('=').unwrap().1.to_owned();

    // A provider that repeats the key in its refusal.
    app.choose(
        json!({ "provider": "openai-compat", "apiKey": "sk-provider-secret",
                       "endpointUrl": "https://fails.example/v1" }),
    )
    .await;
    let (status, answer) = app.ask("prSummary", "Summarise this").await;
    assert_eq!(status, StatusCode::BAD_GATEWAY, "{answer}");
    app.choose(json!({ "provider": "anthropic", "apiKey": "sk-ant-secret" }))
        .await;
    app.ask("prSummary", "Summarise this").await;
    app.send(
        Method::POST,
        "/api/chat/chat/messages/stream",
        Some(json!({ "content": "Is there a Rust parser?" })),
    )
    .await;

    let exports = app.received(3).await;
    let refused = spans(&exports[0])
        .into_iter()
        .chain(spans(&exports[1]))
        .chain(spans(&exports[2]))
        .find(|span| span.name == "OpenAI.chat")
        .unwrap();
    assert_eq!(refused.text("langfuse.observation.level"), "ERROR");
    assert_eq!(
        refused.text("langfuse.observation.status_message"),
        "The AI provider answered 401: Invalid API key: Bearer [redacted]"
    );
    for export in &exports {
        for secret in [
            "sk-provider-secret",
            "sk-ant-secret",
            "sk-lf-1",
            GITHUB_TOKEN,
            session.as_str(),
        ] {
            assert!(!export.body.contains(secret), "{secret} in {}", export.body);
        }
    }
}
