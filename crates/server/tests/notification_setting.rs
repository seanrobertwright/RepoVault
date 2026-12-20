//! `/api/settings/notifications`: whether the desktop app tells the user when long work
//! ends while they are in another window. Each user has their own, on until they turn it
//! off. Only the desktop app has it.

mod common;

use std::fs;

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Method, Request, StatusCode},
};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, MasterKey, github::GitHub,
    security::Scans,
};
use repovault_server::{Build, DESKTOP_ORIGIN, SESSION_COOKIE, Ui};
use serde_json::{Value, json};
use tempfile::TempDir;
use tower::ServiceExt;

const PATH: &str = "/api/settings/notifications";
const WEB_ORIGIN: &str = "http://localhost:6809";

struct App {
    router: Router,
    database: Database,
    build: Build,
    _folder: TempDir,
}

async fn app(build: Build) -> App {
    let folder = tempfile::tempdir().unwrap();
    let ui = folder.path().join("ui");
    fs::create_dir_all(&ui).unwrap();
    fs::write(ui.join("index.html"), "<title>RepoVault</title>").unwrap();
    let database = Database::open(
        DataDir::open(&folder.path().join("data")).unwrap(),
        common::field_key(),
    )
    .await
    .unwrap();
    let router = repovault_server::router(
        database.clone(),
        Ai::new(
            database.clone(),
            FieldKey::new(&MasterKey::generate()),
            AiConfig::default(),
        ),
        Ui::open(&ui).unwrap(),
        build,
        None,
        None,
        GitHub::new(None),
        Scans::start(database.clone(), GitHub::new(None))
            .await
            .unwrap(),
    );
    App {
        router,
        database,
        build,
        _folder: folder,
    }
}

impl App {
    /// Signs a user in, and returns their session cookie.
    async fn sign_in(&self, id: i64, login: &str) -> String {
        let user = GitHubUser {
            id,
            login: login.to_owned(),
            name: None,
            email: None,
            avatar_url: None,
        };
        let user_id = self
            .database
            .sign_in_with_github(&user, &format!("token-{login}").into(), "repo")
            .await
            .unwrap()
            .unwrap();
        let (session, _) = self
            .database
            .start_session(&user_id)
            .await
            .unwrap()
            .unwrap();
        format!("{SESSION_COOKIE}={}", session.expose())
    }

    /// Sends a request as the window does on desktop, or a browser on the web.
    async fn send(
        &self,
        method: Method,
        cookie: Option<&str>,
        body: Option<&str>,
    ) -> (StatusCode, Value) {
        let (uri, origin) = match self.build {
            Build::Desktop => (format!("app://localhost{PATH}"), DESKTOP_ORIGIN),
            Build::Web => (PATH.to_owned(), WEB_ORIGIN),
        };
        let mut request = Request::builder()
            .method(method)
            .uri(uri)
            .header("origin", origin)
            .header("content-type", "application/json");
        if let Some(cookie) = cookie {
            request = request.header("cookie", cookie);
        }
        let request = request
            .body(body.map_or_else(Body::empty, |body| Body::from(body.to_owned())))
            .unwrap();
        let response = self.router.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
    }
}

#[tokio::test]
async fn on_desktop_they_are_on_until_the_user_turns_them_off() {
    let app = app(Build::Desktop).await;
    let ada = app.sign_in(101, "ada").await;

    assert_eq!(
        app.send(Method::GET, Some(&ada), None).await,
        (StatusCode::OK, json!({ "enabled": true }))
    );
    assert_eq!(
        app.send(Method::PUT, Some(&ada), Some(r#"{"enabled":false}"#))
            .await,
        (StatusCode::OK, json!({ "enabled": false }))
    );
    assert_eq!(
        app.send(Method::GET, Some(&ada), None).await,
        (StatusCode::OK, json!({ "enabled": false }))
    );
    assert_eq!(
        app.send(Method::PUT, Some(&ada), Some(r#"{"enabled":true}"#))
            .await,
        (StatusCode::OK, json!({ "enabled": true }))
    );
}

#[tokio::test]
async fn each_user_has_their_own() {
    let app = app(Build::Desktop).await;
    let ada = app.sign_in(101, "ada").await;
    let bob = app.sign_in(102, "bob").await;

    app.send(Method::PUT, Some(&ada), Some(r#"{"enabled":false}"#))
        .await;

    assert_eq!(
        app.send(Method::GET, Some(&bob), None).await,
        (StatusCode::OK, json!({ "enabled": true }))
    );
}

#[tokio::test]
async fn a_change_that_isnt_on_or_off_is_refused_and_changes_nothing() {
    let app = app(Build::Desktop).await;
    let ada = app.sign_in(101, "ada").await;

    for body in [
        r#"{"enabled":"false"}"#,
        r#"{"enabled":0}"#,
        r#"{"enabled":null}"#,
        "{}",
        "[]",
        "not JSON",
    ] {
        let (status, _) = app.send(Method::PUT, Some(&ada), Some(body)).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
    }
    assert_eq!(
        app.send(Method::GET, Some(&ada), None).await,
        (StatusCode::OK, json!({ "enabled": true }))
    );
}

#[tokio::test]
async fn signed_out_it_is_refused() {
    let app = app(Build::Desktop).await;

    let (read, _) = app.send(Method::GET, None, None).await;
    let (change, _) = app
        .send(Method::PUT, None, Some(r#"{"enabled":false}"#))
        .await;

    assert_eq!(
        (read, change),
        (StatusCode::UNAUTHORIZED, StatusCode::UNAUTHORIZED)
    );
}

#[tokio::test]
async fn the_web_server_has_no_such_setting() {
    let app = app(Build::Web).await;
    let ada = app.sign_in(101, "ada").await;

    let (status, _) = app.send(Method::GET, Some(&ada), None).await;

    assert_eq!(status, StatusCode::NOT_FOUND);
}
