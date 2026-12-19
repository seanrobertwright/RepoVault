//! Signing in with GitHub on the web, against a small server that stands in for GitHub.

use secrecy::ExposeSecret;
use std::{
    collections::HashMap,
    fs,
    sync::{Arc, Mutex},
};

use axum::{
    Form, Json, Router,
    body::{Body, to_bytes},
    extract::State,
    http::{HeaderMap, Method, Request, StatusCode},
    routing::{get, post},
};
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use hkdf::Hkdf;
use hmac::{Hmac, KeyInit, Mac};
use repovault_core::{Ai, AiConfig, Allowlist, DataDir, Database, FieldKey, MasterKey, github};
use repovault_server::{Build, GitHubCredentials, GitHubSignIn, SignIn, Ui};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tower::ServiceExt;
use url::Url;

const MASTER_KEY: &str = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"; // gitleaks:allow
const ORIGIN: &str = "http://localhost:6809";
const DAY: i64 = 24 * 60 * 60;

/// What the fake GitHub has seen and answers.
#[derive(Default)]
struct GitHub {
    /// The code verifier of each code exchanged so far.
    used_codes: HashMap<String, String>,
    user: Value,
}

type Shared = Arc<Mutex<GitHub>>;

async fn exchange(
    State(github): State<Shared>,
    Form(form): Form<HashMap<String, String>>,
) -> Json<Value> {
    let mut github = github.lock().unwrap();
    let code = form["code"].clone();
    assert_eq!(form["client_id"], "client-id");
    assert_eq!(
        form["redirect_uri"],
        format!("{ORIGIN}/api/auth/callback/github")
    );
    if code == "refused" || github.used_codes.contains_key(&code) {
        return Json(
            json!({ "error": "bad_verification_code", "error_description": "The code passed is incorrect or expired." }),
        );
    }
    github
        .used_codes
        .insert(code, form["code_verifier"].clone());
    Json(
        json!({ "access_token": "gho_new_token", "token_type": "bearer", "scope": "repo,workflow" }),
    )
}

async fn user(State(github): State<Shared>, headers: HeaderMap) -> (StatusCode, Json<Value>) {
    if headers["authorization"] != "Bearer gho_new_token" {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "message": "Bad credentials" })),
        );
    }
    (StatusCode::OK, Json(github.lock().unwrap().user.clone()))
}

struct App {
    router: Router,
    database: Database,
    github: Shared,
    folder: TempDir,
}

async fn app() -> App {
    app_with(ORIGIN, "").await
}

