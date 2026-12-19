//! AI settings and single answers in what the contract suite can't set up: remote mode,
//! default keys at addresses a user typed, every API-key provider, and providers that
//! time out or fail. A fake server on this computer stands in for the providers.

use std::{
    fs,
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{
    Json, Router,
    body::{Body, to_bytes},
    extract::{Path, State},
    http::{HeaderMap, Method, Request, StatusCode},
    routing::post,
};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, DefaultKeys, DeploymentMode, FieldKey, INVALID_ENDPOINT,
    MasterKey,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::{Value, json};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tower::ServiceExt;

/// What the fake provider received: the address, without the fake's own, and the key.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Received {
    address: String,
    key: String,
}

#[derive(Clone, Default)]
struct Provider(Arc<Mutex<Vec<Received>>>);

impl Provider {
    fn received(&self) -> Vec<Received> {
        self.0.lock().unwrap().clone()
    }
}

/// Answers as Anthropic at its address, never at `slow.example`, with the status in the
/// path at `fails.example/<status>`, and as an OpenAI-compatible API everywhere else.
async fn answer(
    State(provider): State<Provider>,
    Path(address): Path<String>,
    headers: HeaderMap,
) -> (StatusCode, Json<Value>) {
    let header = |name: &str| {
        headers
            .get(name)
            .map(|value| value.to_str().unwrap().to_owned())
    };
    let key = header("x-api-key")
        .or_else(|| header("authorization"))
        .unwrap_or_default();
    provider.0.lock().unwrap().push(Received {
        address: address.clone(),
        key,
    });
    if address.starts_with("slow.example/") {
        tokio::time::sleep(Duration::from_secs(10)).await;
    }
    if let Some(status) = address.strip_prefix("fails.example/") {
        let status = status.split('/').next().unwrap().parse().unwrap();
        let body = json!({ "error": { "message": "Invalid API key" } });
        return (StatusCode::from_u16(status).unwrap(), Json(body));
    }
    if address == "api.anthropic.com/v1/messages" {
        let body = json!({
            "model": "claude-sonnet-4-20250514",
            "content": [{ "type": "text", "text": "From Claude" }],
            "usage": { "input_tokens": 3, "output_tokens": 4 },
        });
        return (StatusCode::OK, Json(body));
    }
    let body = json!({
        "model": "a-model",
        "choices": [{ "message": { "role": "assistant", "content": "From OpenAI" } }],
        "usage": { "prompt_tokens": 5, "completion_tokens": 6 },
    });
    (StatusCode::OK, Json(body))
}

struct App {
    router: Router,
    provider: Provider,
    cookie: String,
    folder: TempDir,
}

