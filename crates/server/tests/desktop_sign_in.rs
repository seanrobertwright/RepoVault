//! Signing in to the desktop app through the system browser, against a small server that
//! stands in for GitHub, and a window that only records what the app asked of it.

use std::{
    collections::HashMap,
    fs,
    net::{Ipv4Addr, SocketAddr},
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{
    Form, Json, Router,
    body::{Body, to_bytes},
    extract::State,
    http::{HeaderMap, Method, Request, StatusCode},
    routing::{get, post},
};
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use repovault_core::{Ai, AiConfig, DataDir, Database, FieldKey, MasterKey};
use repovault_server::{Build, DesktopSignIn, DesktopWindow, GitHubCredentials, Ui};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tower::ServiceExt;
use url::Url;

/// Where the desktop app's pages are, as WebView2 names them in `Origin`.
const ORIGIN: &str = "http://app.localhost";
/// Where the window sends the app's requests.
const APP: &str = "app://localhost";

/// A database of the web version, with one user.
const WEB_TABLES: &str = include_str!("../../core/tests/fixtures/migrate-deploy.sql");
const WEB_ROWS: &str = include_str!("../../core/tests/fixtures/one-user.sql");

/// What the fake GitHub has seen and answers.
#[derive(Default)]
struct GitHub {
    /// Each code exchanged so far, with its verifier and the address it was for.
    used_codes: HashMap<String, (String, String)>,
    user: Value,
}

type Shared = Arc<Mutex<GitHub>>;

async fn exchange(
    State(github): State<Shared>,
    Form(form): Form<HashMap<String, String>>,
) -> Json<Value> {
    let mut github = github.lock().unwrap();
    let code = form["code"].clone();
    assert_eq!(form["client_id"], "desktop-client-id");
    assert_eq!(form["client_secret"], "desktop-client-secret");
    if code == "refused" || github.used_codes.contains_key(&code) {
        return Json(json!({ "error": "bad_verification_code" }));
    }
    github.used_codes.insert(
        code,
        (form["code_verifier"].clone(), form["redirect_uri"].clone()),
    );
    Json(json!({ "access_token": "gho_desktop_token", "token_type": "bearer", "scope": "repo" }))
}

async fn user(State(github): State<Shared>, headers: HeaderMap) -> (StatusCode, Json<Value>) {
    if headers["authorization"] != "Bearer gho_desktop_token" {
        return (StatusCode::UNAUTHORIZED, Json(json!({})));
    }
    (StatusCode::OK, Json(github.lock().unwrap().user.clone()))
}

/// The app's window, which only records what it was asked to do.
#[derive(Default)]
struct Window {
    opened: Mutex<Vec<Url>>,
    brought_to_front: Mutex<usize>,
    /// Whether opening the browser fails.
    no_browser: bool,
}

impl DesktopWindow for Window {
    fn open_in_browser(&self, address: &Url) -> Result<(), String> {
        if self.no_browser {
            return Err("no browser".to_owned());
        }
        self.opened.lock().unwrap().push(address.clone());
        Ok(())
    }

    fn bring_to_front(&self) {
        *self.brought_to_front.lock().unwrap() += 1;
    }
}

struct App {
    router: Router,
    github: Shared,
    window: Arc<Window>,
    upstream: Url,
    folder: TempDir,
    /// The app's database, while the app runs.
    database: Option<Database>,
}

struct Answer {
    status: StatusCode,
    headers: HeaderMap,
    body: String,
}

impl Answer {
    fn json(&self) -> Value {
        serde_json::from_str(&self.body).unwrap_or_else(|_| panic!("not JSON: {}", self.body))
    }

    fn cookie(&self, name: &str) -> Option<String> {
        self.headers
            .get_all("set-cookie")
            .iter()
            .map(|value| value.to_str().unwrap().to_owned())
            .find(|value| value.starts_with(&format!("{name}=")))
    }
}

/// What the browser saw after GitHub sent it back to the app.
struct Page {
    status: u16,
    body: String,
}

async fn app() -> App {
    app_with(|sign_in| sign_in, Window::default()).await
}

async fn app_with(change: impl FnOnce(DesktopSignIn) -> DesktopSignIn, window: Window) -> App {
    let github: Shared = Arc::new(Mutex::new(GitHub {
        user: json!({ "id": 101, "login": "ada", "name": "Ada", "email": "ada@example.com", "avatar_url": null }),
        ..GitHub::default()
    }));
    let fake = Router::new()
        .route("/github.com/login/oauth/access_token", post(exchange))
        .route("/api.github.com/user", get(user))
        .with_state(github.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let upstream: Url = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port())
        .parse()
        .unwrap();
    tokio::spawn(async move { axum::serve(listener, fake).await });

    let folder = tempfile::tempdir().unwrap();
    let app = App {
        router: Router::new(),
        github,
        window: Arc::new(window),
        upstream,
        folder,
        database: None,
    };
    let (router, database) = app.start_router(change).await;
    App {
        router,
        database: Some(database),
        ..app
    }
}

impl App {
    /// The app as it starts, on the database in its folder.
    async fn start_router(
        &self,
        change: impl FnOnce(DesktopSignIn) -> DesktopSignIn,
    ) -> (Router, Database) {
        let ui = self.folder.path().join("ui");
        fs::create_dir_all(&ui).unwrap();
        fs::write(ui.join("index.html"), "<title>RepoVault</title>").unwrap();
        let database = Database::open(
            DataDir::open(&self.folder.path().join("data")).unwrap(),
            repovault_core::FieldKey::new(
                &repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap(),
            ),
        )
        .await
        .unwrap();
        let github = GitHubCredentials {
            client_id: "desktop-client-id".to_owned(),
            client_secret: "desktop-client-secret".to_owned().into(),
            upstream: Some(self.upstream.clone()),
        };
        let sign_in = DesktopSignIn::new(Some(github), self.window.clone());
        let router = repovault_server::router(
            database.clone(),
            Ai::new(
                database.clone(),
                FieldKey::new(&MasterKey::generate()),
                AiConfig::default(),
            ),
            Ui::open(&ui).unwrap(),
            Build::Desktop,
            Some(change(sign_in).into()),
            None,
            repovault_core::github::GitHub::new(None),
            repovault_core::security::Scans::start(
                database.clone(),
                repovault_core::github::GitHub::new(None),
            )
            .await
            .unwrap(),
        );
        (router, database)
    }

    async fn send(&self, method: Method, path: &str, cookie: Option<&str>, body: Value) -> Answer {
        let mut request = Request::builder()
            .method(method)
            .uri(format!("{APP}{path}"))
            .header("origin", ORIGIN)
            .header("content-type", "application/json");
        if let Some(cookie) = cookie {
            request = request.header("cookie", cookie);
        }
        let body = if body.is_null() {
            Body::empty()
        } else {
            Body::from(body.to_string())
        };
        let response = self
            .router
            .clone()
            .oneshot(request.body(body).unwrap())
            .await
            .unwrap();
        let (parts, body) = response.into_parts();
        let body = to_bytes(body, usize::MAX).await.unwrap();
        Answer {
            status: parts.status,
            headers: parts.headers,
            body: String::from_utf8(body.to_vec()).unwrap(),
        }
    }

    /// Starts signing in, and returns the login ID and the address the browser opened.
    async fn start(&self) -> (String, Url) {
        let answer = self
            .send(Method::POST, "/api/auth/desktop/start", None, Value::Null)
            .await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        let login_id = answer.json()["loginId"].as_str().unwrap().to_owned();
        let opened = self.window.opened.lock().unwrap().last().unwrap().clone();
        (login_id, opened)
    }

    async fn status(&self, login_id: &str) -> Answer {
        let path = format!("/api/auth/desktop/status/{login_id}");
        self.send(Method::GET, &path, None, Value::Null).await
    }

    async fn complete(&self, login_id: &str, code: &str) -> Answer {
        let body = json!({ "loginId": login_id, "code": code });
        self.send(Method::POST, "/api/auth/desktop/complete", None, body)
            .await
    }

    /// Signs the current GitHub user in as far as the code, and returns the login ID and
    /// the code.
    async fn sign_in_to_code(&self) -> (String, String) {
        let (login_id, github) = self.start().await;
        // GitHub gives each sign-in its own code.
        let page = return_from_github(&github, &format!("code-{login_id}"), None).await;
        assert_eq!(page.status, 200, "{}", page.body);
        let status = self.status(&login_id).await.json();
        assert_eq!(status["status"], "ready", "{status}");
        (login_id, status["code"].as_str().unwrap().to_owned())
    }

    /// Signs the current GitHub user in, and returns the cookie the window then sends.
    async fn sign_in(&self) -> String {
        let (login_id, code) = self.sign_in_to_code().await;
        let answer = self.complete(&login_id, &code).await;
        assert_eq!(answer.status, StatusCode::NO_CONTENT, "{}", answer.body);
        let cookie = answer.cookie("repovault_session").unwrap();
        cookie.split(';').next().unwrap().to_owned()
    }

    async fn rows(&self, sql: &str) -> Vec<Vec<Option<String>>> {
        use sqlx::Row;
        let options = SqliteConnectOptions::new().filename(self.folder.path().join("data/dev.db"));
        let mut db = SqliteConnection::connect_with(&options).await.unwrap();
        let rows = sqlx::query(sqlx::AssertSqlSafe(sql.to_owned()))
            .fetch_all(&mut db)
            .await
            .unwrap();
        rows.iter()
            .map(|row| (0..row.len()).map(|index| row.get(index)).collect())
            .collect()
    }

    /// Imports a web database whose one user, Ada, has the GitHub ID 1001.
    async fn import_web_database(&self) {
        let web = tempfile::tempdir().unwrap();
        let file = web.path().join("dev.db");
        let options = SqliteConnectOptions::new()
            .filename(&file)
            .create_if_missing(true);
        let mut db = SqliteConnection::connect_with(&options).await.unwrap();
        for sql in [WEB_TABLES, WEB_ROWS] {
            sqlx::raw_sql(sqlx::AssertSqlSafe(sql))
                .execute(&mut db)
                .await
                .unwrap();
        }
        db.close().await.unwrap();
        let key = FieldKey::new(&MasterKey::generate());
        self.database
            .as_ref()
            .unwrap()
            .import_web_database(&file, None, &key)
            .await
            .unwrap();
    }

    async fn discard_import(&self) -> Answer {
        let path = "/api/auth/desktop/import/discard";
        self.send(Method::POST, path, None, Value::Null).await
    }

    async fn import_status(&self) -> Value {
        let answer = self
            .send(Method::GET, "/api/auth/desktop/import", None, Value::Null)
            .await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        answer.json()
    }

    fn set_github_user(&self, id: i64, login: &str) {
        self.github.lock().unwrap().user =
            json!({ "id": id, "login": login, "name": login, "email": null, "avatar_url": null });
    }
}

fn query(url: &Url, name: &str) -> Option<String> {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

/// The loopback address that GitHub sends the browser back to.
fn callback_address(github: &Url) -> Url {
    query(github, "redirect_uri").unwrap().parse().unwrap()
}

/// Does what GitHub does after the user agreed: sends the browser to the callback with a
/// code and the state it was given, or another state.
async fn return_from_github(github: &Url, code: &str, state: Option<&str>) -> Page {
    let mut callback = callback_address(github);
    let state = state.map_or_else(|| query(github, "state").unwrap(), str::to_owned);
    callback
        .query_pairs_mut()
        .append_pair("code", code)
        .append_pair("state", &state);
    browse(&callback).await
}

async fn browse(address: &Url) -> Page {
    let response = reqwest::get(address.as_str()).await.unwrap();
    Page {
        status: response.status().as_u16(),
        body: response.text().await.unwrap(),
    }
}

async fn listens(port: u16) -> bool {
    let address = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    tokio::net::TcpStream::connect(address).await.is_ok()
}

/// Whether the port stops listening within a few seconds.
async fn closes(port: u16) -> bool {
    for _ in 0..50 {
        if !listens(port).await {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    false
}

/// The UI shows the sign-in page when there is no session.
#[tokio::test]
async fn nobody_is_signed_in_at_first() {
    let app = app().await;
    let answer = app
        .send(Method::GET, "/api/auth/session", None, Value::Null)
        .await;
    assert_eq!(
        (answer.status, answer.body.as_str()),
        (StatusCode::OK, "null")
    );
    assert_eq!(answer.headers["content-type"], "application/json");
}

#[tokio::test]
async fn starting_opens_github_in_the_browser_and_listens_on_a_loopback_port() {
    let app = app().await;
    let (login_id, github) = app.start().await;
    assert!(login_id.len() >= 22);

    assert_eq!(
        &github[..url::Position::AfterPath],
        "https://github.com/login/oauth/authorize"
    );
    assert_eq!(
        query(&github, "client_id").as_deref(),
        Some("desktop-client-id")
    );
    assert_eq!(
        query(&github, "scope").as_deref(),
        Some("read:user user:follow repo read:discussion read:org workflow")
    );
    assert_eq!(
        query(&github, "code_challenge_method").as_deref(),
        Some("S256")
    );
    assert!(query(&github, "state").unwrap().len() >= 43);
    let callback = callback_address(&github);
    assert_eq!(callback.scheme(), "http");
    assert_eq!(callback.host_str(), Some("127.0.0.1"));
    assert_eq!(callback.path(), "/api/auth/callback/github");
    let port = callback.port().unwrap();
    assert!(listens(port).await);

    let status = app.status(&login_id).await;
    assert_eq!(status.status, StatusCode::OK);
    assert_eq!(status.json(), json!({ "status": "waiting" }));
}

#[tokio::test]
async fn after_github_the_browser_says_to_close_the_tab_and_the_window_gets_a_session_cookie() {
    let app = app().await;
    let (login_id, github) = app.start().await;
    let port = callback_address(&github).port().unwrap();

    let page = return_from_github(&github, "good", None).await;
    assert_eq!(page.status, 200);
    assert!(
        page.body.contains("You can close this tab"),
        "{}",
        page.body
    );
    assert!(closes(port).await);
    assert_eq!(*app.window.brought_to_front.lock().unwrap(), 1);

    // GitHub got the verifier whose hash it was given, for the address it sent the browser to.
    let used = app.github.lock().unwrap().used_codes["good"].clone();
    let challenge = BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(used.0.as_bytes()));
    assert_eq!(query(&github, "code_challenge"), Some(challenge));
    assert_eq!(used.1, callback_address(&github).as_str());

    let status = app.status(&login_id).await;
    assert_eq!(status.headers["cache-control"], "no-store");
    let status = status.json();
    assert_eq!(status["status"], "ready");
    let code = status["code"].as_str().unwrap();
    assert!(code.len() >= 43);
    assert!(!status.to_string().contains("gho_"));

    let answer = app.complete(&login_id, code).await;
    assert_eq!(answer.status, StatusCode::NO_CONTENT);
    assert!(!answer.body.contains("gho_"));
    let cookie = answer.cookie("repovault_session").unwrap();
    assert_eq!(
        session_attributes(&cookie),
        [
            "Path=/",
            "Max-Age=MAX_AGE",
            "HttpOnly",
            "SameSite=Lax",
            "Secure"
        ]
    );
    let cookie = cookie.split(';').next().unwrap();

    let session = app
        .send(Method::GET, "/api/auth/session", Some(cookie), Value::Null)
        .await
        .json();
    assert_eq!(session["user"]["name"], "Ada");
    assert_eq!(session["githubReauthRequired"], false);
    // The first account to sign in owns the app.
    assert_eq!(
        app.rows("SELECT github_id FROM desktop_owner").await,
        [[Some("101".to_owned())]]
    );
}

#[tokio::test]
async fn a_code_works_once() {
    let app = app().await;
    let (login_id, code) = app.sign_in_to_code().await;
    assert_eq!(
        app.complete(&login_id, &code).await.status,
        StatusCode::NO_CONTENT
    );
    let again = app.complete(&login_id, &code).await;
    assert_eq!(again.status, StatusCode::BAD_REQUEST);
    assert_eq!(again.json(), json!({ "error": "sign_in_code_invalid" }));
    assert!(again.cookie("repovault_session").is_none());
    assert_eq!(app.rows("SELECT * FROM auth_session").await.len(), 1);
}

#[tokio::test]
async fn a_code_expires_after_a_minute() {
    let app = app().await;
    let (login_id, code) = app.sign_in_to_code().await;
    let expires = app
        .rows("SELECT expires_at FROM desktop_sign_in_code")
        .await[0][0]
        .clone()
        .unwrap();
    let expires = chrono::DateTime::parse_from_rfc3339(&expires).unwrap();
    let left = expires.timestamp() - chrono::Utc::now().timestamp();
    assert!((55..=60).contains(&left), "{left}");

    app.rows(
        "UPDATE desktop_sign_in_code SET expires_at = '2020-01-01T00:00:00.000+00:00' \
         RETURNING code_hash",
    )
    .await;
    let answer = app.complete(&login_id, &code).await;
    assert_eq!(answer.status, StatusCode::BAD_REQUEST);
    assert_eq!(answer.json(), json!({ "error": "sign_in_code_invalid" }));
    assert!(app.rows("SELECT * FROM auth_session").await.is_empty());
}

#[tokio::test]
async fn a_code_works_only_for_its_own_sign_in() {
    let app = app().await;
    let (login_id, code) = app.sign_in_to_code().await;
    for (other_login, other_code) in [
        ("another-login", code.as_str()),
        (login_id.as_str(), "another-code"),
        (login_id.as_str(), ""),
    ] {
        let answer = app.complete(other_login, other_code).await;
        assert_eq!(answer.status, StatusCode::BAD_REQUEST, "{other_login}");
        assert!(answer.cookie("repovault_session").is_none());
    }
    // A later sign-in's code replaces it.
    let (later, later_code) = app.sign_in_to_code().await;
    assert_eq!(
        app.complete(&login_id, &code).await.status,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        app.complete(&later, &later_code).await.status,
        StatusCode::NO_CONTENT
    );
}

#[tokio::test]
async fn completing_needs_a_login_id_and_a_code() {
    let app = app().await;
    for body in [json!({}), json!({ "loginId": "a" }), json!("text")] {
        let answer = app
            .send(Method::POST, "/api/auth/desktop/complete", None, body)
            .await;
        assert_eq!(answer.status, StatusCode::BAD_REQUEST);
        assert_eq!(answer.json(), json!({ "error": "Bad request" }));
    }
}

#[tokio::test]
async fn a_wrong_state_ends_the_sign_in_without_signing_anyone_in() {
    let app = app().await;
    let (login_id, github) = app.start().await;
    let port = callback_address(&github).port().unwrap();

    let page = return_from_github(&github, "good", Some("another-state")).await;
    assert!(!page.body.contains("You're signed in"), "{}", page.body);
    assert!(page.body.contains("You can close this tab"));
    assert_eq!(
        app.status(&login_id).await.json(),
        json!({ "status": "failed", "error": "state_mismatch" })
    );
    assert!(closes(port).await);
    // GitHub wasn't asked for a token.
    assert!(app.github.lock().unwrap().used_codes.is_empty());
    assert!(app.rows("SELECT * FROM User").await.is_empty());
    assert!(
        app.rows("SELECT * FROM desktop_sign_in_code")
            .await
            .is_empty()
    );
}

#[tokio::test]
async fn failures_at_github_end_the_sign_in_with_a_code() {
    let app = app().await;
    let (login_id, github) = app.start().await;
    return_from_github(&github, "refused", None).await;
    assert_eq!(
        app.status(&login_id).await.json(),
        json!({ "status": "failed", "error": "github_failed" })
    );

    let (login_id, github) = app.start().await;
    let mut declined = callback_address(&github);
    declined
        .query_pairs_mut()
        .append_pair("error", "access_denied")
        .append_pair("state", &query(&github, "state").unwrap());
    browse(&declined).await;
    assert_eq!(
        app.status(&login_id).await.json(),
        json!({ "status": "failed", "error": "github_declined" })
    );
}

#[tokio::test]
async fn a_second_account_is_refused() {
    let app = app().await;
    app.sign_in().await;

    app.set_github_user(202, "grace");
    let (login_id, github) = app.start().await;
    let page = return_from_github(&github, "second", None).await;
    assert!(!page.body.contains("You're signed in"), "{}", page.body);
    assert_eq!(
        app.status(&login_id).await.json(),
        json!({ "status": "failed", "error": "not_owner" })
    );
    assert_eq!(
        app.rows("SELECT githubId FROM User").await,
        [[Some("101".to_owned())]]
    );
    assert!(
        app.rows("SELECT * FROM desktop_sign_in_code")
            .await
            .is_empty()
    );

    // The owner still can.
    app.set_github_user(101, "ada");
    app.sign_in().await;
}

#[tokio::test]
async fn only_one_sign_in_runs_at_a_time() {
    let app = app().await;
    let (first, first_github) = app.start().await;
    let first_port = callback_address(&first_github).port().unwrap();
    let (second, second_github) = app.start().await;
    let second_port = callback_address(&second_github).port().unwrap();

    assert!(closes(first_port).await);
    assert!(listens(second_port).await);
    assert_eq!(app.status(&first).await.status, StatusCode::NOT_FOUND);
    assert_eq!(
        app.status(&second).await.json(),
        json!({ "status": "waiting" })
    );
    // The second one's state doesn't work for the first one's port, which is closed anyway,
    // and the second one goes on.
    return_from_github(&second_github, "good", None).await;
    assert_eq!(app.status(&second).await.json()["status"], "ready");
}

#[tokio::test]
async fn the_port_closes_and_the_sign_in_fails_when_github_takes_too_long() {
    let app = app_with(
        |sign_in| sign_in.with_time_limit(Duration::from_millis(300)),
        Window::default(),
    )
    .await;
    let (login_id, github) = app.start().await;
    let port = callback_address(&github).port().unwrap();
    assert!(closes(port).await);
    assert_eq!(
        app.status(&login_id).await.json(),
        json!({ "status": "failed", "error": "sign_in_expired" })
    );
}

#[tokio::test]
async fn the_five_minutes_are_the_limit() {
    assert_eq!(repovault_server::TIME_LIMIT, Duration::from_secs(5 * 60));
}

#[tokio::test]
async fn a_port_that_can_not_be_opened_is_an_error() {
    let taken = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = taken.local_addr().unwrap().port();
    let app = app_with(|sign_in| sign_in.on_port(port), Window::default()).await;
    let answer = app
        .send(Method::POST, "/api/auth/desktop/start", None, Value::Null)
        .await;
    assert_eq!(answer.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(answer.json(), json!({ "error": "port_unavailable" }));
    assert!(app.window.opened.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_browser_that_can_not_be_opened_is_an_error() {
    let app = app_with(
        |sign_in| sign_in,
        Window {
            no_browser: true,
            ..Window::default()
        },
    )
    .await;
    let answer = app
        .send(Method::POST, "/api/auth/desktop/start", None, Value::Null)
        .await;
    assert_eq!(answer.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(answer.json(), json!({ "error": "browser_unavailable" }));
}

#[tokio::test]
async fn the_session_survives_a_restart() {
    let mut app = app().await;
    let cookie = app.sign_in().await;
    // The window keeps a cookie with a Max-Age, and the app starts again on its database.
    app.router = Router::new();
    app.database = None;
    let (router, database) = app.start_router(|sign_in| sign_in).await;
    (app.router, app.database) = (router, Some(database));
    let session = app
        .send(Method::GET, "/api/auth/session", Some(&cookie), Value::Null)
        .await
        .json();
    assert_eq!(session["user"]["name"], "Ada");
}

#[tokio::test]
async fn signing_out_ends_the_session() {
    let app = app().await;
    let cookie = app.sign_in().await;
    let answer = app
        .send(
            Method::POST,
            "/api/auth/signout",
            Some(&cookie),
            Value::Null,
        )
        .await;
    assert_eq!(answer.status, StatusCode::NO_CONTENT);
    let session = app
        .send(Method::GET, "/api/auth/session", Some(&cookie), Value::Null)
        .await;
    assert_eq!(session.body, "null");
}

#[tokio::test]
async fn requests_need_the_apps_own_origin() {
    let app = app().await;
    for origin in [
        None,
        Some("null"),
        Some("https://evil.example"),
        Some("app://localhost"),
    ] {
        let mut request = Request::builder()
            .method(Method::POST)
            .uri(format!("{APP}/api/auth/desktop/start"));
        if let Some(origin) = origin {
            request = request.header("origin", origin);
        }
        let response = app
            .router
            .clone()
            .oneshot(request.body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::FORBIDDEN, "{origin:?}");
    }
    assert!(app.window.opened.lock().unwrap().is_empty());
    // The app's own pages are let through.
    app.start().await;
}

#[tokio::test]
async fn a_build_without_a_github_app_says_so() {
    let app = app_with(
        |_| DesktopSignIn::new(None, Arc::new(Window::default())),
        Window::default(),
    )
    .await;
    let answer = app
        .send(Method::POST, "/api/auth/desktop/start", None, Value::Null)
        .await;
    assert_eq!(answer.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(answer.json(), json!({ "error": "github_app_missing" }));
    // Nobody is signed in, and the UI can still say so.
    let session = app
        .send(Method::GET, "/api/auth/session", None, Value::Null)
        .await;
    assert_eq!(session.body, "null");
}

/// A session cookie's attributes, with `Max-Age` shown as `MAX_AGE`.
///
/// The server counts `Max-Age` down from the session's expiry, so a second can tick
/// over between making the session and setting the cookie. The value must be the
/// 30 days of a session, or at most a few seconds less.
fn session_attributes(cookie: &str) -> Vec<String> {
    cookie
        .split("; ")
        .skip(1)
        .map(|attribute| match attribute.strip_prefix("Max-Age=") {
            Some(seconds) => {
                let seconds: i64 = seconds.parse().unwrap();
                assert!(
                    (30 * 24 * 60 * 60 - 5..=30 * 24 * 60 * 60).contains(&seconds),
                    "Max-Age={seconds} isn't 30 days"
                );
                "Max-Age=MAX_AGE".to_owned()
            }
            None => attribute.to_owned(),
        })
        .collect()
}

#[tokio::test]
async fn the_import_is_offered_only_while_the_app_has_no_owner() {
    let app = app().await;
    assert_eq!(
        app.import_status().await,
        json!({ "offered": true, "imported": null })
    );

    app.sign_in().await;

    assert_eq!(
        app.import_status().await,
        json!({ "offered": false, "imported": null })
    );
}

#[tokio::test]
async fn after_an_import_only_its_github_account_signs_in_and_owns_the_data() {
    let app = app().await;
    app.import_web_database().await;
    assert_eq!(
        app.import_status().await,
        json!({ "offered": true, "imported": { "name": "Ada" } })
    );

    app.set_github_user(2002, "grace");
    let (login_id, github) = app.start().await;
    let page = return_from_github(&github, "grace", None).await;
    assert!(!page.body.contains("You're signed in"), "{}", page.body);
    assert_eq!(
        app.status(&login_id).await.json(),
        json!({ "status": "failed", "error": "not_imported_account" })
    );

    app.set_github_user(1001, "ada");
    let cookie = app.sign_in().await;
    let session = app
        .send(Method::GET, "/api/auth/session", Some(&cookie), Value::Null)
        .await
        .json();
    assert_eq!(session["user"]["id"], "ada");
    assert_eq!(
        app.import_status().await,
        json!({ "offered": false, "imported": null })
    );
}

#[tokio::test]
async fn another_account_can_discard_the_import_and_start_fresh() {
    let app = app().await;
    assert_eq!(app.discard_import().await.status, StatusCode::CONFLICT);
    app.import_web_database().await;

    assert_eq!(app.discard_import().await.status, StatusCode::NO_CONTENT);

    assert_eq!(
        app.import_status().await,
        json!({ "offered": true, "imported": null })
    );
    app.set_github_user(2002, "grace");
    app.sign_in().await;
    assert_eq!(
        app.rows("SELECT name FROM User").await,
        [[Some("grace".to_owned())]]
    );
    assert!(app.rows("SELECT id FROM Repo").await.is_empty());
    // Nothing is left to discard once the app has an owner.
    let answer = app.discard_import().await;
    assert_eq!(
        (answer.status, answer.json()),
        (StatusCode::CONFLICT, json!({ "error": "no_import" }))
    );
}