async fn app_with(public_url: &str, allowlist: &str) -> App {
    let github: Shared = Arc::new(Mutex::new(GitHub {
        user: json!({ "id": 101, "login": "ada", "name": "Ada", "email": "ada@example.com", "avatar_url": "https://avatars.example.com/ada" }),
        ..GitHub::default()
    }));
    let fake = Router::new()
        .route("/github.com/login/oauth/access_token", post(exchange))
        .route("/api.github.com/user", get(user))
        .with_state(github.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let upstream = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    tokio::spawn(async move { axum::serve(listener, fake).await });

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
    database
        .replace_allowlist(&Allowlist::parse(allowlist).unwrap())
        .await
        .unwrap();
    let sign_in = SignIn::new(
        GitHubSignIn {
            github: GitHubCredentials {
                client_id: "client-id".to_owned(),
                client_secret: "client-password".to_owned().into(),
                upstream: Some(upstream.parse().unwrap()),
            },
            public_url: public_url.parse().unwrap(),
        },
        &MasterKey::parse(MASTER_KEY).unwrap(),
    );
    App {
        router: repovault_server::router(
            database.clone(),
            Ai::new(
                database.clone(),
                FieldKey::new(&MasterKey::generate()),
                AiConfig::default(),
            ),
            Ui::open(&ui).unwrap(),
            Build::Web,
            Some(sign_in.into()),
            None,
            github::GitHub::new(None),
            repovault_core::security::Scans::start(database.clone(), github::GitHub::new(None))
                .await
                .unwrap(),
        ),
        database,
        github,
        folder,
    }
}

struct Answer {
    status: StatusCode,
    headers: HeaderMap,
    body: String,
}

impl Answer {
    fn location(&self) -> &str {
        self.headers["location"].to_str().unwrap()
    }

    /// The `Set-Cookie` header for a cookie.
    fn cookie(&self, name: &str) -> Option<String> {
        self.headers
            .get_all("set-cookie")
            .iter()
            .map(|value| value.to_str().unwrap().to_owned())
            .find(|value| value.starts_with(&format!("{name}=")))
    }

    /// The value of a cookie, as the browser sends it back.
    fn cookie_value(&self, name: &str) -> String {
        let cookie = self.cookie(name).unwrap();
        cookie.split(';').next().unwrap().to_owned()
    }
}

impl App {
    async fn send(&self, method: Method, path: &str, cookie: Option<&str>) -> Answer {
        let mut request = Request::builder()
            .method(method)
            .uri(path)
            .header("origin", ORIGIN);
        if let Some(cookie) = cookie {
            request = request.header("cookie", cookie);
        }
        let response = self
            .router
            .clone()
            .oneshot(request.body(Body::empty()).unwrap())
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

    async fn get(&self, path: &str, cookie: Option<&str>) -> Answer {
        self.send(Method::GET, path, cookie).await
    }

    /// Starts signing in, and returns the state cookie and the state GitHub is given.
    async fn start(&self, return_to: &str) -> (String, String, Url) {
        let path = format!(
            "/api/auth/signin/github?callbackUrl={}",
            urlencode(return_to)
        );
        let answer = self.get(&path, None).await;
        assert_eq!(answer.status, StatusCode::FOUND);
        let github = Url::parse(answer.location()).unwrap();
        let state = query(&github, "state").unwrap();
        (answer.cookie_value("repovault_sign_in"), state, github)
    }

    async fn callback(&self, cookie: &str, state: &str, code: &str) -> Answer {
        let path = format!("/api/auth/callback/github?code={code}&state={state}");
        self.get(&path, Some(cookie)).await
    }

    /// Signs Ada in and returns the cookie her browser then sends.
    async fn sign_in(&self) -> String {
        let (cookie, state, _) = self.start("/repos").await;
        let answer = self.callback(&cookie, &state, "good").await;
        assert_eq!(answer.location(), "/repos");
        answer.cookie_value("repovault_session")
    }

    /// Signs in as the GitHub account with this ID and login, with a code not used yet.
    async fn sign_in_as(&self, id: i64, login: &str, code: &str) -> Answer {
        self.github.lock().unwrap().user =
            json!({ "id": id, "login": login, "name": login, "email": null, "avatar_url": null });
        let (cookie, state, _) = self.start("/repos").await;
        self.callback(&cookie, &state, code).await
    }

    async fn db(&self) -> SqliteConnection {
        let options = SqliteConnectOptions::new().filename(self.folder.path().join("data/dev.db"));
        SqliteConnection::connect_with(&options).await.unwrap()
    }

    async fn rows(&self, sql: &str) -> Vec<Vec<Option<String>>> {
        use sqlx::Row;
        let rows = sqlx::query(sqlx::AssertSqlSafe(sql.to_owned()))
            .fetch_all(&mut self.db().await)
            .await
            .unwrap();
        rows.iter()
            .map(|row| (0..row.len()).map(|index| row.get(index)).collect())
            .collect()
    }

    async fn run(&self, sql: &str) {
        sqlx::raw_sql(sqlx::AssertSqlSafe(sql.to_owned()))
            .execute(&mut self.db().await)
            .await
            .unwrap();
    }
}

fn urlencode(text: &str) -> String {
    url::form_urlencoded::byte_serialize(text.as_bytes()).collect()
}

fn query(url: &Url, name: &str) -> Option<String> {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

/// A state cookie that the server signed, with these contents.
fn signed_state(contents: &Value) -> String {
    let mut key = [0; 32];
    Hkdf::<Sha256>::new(None, &hex::decode(MASTER_KEY).unwrap())
        .expand(b"repovault/cookie-signing", &mut key)
        .unwrap();
    let payload = BASE64_URL_SAFE_NO_PAD.encode(contents.to_string());
    let mut mac = <Hmac<Sha256> as KeyInit>::new_from_slice(&key).unwrap();
    mac.update(payload.as_bytes());
    let signature = BASE64_URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes());
    format!("repovault_sign_in={payload}.{signature}")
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

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs() as i64
}

#[tokio::test]
async fn sends_the_browser_to_github_with_pkce_and_a_signed_state_for_ten_minutes() {
    let app = app().await;
    let answer = app
        .get(
            "/api/auth/signin/github?callbackUrl=%2Frepos%3Fsort%3Dstars",
            None,
        )
        .await;
    assert_eq!(answer.status, StatusCode::FOUND);
    let github = Url::parse(answer.location()).unwrap();
    assert_eq!(
        &github[..url::Position::AfterPath],
        "https://github.com/login/oauth/authorize"
    );
    assert_eq!(query(&github, "client_id").as_deref(), Some("client-id"));
    assert_eq!(
        query(&github, "redirect_uri").as_deref(),
        Some("http://localhost:6809/api/auth/callback/github")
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
    assert!(query(&github, "code_challenge").unwrap().len() == 43);

    let cookie = answer.cookie("repovault_sign_in").unwrap();
    let attributes: Vec<_> = cookie.split("; ").skip(1).collect();
    assert_eq!(
        attributes,
        [
            "Path=/api/auth/callback/github",
            "Max-Age=600",
            "HttpOnly",
            "SameSite=Lax"
        ]
    );
    // The verifier is in the cookie, and only its hash goes to GitHub.
    assert!(!cookie.contains(&query(&github, "code_challenge").unwrap()));
}

#[tokio::test]
async fn signs_in_returns_to_the_page_asked_for_and_keeps_only_a_hash_of_the_token() {
    let app = app().await;
    let (cookie, state, github) = app.start("/repos?sort=stars#top").await;
    let answer = app.callback(&cookie, &state, "good").await;
    assert_eq!(answer.status, StatusCode::FOUND);
    assert_eq!(answer.location(), "/repos?sort=stars#top");
    assert_eq!(
        answer.cookie("repovault_sign_in").unwrap(),
        "repovault_sign_in=; Path=/api/auth/callback/github; Max-Age=0; HttpOnly; SameSite=Lax"
    );
    let session = answer.cookie("repovault_session").unwrap();
    let token = session
        .split(';')
        .next()
        .unwrap()
        .trim_start_matches("repovault_session=");
    assert_eq!(
        session_attributes(&session),
        ["Path=/", "Max-Age=MAX_AGE", "HttpOnly", "SameSite=Lax"]
    );

    // GitHub got the verifier whose hash it was given.
    let verifier = app.github.lock().unwrap().used_codes["good"].clone();
    assert_eq!(
        BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes())),
        query(&github, "code_challenge").unwrap()
    );

    let stored = app.rows("SELECT token_hash FROM auth_session").await;
    assert_eq!(
        stored,
        [[Some(hex::encode(Sha256::digest(token.as_bytes())))]]
    );
    let users = app
        .rows("SELECT u.name, u.githubId, a.providerAccountId, iif(a.access_token = 'gho_new_token', 'plain', 'encrypted'), a.scope, u.id FROM User u JOIN Account a ON a.userId = u.id")
        .await;
    assert_eq!(
        users[0][..5],
        [
            Some("Ada"),
            Some("101"),
            Some("101"),
            Some("encrypted"),
            Some("repo,workflow")
        ]
        .map(|value| value.map(str::to_owned))
    );
    let user_id = users[0][5].as_deref().unwrap();
    let github_token = app.database.github_token(user_id).await.unwrap().unwrap();
    assert_eq!(github_token.expose_secret(), "gho_new_token");

    let session = app
        .get(
            "/api/auth/session",
            Some(&format!("repovault_session={token}")),
        )
        .await;
    let body: Value = serde_json::from_str(&session.body).unwrap();
    assert_eq!(body["user"]["name"], "Ada");
    assert_eq!(body["githubReauthRequired"], false);
    assert!(body["expires"].as_str().unwrap().ends_with('Z'));
    assert!(
        session.cookie("repovault_session").is_none(),
        "renewed at most once a day"
    );
}

#[tokio::test]
async fn an_existing_user_keeps_their_account_matched_by_github_id() {
    let app = app().await;
    // As Auth.js left it: another login, no ID on the user, an old token.
    app.run(
        "INSERT INTO User (id, name) VALUES ('old-user', 'Old name');
         INSERT INTO Account (id, userId, type, provider, providerAccountId, access_token)
         VALUES ('old-account', 'old-user', 'oauth', 'github', '101', 'gho_old');
         INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, updatedAt)
         VALUES ('kept', 1, 'a/b', 'b', 'a', 'https://github.com/a/b', 'old-user', '2026-01-01');",
    )
    .await;
    app.sign_in().await;
    assert_eq!(
        app.rows("SELECT id, name, githubId FROM User").await,
        [[Some("old-user"), Some("Old name"), Some("101")].map(|value| value.map(str::to_owned))]
    );
    assert_eq!(
        app.rows("SELECT id FROM Account").await,
        [[Some("old-account".to_owned())]]
    );
    let github_token = app
        .database
        .github_token("old-user")
        .await
        .unwrap()
        .unwrap();
    assert_eq!(github_token.expose_secret(), "gho_new_token");
    assert_eq!(
        app.rows("SELECT user_id FROM auth_session").await,
        [[Some("old-user".to_owned())]]
    );
}