/// The API, for a signed-in user, with AI set up as `config` says.
async fn app(mode: DeploymentMode, default_keys: &[(&str, &str)], time_limit: Duration) -> App {
    let provider = Provider::default();
    let fake = Router::new()
        .route("/{*address}", post(answer))
        .with_state(provider.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let upstream = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    tokio::spawn(async move { axum::serve(listener, fake).await });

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
    sql(&folder, "INSERT INTO User (id) VALUES ('ada')").await;
    let (token, _) = database.start_session("ada").await.unwrap().unwrap();
    let keys: Vec<(String, String)> = default_keys
        .iter()
        .map(|(name, key)| ((*name).to_owned(), (*key).to_owned()))
        .collect();
    let ai = Ai::new(
        database.clone(),
        FieldKey::new(&MasterKey::generate()),
        AiConfig {
            mode,
            default_keys: DefaultKeys::read(|name| {
                keys.iter()
                    .find(|(variable, _)| variable == name)
                    .map(|(_, key)| key.clone())
            }),
            upstream: Some(upstream.parse().unwrap()),
            time_limit: Some(time_limit),
            search_address: None,
            ..AiConfig::default()
        },
    );
    App {
        router: repovault_server::router(
            database.clone(),
            ai,
            Ui::open(&ui).unwrap(),
            Build::Web,
            None,
            None,
            repovault_core::github::GitHub::new(None),
            repovault_core::security::Scans::start(
                database,
                repovault_core::github::GitHub::new(None),
            )
            .await
            .unwrap(),
        ),
        provider,
        cookie: format!("{SESSION_COOKIE}={}", token.expose()),
        folder,
    }
}

async fn local() -> App {
    app(DeploymentMode::Local, &[], Duration::from_secs(5)).await
}

async fn sql(folder: &TempDir, statement: &str) {
    let file = folder.path().join("data").join("dev.db");
    let mut db = SqliteConnection::connect_with(&SqliteConnectOptions::new().filename(file))
        .await
        .unwrap();
    sqlx::raw_sql(sqlx::AssertSqlSafe(statement.to_owned()))
        .execute(&mut db)
        .await
        .unwrap();
    db.close().await.unwrap();
}

impl App {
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

    async fn save(&self, settings: Value) -> (StatusCode, Value) {
        self.send(Method::PUT, "/api/settings/ai", Some(settings))
            .await
    }

    async fn settings(&self) -> Value {
        self.send(Method::GET, "/api/settings/ai", None).await.1
    }

    async fn ask(&self) -> (StatusCode, Value) {
        let question = json!({
            "feature": "prSummary",
            "messages": [{ "role": "user", "content": "Hello" }],
        });
        self.send(Method::POST, "/api/ai/chat", Some(question))
            .await
    }

    async fn recorded_calls(&self) -> Vec<String> {
        let usage = self
            .send(Method::GET, "/api/settings/ai/usage", None)
            .await
            .1;
        usage["records"]
            .as_array()
            .unwrap()
            .iter()
            .map(|record| format!("{} {}", record["provider"], record["model"]))
            .collect()
    }
}

fn received(address: &str, key: &str) -> Received {
    Received {
        address: address.to_owned(),
        key: key.to_owned(),
    }
}

#[tokio::test]
async fn each_api_key_provider_answers_once_with_the_users_key_and_the_call_is_recorded() {
    let app = local().await;
    let providers = [
        (
            json!({ "provider": "anthropic", "apiKey": "key-a" }),
            received("api.anthropic.com/v1/messages", "key-a"),
        ),
        (
            json!({ "provider": "openai-compat", "apiKey": "key-o" }),
            received("api.openai.com/v1/chat/completions", "Bearer key-o"),
        ),
        (
            json!({ "provider": "openai-compat", "endpointUrl": "https://llm.example.com/v1/" }),
            received("llm.example.com/v1/chat/completions", "Bearer key-o"),
        ),
        (
            json!({ "provider": "openrouter", "apiKey": "key-r",
                    "endpointUrl": "https://openrouter.ai/api/v1" }),
            received("openrouter.ai/api/v1/chat/completions", "Bearer key-r"),
        ),
        (
            json!({ "provider": "local", "apiKey": "", "endpointUrl": "http://localhost:11434/v1" }),
            received("localhost:11434/v1/chat/completions", "Bearer ollama"),
        ),
        (
            json!({ "provider": "gemini", "apiKey": "key-g", "endpointUrl": "" }),
            received(
                "generativelanguage.googleapis.com/v1beta/openai/chat/completions",
                "Bearer key-g",
            ),
        ),
    ];
    for (settings, expected) in providers {
        assert_eq!(
            app.save(settings.clone()).await.0,
            StatusCode::OK,
            "{settings}"
        );
        let (status, answer) = app.ask().await;
        assert_eq!(status, StatusCode::OK, "{settings}: {answer}");
        assert_eq!(app.provider.received().last(), Some(&expected));
    }
    assert_eq!(app.provider.received().len(), 6, "no retries");
    assert_eq!(
        app.recorded_calls().await,
        [
            r#""gemini" "a-model""#,
            r#""local" "a-model""#,
            r#""openrouter" "a-model""#,
            r#""openai-compat" "a-model""#,
            r#""openai-compat" "a-model""#,
            r#""anthropic" "claude-sonnet-4-20250514""#,
        ]
    );
}

#[tokio::test]
async fn a_provider_that_takes_too_long_gets_a_typed_timeout() {
    let app = app(DeploymentMode::Local, &[], Duration::from_millis(300)).await;
    app.save(json!({ "provider": "openai-compat", "apiKey": "k",
                     "endpointUrl": "https://slow.example/v1" }))
        .await;

    let (status, answer) = app.ask().await;

    assert_eq!(status, StatusCode::GATEWAY_TIMEOUT, "{answer}");
    assert_eq!(answer["error"], "The AI provider didn't answer in time.");
    assert_eq!(app.provider.received().len(), 1, "no retries");
    assert!(app.recorded_calls().await.is_empty());
}

#[tokio::test]
async fn a_provider_that_refuses_gets_a_bad_gateway_with_its_message() {
    let app = local().await;
    app.save(json!({ "provider": "openai-compat", "apiKey": "k",
                     "endpointUrl": "https://fails.example/401" }))
        .await;

    let (status, answer) = app.ask().await;

    assert_eq!(status, StatusCode::BAD_GATEWAY);
    assert_eq!(
        answer["error"],
        "The AI provider answered 401: Invalid API key"
    );
}

#[tokio::test]
async fn a_default_key_serves_its_providers_own_address_only() {
    let app = app(
        DeploymentMode::Local,
        &[("OPENAI_API_KEY", "server-key")],
        Duration::from_secs(5),
    )
    .await;
    app.save(json!({ "provider": "openai-compat", "endpointUrl": "https://elsewhere.example/v1" }))
        .await;
    let settings = app.settings().await;
    assert_eq!(settings["isConfigured"], false);
    assert_eq!(settings["hasDefaultKey"], false);
    assert_eq!(app.ask().await.0, StatusCode::BAD_REQUEST);
    assert!(app.provider.received().is_empty());

    app.save(json!({ "endpointUrl": "" })).await;
    let settings = app.settings().await;
    assert_eq!(settings["isConfigured"], true);
    assert_eq!(settings["hasDefaultKey"], true);
    assert_eq!(settings["hasApiKey"], false);
    assert_eq!(app.ask().await.0, StatusCode::OK);
    assert_eq!(
        app.provider.received(),
        [received(
            "api.openai.com/v1/chat/completions",
            "Bearer server-key"
        )]
    );
}

#[tokio::test]
async fn the_gemini_cli_variable_serves_as_the_default_gemini_key() {
    let app = app(
        DeploymentMode::Local,
        &[("GOOGLE_GENERATIVE_AI_API_KEY", "google-key")],
        Duration::from_secs(5),
    )
    .await;
    app.save(json!({ "provider": "gemini" })).await;
    assert_eq!(app.ask().await.0, StatusCode::OK);
    assert_eq!(app.provider.received()[0].key, "Bearer google-key");
}

#[tokio::test]
async fn custom_addresses_are_limited_as_before() {
    let local = local().await;
    let remote = app(DeploymentMode::Remote, &[], Duration::from_secs(5)).await;
    for (address, in_local, in_remote) in [
        ("https://llm.example.com/v1", true, true),
        ("http://localhost:11434/v1", true, true),
        ("http://127.0.0.1:1234/v1", true, true),
        ("https://10.0.0.5/v1", true, false),
        ("https://172.16.0.1/v1", true, false),
        ("https://192.168.1.2/v1", true, false),
        ("https://169.254.169.254/latest", true, false),
        ("https://127.0.0.1/v1", true, false),
        ("https://localhost/v1", true, false),
        ("https://[::1]/v1", true, false),
        ("http://llm.example.com/v1", false, false),
        ("http://10.0.0.5/v1", false, false),
        ("ftp://llm.example.com", false, false),
        ("not an address", false, false),
    ] {
        for (app, allowed) in [(&local, in_local), (&remote, in_remote)] {
            let (status, answer) = app.save(json!({ "endpointUrl": address })).await;
            if allowed {
                assert_eq!(status, StatusCode::OK, "{address}");
            } else {
                assert_eq!(status, StatusCode::BAD_REQUEST, "{address}");
                assert_eq!(answer["error"], INVALID_ENDPOINT, "{address}");
            }
        }
    }
}

#[tokio::test]
async fn remote_mode_offers_no_cli_provider_and_refuses_a_private_address_saved_earlier() {
    let app = app(DeploymentMode::Remote, &[], Duration::from_secs(5)).await;
    let offered: Vec<String> = app.settings().await["availableProviders"]
        .as_array()
        .unwrap()
        .iter()
        .map(|provider| provider["id"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(
        offered,
        [
            "none",
            "anthropic",
            "openai-compat",
            "openrouter",
            "local",
            "gemini"
        ]
    );
    for provider in ["claude-cli", "codex-cli", "github-copilot", "gemini-cli"] {
        let (status, _) = app.save(json!({ "provider": provider })).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{provider}");
    }

    // Saved while the server was in local mode.
    sql(
        &app.folder,
        "INSERT INTO ai_settings (user_id, provider, endpoint_url, updated_at)
         VALUES ('ada', 'local', 'https://10.0.0.5/v1', '2026-01-01T00:00:00.000+00:00')",
    )
    .await;
    let (status, answer) = app.ask().await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(answer["error"], INVALID_ENDPOINT);

    sql(
        &app.folder,
        "UPDATE ai_settings SET provider = 'claude-cli'",
    )
    .await;
    assert_eq!(app.settings().await["isConfigured"], false);
    assert_eq!(app.ask().await.0, StatusCode::BAD_REQUEST);
    assert!(app.provider.received().is_empty());
}

#[tokio::test]
async fn a_cli_provider_cant_be_chosen_while_it_cant_answer() {
    // On the web with nobody on the allowlist, the programs are off.
    let app = local().await;
    let (status, answer) = app.save(json!({ "provider": "claude-cli" })).await;

    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert!(
        answer["error"]
            .as_str()
            .unwrap()
            .contains("AI command-line tools are off"),
        "{answer}"
    );
}

#[tokio::test]
async fn the_key_is_never_sent_back() {
    let app = local().await;
    app.save(json!({ "provider": "anthropic", "apiKey": "a-secret-key" }))
        .await;
    let settings = app.settings().await;
    assert_eq!(settings["hasApiKey"], true);
    assert!(!settings.to_string().contains("a-secret-key"));
}
