//! The instance settings, as the Settings → Instance page reads and saves them.

use std::fs;

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Method, Request, StatusCode},
};
use repovault_core::{
    Ai, AiConfig, Allowlist, DataDir, Database, FieldKey, InstanceSetting, MasterKey,
    github::GitHub, security::Scans,
};
use repovault_server::{
    Build, DESKTOP_ORIGIN, Environment, GitHubCredentials, GitHubSignIn, Instance, SignIn, Ui,
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tower::ServiceExt;

const MASTER_KEY: &str = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"; // gitleaks:allow
const ORIGIN: &str = "http://localhost:6809";
const PATH: &str = "/api/settings/instance";

struct App {
    router: Router,
    database: Database,
    folder: TempDir,
}

/// A web server whose allowlist holds `allowlist`, with Ada (GitHub ID 101) and Bob (102)
/// each signed in, with the session tokens `ada` and `bob`, whatever the list says.
async fn app(allowlist: &str) -> App {
    app_with(allowlist, Environment::default(), true).await
}

async fn app_with(allowlist: &str, environment: Environment, loopback: bool) -> App {
    app_for(Build::Web, allowlist, environment, loopback).await
}

async fn app_for(build: Build, allowlist: &str, environment: Environment, loopback: bool) -> App {
    let folder = tempfile::tempdir().unwrap();
    let ui = folder.path().join("ui");
    fs::create_dir_all(&ui).unwrap();
    fs::write(ui.join("index.html"), "<title>RepoVault</title>").unwrap();
    let database = Database::open(
        DataDir::open(&folder.path().join("data")).unwrap(),
        repovault_core::FieldKey::new(&repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap()),
    )
    .await
    .unwrap();
    sqlx::raw_sql(r#"INSERT INTO "User" (id, name, githubId) VALUES ('ada', 'Ada', '101'), ('bob', 'Bob', '102')"#)
        .execute(&mut connect(folder.path()).await)
        .await
        .unwrap();
    database
        .replace_allowlist(&Allowlist::parse(allowlist).unwrap())
        .await
        .unwrap();
    // After the list, so that both are still signed in, as if the list had just changed
    // without ending a session.
    sqlx::raw_sql(sqlx::AssertSqlSafe(format!(
        r#"INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at) VALUES
               ('{}', 'ada', '2999-01-01T00:00:00.000+00:00', '2999-01-01T00:00:00.000+00:00'),
               ('{}', 'bob', '2999-01-01T00:00:00.000+00:00', '2999-01-01T00:00:00.000+00:00');"#,
        hash("ada"),
        hash("bob")
    )))
    .execute(&mut connect(folder.path()).await)
    .await
    .unwrap();
    let master_key = MasterKey::parse(MASTER_KEY).unwrap();
    let sign_in = SignIn::new(
        GitHubSignIn {
            github: GitHubCredentials {
                client_id: "client-id".to_owned(),
                client_secret: "client-password".to_owned().into(),
                upstream: None,
            },
            public_url: ORIGIN.parse().unwrap(),
        },
        &master_key,
    );
    let instance = Instance {
        field_key: FieldKey::new(&master_key),
        environment,
        empty_allowlist_allowed: loopback,
    };
    App {
        router: repovault_server::router(
            database.clone(),
            Ai::new(
                database.clone(),
                FieldKey::new(&master_key),
                AiConfig::default(),
            ),
            Ui::open(&ui).unwrap(),
            build,
            (build == Build::Web).then(|| sign_in.into()),
            Some(instance),
            GitHub::new(None),
            Scans::start(database.clone(), GitHub::new(None))
                .await
                .unwrap(),
        ),
        database,
        folder,
    }
}

async fn connect(folder: &std::path::Path) -> SqliteConnection {
    let options = SqliteConnectOptions::new().filename(folder.join("data/dev.db"));
    SqliteConnection::connect_with(&options).await.unwrap()
}

fn hash(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

/// Where a request comes from: a browser on the web server, or the desktop window, which
/// sends through its own scheme from its own origin.
#[derive(Clone, Copy)]
enum Target {
    Web,
    Desktop,
}

impl App {
    async fn send(
        &self,
        method: Method,
        who: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        self.send_to(Target::Web, method, who, body).await
    }

    async fn send_to(
        &self,
        target: Target,
        method: Method,
        who: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let (uri, origin) = match target {
            Target::Web => (PATH.to_owned(), ORIGIN),
            Target::Desktop => (format!("app://localhost{PATH}"), DESKTOP_ORIGIN),
        };
        let mut request = Request::builder()
            .method(method)
            .uri(uri)
            .header("origin", origin);
        if let Some(who) = who {
            request = request.header("cookie", format!("repovault_session={who}"));
        }
        let body = match body {
            Some(body) => {
                request = request.header("content-type", "application/json");
                Body::from(body.to_string())
            }
            None => Body::empty(),
        };
        let response = self
            .router
            .clone()
            .oneshot(request.body(body).unwrap())
            .await
            .unwrap();
        let status = response.status();
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        let body = serde_json::from_slice(&bytes)
            .unwrap_or_else(|_| Value::String(String::from_utf8_lossy(&bytes).into_owned()));
        (status, body)
    }

    async fn get(&self, who: &str) -> Value {
        let (status, body) = self.send(Method::GET, Some(who), None).await;
        assert_eq!(status, StatusCode::OK, "{body}");
        body
    }

    async fn patch(&self, who: &str, change: Value) -> (StatusCode, Value) {
        self.send(Method::PATCH, Some(who), Some(change)).await
    }
}

#[tokio::test]
async fn the_only_person_on_the_allowlist_may_edit_settings_that_are_not_set_yet() {
    let app = app("101").await;
    let unset = json!({ "value": null, "setByEnvironment": false });
    assert_eq!(
        app.get("ada").await,
        json!({
            "editable": true,
            "readOnly": null,
            "searxngUrl": unset,
            "claudePath": unset,
            "codexPath": unset,
            "ghPath": unset,
            "langfuseBaseUrl": unset,
            "langfusePublicKey": unset,
            "langfuseSecretKey": { "isSet": false, "setByEnvironment": false },
            "allowlist": { "entries": ["101"], "setByEnvironment": false },
        })
    );
}

#[tokio::test]
async fn with_several_people_on_the_allowlist_nobody_may_edit_and_the_page_says_why() {
    let app = app("101, 102").await;
    let settings = app.get("bob").await;
    assert_eq!(settings["editable"], json!(false));
    assert_eq!(settings["readOnly"]["reason"], json!("several_people"));
    assert!(
        settings["readOnly"]["message"]
            .as_str()
            .unwrap()
            .contains("exactly one person"),
        "{settings}"
    );
    assert_eq!(settings["allowlist"]["entries"], json!(["101", "102"]));
}

#[tokio::test]
async fn with_several_people_on_the_allowlist_a_change_is_refused_and_nothing_is_saved() {
    let app = app("101, 102").await;
    let (status, body) = app
        .patch("ada", json!({ "searxngUrl": "http://localhost:8888" }))
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{body}");
    assert_eq!(body["code"], json!("read_only"));
    assert_eq!(app.get("ada").await["searxngUrl"]["value"], json!(null));
}

impl App {
    /// The rows of `instance_setting`, as they are stored.
    async fn stored(&self) -> Vec<(String, String)> {
        sqlx::query_as("SELECT name, value FROM instance_setting ORDER BY name")
            .fetch_all(&mut connect(self.folder.path()).await)
            .await
            .unwrap()
    }

    async fn sessions(&self) -> Vec<String> {
        sqlx::query_scalar("SELECT user_id FROM auth_session ORDER BY user_id")
            .fetch_all(&mut connect(self.folder.path()).await)
            .await
            .unwrap()
    }
}

/// A file that stands for a program.
fn program(app: &App, name: &str) -> String {
    let path = app.folder.path().join(name);
    fs::write(&path, "").unwrap();
    path.to_str().unwrap().to_owned()
}

#[tokio::test]
async fn the_only_person_on_the_allowlist_saves_settings_and_reads_them_back() {
    let app = app("101").await;
    let claude = program(&app, "claude");
    let (status, saved) = app
        .patch(
            "ada",
            json!({
                "searxngUrl": " http://localhost:8888 ",
                "claudePath": claude,
                "langfuseBaseUrl": "https://cloud.langfuse.com",
                "langfusePublicKey": "pk-lf-1",
            }),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved, app.get("ada").await);
    assert_eq!(
        saved["searxngUrl"],
        json!({ "value": "http://localhost:8888", "setByEnvironment": false })
    );
    assert_eq!(saved["claudePath"]["value"], json!(claude));
    assert_eq!(
        saved["langfuseBaseUrl"]["value"],
        json!("https://cloud.langfuse.com")
    );
    assert_eq!(saved["langfusePublicKey"]["value"], json!("pk-lf-1"));
    assert_eq!(saved["codexPath"]["value"], json!(null));
}

#[tokio::test]
async fn the_langfuse_secret_is_saved_encrypted_and_never_sent_back() {
    let app = app("101").await;
    let (status, saved) = app
        .patch("ada", json!({ "langfuseSecretKey": "sk-lf-very-secret" }))
        .await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(
        saved["langfuseSecretKey"],
        json!({ "isSet": true, "setByEnvironment": false })
    );
    assert!(!saved.to_string().contains("sk-lf-very-secret"));
    let stored = app.stored().await;
    assert_eq!(stored.len(), 1);
    assert_eq!(stored[0].0, "langfuse_secret_key");
    assert!(!stored[0].1.contains("sk-lf-very-secret"));
    let key = FieldKey::new(&MasterKey::parse(MASTER_KEY).unwrap());
    let saved = app.database.instance_settings(&key).await.unwrap();
    assert_eq!(
        secrecy::ExposeSecret::expose_secret(&saved[&InstanceSetting::LangfuseSecretKey]),
        "sk-lf-very-secret"
    );
}

#[tokio::test]
async fn empty_text_removes_a_saved_value_and_a_setting_left_out_stays() {
    let app = app("101").await;
    app.patch(
        "ada",
        json!({ "searxngUrl": "http://localhost:8888", "langfusePublicKey": "pk-lf-1" }),
    )
    .await;
    let (status, saved) = app.patch("ada", json!({ "searxngUrl": "  " })).await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["searxngUrl"]["value"], json!(null));
    assert_eq!(saved["langfusePublicKey"]["value"], json!("pk-lf-1"));
}

#[tokio::test]
async fn signed_out_the_settings_are_neither_read_nor_changed() {
    let app = app("101").await;
    for method in [Method::GET, Method::PATCH] {
        let body = (method == Method::PATCH).then(|| json!({ "searxngUrl": "http://a.example" }));
        let (status, _) = app.send(method, None, body).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        let (status, _) = app.send(Method::GET, Some("nobody"), None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }
    assert!(app.stored().await.is_empty());
}

#[tokio::test]
async fn addresses_and_paths_are_checked_before_saving() {
    let app = app("101").await;
    let relative = "bin/claude".to_owned();
    let missing = app
        .folder
        .path()
        .join("nowhere/claude")
        .to_str()
        .unwrap()
        .to_owned();
    for (field, value) in [
        ("searxngUrl", "localhost:8888".to_owned()),
        ("searxngUrl", "ftp://localhost".to_owned()),
        ("searxngUrl", "javascript:alert(1)".to_owned()),
        (
            "langfuseBaseUrl",
            "https://user:pass@cloud.langfuse.com".to_owned(),
        ),
        ("langfuseBaseUrl", "not an address".to_owned()),
        ("claudePath", relative),
        ("codexPath", missing),
        ("ghPath", app.folder.path().to_str().unwrap().to_owned()),
        ("langfusePublicKey", "pk lf".to_owned()),
    ] {
        let (status, body) = app
            .patch("ada", json!({ "langfusePublicKey": "pk-ok", field: value }))
            .await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{field} {value}: {body}");
        assert_eq!(body["code"], json!("invalid_value"), "{body}");
        assert_eq!(body["field"], json!(field), "{body}");
        assert!(!body["error"].as_str().unwrap().is_empty());
    }
    assert!(
        app.stored().await.is_empty(),
        "nothing of a refused change is saved"
    );
}

#[tokio::test]
async fn a_body_that_is_not_a_change_is_refused() {
    let app = app("101").await;
    for body in [
        json!("searxngUrl"),
        json!({ "searxngUrl": 5 }),
        json!({ "colour": "red" }),
    ] {
        let (status, refusal) = app.patch("ada", body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{refusal}");
        assert_eq!(refusal["code"], json!("invalid_request"));
    }
}

#[tokio::test]
async fn a_change_without_the_pages_origin_is_refused() {
    let app = app("101").await;
    let request = Request::builder()
        .method(Method::PATCH)
        .uri(PATH)
        .header("cookie", "repovault_session=ada")
        .header("content-type", "application/json")
        .body(Body::from(r#"{"searxngUrl":"http://localhost:8888"}"#))
        .unwrap();
    let response = app.router.clone().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    assert!(app.stored().await.is_empty());
}

fn environment(values: &[(InstanceSetting, &str)], allowlist: bool) -> Environment {
    Environment {
        values: values
            .iter()
            .map(|(setting, value)| (*setting, (*value).to_owned().into()))
            .collect(),
        allowlist,
    }
}

#[tokio::test]
async fn an_environment_variable_wins_over_a_saved_value_and_its_setting_is_read_only() {
    let app = app_with(
        "101",
        environment(
            &[
                (InstanceSetting::SearxngUrl, "http://searxng:8080"),
                (InstanceSetting::LangfuseSecretKey, "sk-from-environment"),
            ],
            true,
        ),
        true,
    )
    .await;
    sqlx::query(
        "INSERT INTO instance_setting (name, value) VALUES ('searxng_url', 'http://saved.example')",
    )
    .execute(&mut connect(app.folder.path()).await)
    .await
    .unwrap();
    let settings = app.get("ada").await;
    assert_eq!(settings["editable"], json!(true));
    assert_eq!(
        settings["searxngUrl"],
        json!({ "value": "http://searxng:8080", "setByEnvironment": true })
    );
    assert_eq!(
        settings["langfuseSecretKey"],
        json!({ "isSet": true, "setByEnvironment": true })
    );
    assert!(!settings.to_string().contains("sk-from-environment"));
    assert_eq!(settings["allowlist"]["setByEnvironment"], json!(true));

    for (field, value) in [
        ("searxngUrl", json!("http://other.example")),
        ("langfuseSecretKey", json!("sk-other")),
        ("allowlist", json!(["101", "102"])),
    ] {
        let (status, body) = app.patch("ada", json!({ field: value })).await;
        assert_eq!(status, StatusCode::CONFLICT, "{body}");
        assert_eq!(body["code"], json!("set_by_environment"));
        assert_eq!(body["field"], json!(field));
    }
    let (status, body) = app
        .patch("ada", json!({ "langfusePublicKey": "pk-lf-1" }))
        .await;
    assert_eq!(
        status,
        StatusCode::OK,
        "other settings can still be changed: {body}"
    );
}

#[tokio::test]
async fn adding_a_person_to_the_allowlist_warns_that_the_settings_become_read_only() {
    let app = app("101").await;
    let (status, body) = app
        .patch("ada", json!({ "allowlist": ["101", "102"] }))
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "{body}");
    assert_eq!(body["code"], json!("makes_settings_read_only"));
    assert_eq!(body["field"], json!("allowlist"));
    assert_eq!(app.get("ada").await["allowlist"]["entries"], json!(["101"]));

    let (status, saved) = app
        .patch(
            "ada",
            json!({ "allowlist": ["101", "102"], "confirmed": true }),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["allowlist"]["entries"], json!(["101", "102"]));
    assert_eq!(saved["editable"], json!(false));
}

#[tokio::test]
async fn taking_yourself_off_the_allowlist_warns_first_then_ends_your_session() {
    let app = app("101").await;
    let (status, body) = app.patch("ada", json!({ "allowlist": ["grace"] })).await;
    assert_eq!(status, StatusCode::CONFLICT, "{body}");
    assert_eq!(body["code"], json!("signs_you_out"));
    assert_eq!(app.sessions().await, ["ada", "bob"]);

    let (status, _) = app
        .patch("ada", json!({ "allowlist": ["grace"], "confirmed": true }))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert!(app.sessions().await.is_empty());
}

#[tokio::test]
async fn saving_the_allowlist_ends_the_sessions_of_people_it_no_longer_lets_in() {
    let app = app("101").await;
    assert_eq!(app.sessions().await, ["ada", "bob"]);
    let (status, saved) = app.patch("ada", json!({ "allowlist": [" 101 "] })).await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["allowlist"]["entries"], json!(["101"]));
    assert_eq!(app.sessions().await, ["ada"]);
}

#[tokio::test]
async fn an_allowlist_entry_that_is_not_a_github_account_is_refused() {
    let app = app("101").await;
    for entry in ["@ada", "ada lovelace", "ada,bob", "-1"] {
        let (status, body) = app
            .patch("ada", json!({ "allowlist": ["101", entry] }))
            .await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{entry}: {body}");
        assert_eq!(body["field"], json!("allowlist"));
    }
    assert_eq!(app.get("ada").await["allowlist"]["entries"], json!(["101"]));
}

#[tokio::test]
async fn an_empty_allowlist_is_refused_when_other_computers_can_reach_the_server() {
    let app = app_with("101", Environment::default(), false).await;
    let (status, body) = app
        .patch("ada", json!({ "allowlist": [], "confirmed": true }))
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
    assert_eq!(body["code"], json!("opens_to_everyone"));
    assert_eq!(app.get("ada").await["allowlist"]["entries"], json!(["101"]));
}

#[tokio::test]
async fn with_an_empty_allowlist_the_settings_are_read_only() {
    let app = app("").await;
    let settings = app.get("ada").await;
    assert_eq!(settings["editable"], json!(false));
    assert_eq!(settings["readOnly"]["reason"], json!("everyone_allowed"));
}

#[tokio::test]
async fn someone_else_than_the_one_person_on_the_allowlist_may_not_change_them() {
    let app = app("101").await;
    let (status, _) = app
        .patch("bob", json!({ "searxngUrl": "http://a.example" }))
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert!(app.stored().await.is_empty());
}

/// A desktop app whose owner is Ada (GitHub ID 101), and whose allowlist names only Bob
/// (102), so that only `desktop_owner` can make Ada the one who may edit.
async fn desktop_owned_by_ada() -> App {
    let app = app_for(Build::Desktop, "102", Environment::default(), true).await;
    sqlx::query("INSERT INTO desktop_owner (github_id) VALUES ('101')")
        .execute(&mut connect(app.folder.path()).await)
        .await
        .unwrap();
    app
}

impl App {
    /// Sends a request as the desktop window does: through its scheme, from its origin.
    async fn send_on_desktop(
        &self,
        method: Method,
        who: &str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        self.send_to(Target::Desktop, method, Some(who), body).await
    }
}

#[tokio::test]
async fn on_desktop_the_owner_may_read_and_change_them_whatever_the_allowlist_says() {
    let app = desktop_owned_by_ada().await;
    let (status, settings) = app.send_on_desktop(Method::GET, "ada", None).await;
    assert_eq!(status, StatusCode::OK, "{settings}");
    assert_eq!(settings["editable"], json!(true));
    assert_eq!(settings["readOnly"], json!(null));

    let (status, saved) = app
        .send_on_desktop(
            Method::PATCH,
            "ada",
            Some(json!({ "searxngUrl": "http://localhost:8888" })),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["searxngUrl"]["value"], json!("http://localhost:8888"));
    assert_eq!(
        app.stored().await,
        [("searxng_url".to_owned(), "http://localhost:8888".to_owned())]
    );
}

#[tokio::test]
async fn on_desktop_anyone_but_the_owner_reads_them_only_and_is_told_why() {
    let app = desktop_owned_by_ada().await;
    let (status, settings) = app.send_on_desktop(Method::GET, "bob", None).await;
    assert_eq!(status, StatusCode::OK, "{settings}");
    assert_eq!(settings["editable"], json!(false));
    assert_eq!(settings["readOnly"]["reason"], json!("not_owner"));
    assert_eq!(
        settings["readOnly"]["message"],
        json!("Only the owner of this app can change these settings.")
    );

    let (status, refusal) = app
        .send_on_desktop(
            Method::PATCH,
            "bob",
            Some(json!({ "searxngUrl": "http://localhost:8888" })),
        )
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{refusal}");
    assert_eq!(refusal["code"], json!("read_only"));
    assert!(app.stored().await.is_empty());
}