#[tokio::test]
async fn failures_go_to_the_login_page_with_a_code() {
    let app = app().await;
    let (cookie, state, _) = app.start("/repos").await;

    let wrong_state = app.callback(&cookie, "another-state", "good").await;
    assert_eq!(
        wrong_state.location(),
        "/login?error=state_mismatch&callbackUrl=%2Frepos"
    );

    let no_cookie = app
        .get(
            &format!("/api/auth/callback/github?code=good&state={state}"),
            None,
        )
        .await;
    assert_eq!(no_cookie.location(), "/login?error=sign_in_expired");

    let (payload, _) = cookie.split_once('.').unwrap();
    let forged = app
        .callback(&format!("{payload}.AAAA"), &state, "good")
        .await;
    assert_eq!(forged.location(), "/login?error=state_mismatch");

    let expired = signed_state(&json!({
        "state": "s", "verifier": "v", "returnTo": "/repos", "expires": now() - 1
    }));
    let answer = app.callback(&expired, "s", "good").await;
    assert_eq!(
        answer.location(),
        "/login?error=sign_in_expired&callbackUrl=%2Frepos"
    );

    let declined = app
        .get(
            &format!("/api/auth/callback/github?error=access_denied&state={state}"),
            Some(&cookie),
        )
        .await;
    assert_eq!(
        declined.location(),
        "/login?error=github_declined&callbackUrl=%2Frepos"
    );

    // GitHub's own message never reaches the address.
    let refused = app.callback(&cookie, &state, "refused").await;
    assert_eq!(
        refused.location(),
        "/login?error=github_failed&callbackUrl=%2Frepos"
    );

    for answer in [wrong_state, no_cookie, forged, answer, declined, refused] {
        assert!(answer.cookie("repovault_session").is_none());
        assert!(
            answer
                .cookie("repovault_sign_in")
                .unwrap()
                .contains("Max-Age=0")
        );
    }
    assert!(app.rows("SELECT * FROM auth_session").await.is_empty());
}

#[tokio::test]
async fn a_code_works_only_once() {
    let app = app().await;
    let (cookie, state, _) = app.start("/").await;
    assert_eq!(app.callback(&cookie, &state, "good").await.location(), "/");
    let again = app.callback(&cookie, &state, "good").await;
    assert_eq!(again.location(), "/login?error=github_failed");
    assert_eq!(
        app.rows("SELECT CAST(count(*) AS TEXT) FROM auth_session")
            .await,
        [[Some("1".to_owned())]]
    );
}

#[tokio::test]
async fn the_return_address_must_be_a_page_of_repovault() {
    let app = app().await;
    for given in [
        "https://evil.example/",
        "//evil.example/",
        "/\\evil.example",
        "http://localhost:6809/repos",
        "repos",
        "/login",
        "",
    ] {
        let (cookie, state, _) = app.start(given).await;
        let answer = app
            .callback(&cookie, &state, &format!("code-{}", urlencode(given)))
            .await;
        assert_eq!(answer.location(), "/", "{given}");
    }
}

#[tokio::test]
async fn an_account_off_the_allowlist_is_refused() {
    let app = app_with(ORIGIN, "grace, 999").await;
    let (cookie, state, _) = app.start("/").await;
    let answer = app.callback(&cookie, &state, "good").await;
    assert_eq!(answer.location(), "/login?error=not_allowed");
    assert!(app.rows("SELECT * FROM User").await.is_empty());

    for allowed in ["ADA", "101"] {
        let app = app_with(ORIGIN, &format!("grace,{allowed}")).await;
        app.sign_in().await;
    }
}

#[tokio::test]
async fn a_login_on_the_allowlist_becomes_the_id_of_its_first_sign_in() {
    let app = app_with(ORIGIN, "ada").await;
    let first = app.sign_in_as(101, "ada", "first").await;
    assert_eq!(first.location(), "/repos");

    // Ada renames her account: she keeps her access.
    let renamed = app.sign_in_as(101, "ada-lovelace", "renamed").await;
    assert_eq!(renamed.location(), "/repos");

    // Someone else takes the name she left: they don't gain her access.
    let taken = app.sign_in_as(102, "ada", "taken").await;
    assert_eq!(
        taken.location(),
        "/login?error=not_allowed&callbackUrl=%2Frepos"
    );
    assert_eq!(app.rows("SELECT id FROM User").await.len(), 1);
}

#[tokio::test]
async fn changing_the_allowlist_ends_the_sessions_of_people_no_longer_on_it() {
    let app = app_with(ORIGIN, "ada, 102, 103").await;
    let session = |answer: Answer| answer.cookie_value("repovault_session");
    let ada = session(app.sign_in_as(101, "ada", "ada").await);
    let grace = session(app.sign_in_as(102, "grace", "grace").await);
    let alan = session(app.sign_in_as(103, "alan", "alan").await);
    let signed_in =
        async |cookie: &str| app.get("/api/auth/session", Some(cookie)).await.body != "null";

    // Ada stays by the login she signed in with, Grace by her ID. Alan is taken off.
    let ended = app
        .database
        .replace_allowlist(&Allowlist::parse("ADA, 102").unwrap())
        .await
        .unwrap();
    assert_eq!(ended, 1);
    assert!(signed_in(&ada).await);
    assert!(signed_in(&grace).await);
    assert!(!signed_in(&alan).await);
    assert_eq!(
        app.sign_in_as(103, "alan", "alan-again").await.location(),
        "/login?error=not_allowed&callbackUrl=%2Frepos"
    );

    // An empty list lets everyone in, so it ends nobody's session.
    let ended = app
        .database
        .replace_allowlist(&Allowlist::default())
        .await
        .unwrap();
    assert_eq!(ended, 0);
    assert!(signed_in(&ada).await);
}

#[tokio::test]
async fn cookies_are_secure_over_https() {
    let app = app_with("https://repovault.example.com", "").await;
    let answer = app.get("/api/auth/signin/github", None).await;
    assert!(
        answer
            .cookie("repovault_sign_in")
            .unwrap()
            .ends_with("; Secure")
    );
}

#[tokio::test]
async fn a_session_lasts_thirty_days_and_is_renewed_at_most_once_a_day() {
    let app = app().await;
    let cookie = app.sign_in().await;

    app.run(&format!(
        "UPDATE auth_session SET last_seen_at = '{}', expires_at = '{}'",
        stamp(now() - 2 * DAY),
        stamp(now() + 28 * DAY)
    ))
    .await;
    let answer = app.get("/api/auth/session", Some(&cookie)).await;
    assert!(
        session_attributes(&answer.cookie("repovault_session").unwrap())
            .contains(&"Max-Age=MAX_AGE".to_owned())
    );
    let expires: Value = serde_json::from_str(&answer.body).unwrap();
    let expires =
        chrono::DateTime::parse_from_rfc3339(expires["expires"].as_str().unwrap()).unwrap();
    assert!((expires.timestamp() - (now() + 30 * DAY)).abs() < 60);
    assert!(
        app.get("/api/auth/session", Some(&cookie))
            .await
            .cookie("repovault_session")
            .is_none()
    );

    app.run(&format!(
        "UPDATE auth_session SET expires_at = '{}'",
        stamp(now() - 1)
    ))
    .await;
    let answer = app.get("/api/auth/session", Some(&cookie)).await;
    assert_eq!(answer.body, "null");
    assert!(
        answer
            .cookie("repovault_session")
            .unwrap()
            .contains("Max-Age=0")
    );
    assert!(app.rows("SELECT * FROM auth_session").await.is_empty());
}

fn stamp(seconds: i64) -> String {
    chrono::DateTime::from_timestamp(seconds, 0)
        .unwrap()
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, false)
}

#[tokio::test]
async fn signing_out_ends_the_session_on_the_server() {
    let app = app().await;
    let cookie = app.sign_in().await;
    let answer = app
        .send(Method::POST, "/api/auth/signout", Some(&cookie))
        .await;
    assert_eq!(answer.status, StatusCode::NO_CONTENT);
    assert!(
        answer
            .cookie("repovault_session")
            .unwrap()
            .contains("Max-Age=0")
    );
    assert!(app.rows("SELECT * FROM auth_session").await.is_empty());
    assert_eq!(
        app.get("/api/auth/session", Some(&cookie)).await.body,
        "null"
    );
}

#[tokio::test]
async fn a_user_without_a_github_token_is_asked_to_sign_in_again() {
    let app = app().await;
    let cookie = app.sign_in().await;
    let user_id = app.rows("SELECT id FROM User").await[0][0].clone().unwrap();
    app.database
        .forget_github_token(&user_id, "gho_new_token")
        .await
        .unwrap();
    let body: Value =
        serde_json::from_str(&app.get("/api/auth/session", Some(&cookie)).await.body).unwrap();
    assert_eq!(body["githubReauthRequired"], true);
    assert_eq!(body["user"]["id"], user_id.as_str());
}
