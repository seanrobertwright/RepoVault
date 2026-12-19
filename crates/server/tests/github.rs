//! How the API asks GitHub for the signed-in user: rate limits, redirects and the cache.
//! The contract suite shows the answers. These show what only GitHub sees: how often it
//! is asked, and with which headers.

use std::{
    collections::{HashMap, VecDeque},
    fs,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use axum::{
    Router,
    body::{Body, to_bytes},
    extract::State,
    http::{HeaderMap, Method, Request, StatusCode, Uri},
    response::{IntoResponse, Response},
};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, MasterKey, date::Timestamp,
    github::GitHub, security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::{Value, json};
use sqlx::Connection;
use tempfile::TempDir;
use tower::ServiceExt;

/// A request that the fake GitHub received.
#[derive(Clone, Debug)]
struct Received {
    method: Method,
    path: String,
    body: String,
    authorization: Option<String>,
    if_none_match: Option<String>,
    content_length: Option<String>,
}

/// An answer of the fake GitHub's.
#[derive(Clone)]
struct Reply {
    status: u16,
    headers: Vec<(&'static str, String)>,
    body: Value,
}

fn reply(status: u16, body: Value) -> Reply {
    Reply {
        status,
        headers: Vec::new(),
        body,
    }
}

impl Reply {
    fn header(mut self, name: &'static str, value: impl ToString) -> Self {
        self.headers.push((name, value.to_string()));
        self
    }
}

/// Answers each path with its replies in turn, repeating the last one.
#[derive(Default)]
struct Fake {
    replies: HashMap<String, VecDeque<Reply>>,
    received: Vec<Received>,
}

type Shared = Arc<Mutex<Fake>>;

async fn answer(
    State(fake): State<Shared>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: String,
) -> Response {
    let path = uri
        .path_and_query()
        .map(ToString::to_string)
        .unwrap_or_default();
    let text = |name: &str| {
        headers
            .get(name)
            .map(|value| value.to_str().unwrap().to_owned())
    };
    let mut fake = fake.lock().unwrap();
    fake.received.push(Received {
        method,
        path: path.clone(),
        body,
        authorization: text("authorization"),
        if_none_match: text("if-none-match"),
        content_length: text("content-length"),
    });
    let Some(replies) = fake.replies.get_mut(&path) else {
        return (StatusCode::UNPROCESSABLE_ENTITY, "not expected").into_response();
    };
    let reply = if replies.len() > 1 {
        replies.pop_front().unwrap()
    } else {
        replies[0].clone()
    };
    let mut response = (
        StatusCode::from_u16(reply.status).unwrap(),
        axum::Json(reply.body),
    )
        .into_response();
    for (name, value) in reply.headers {
        response.headers_mut().insert(name, value.parse().unwrap());
    }
    response
}

struct App {
    folder: TempDir,
    database: Database,
    fake: Shared,
    upstream: String,
    router: Router,
}

/// The API, with a fake GitHub at `upstream`, and Ada signed in with the token `token-ada`.
async fn app() -> App {
    let fake: Shared = Arc::default();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let upstream = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    let server = Router::new().fallback(answer).with_state(fake.clone());
    tokio::spawn(async move { axum::serve(listener, server).await });

    let folder = tempfile::tempdir().unwrap();
    fs::create_dir_all(folder.path().join("ui")).unwrap();
    fs::write(
        folder.path().join("ui/index.html"),
        "<title>RepoVault</title>",
    )
    .unwrap();
    let database = Database::open(
        DataDir::open(&folder.path().join("data")).unwrap(),
        repovault_core::FieldKey::new(&repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap()),
    )
    .await
    .unwrap();
    let router = router(&folder, &database, &upstream).await;
    App {
        folder,
        database,
        fake,
        upstream,
        router,
    }
}

async fn router(folder: &TempDir, database: &Database, upstream: &str) -> Router {
    repovault_server::router(
        database.clone(),
        Ai::new(
            database.clone(),
            FieldKey::new(&MasterKey::generate()),
            AiConfig::default(),
        ),
        Ui::open(&folder.path().join("ui")).unwrap(),
        Build::Web,
        None,
        None,
        GitHub::new(Some(upstream.parse().unwrap())),
        Scans::start(
            database.clone(),
            GitHub::new(Some(upstream.parse().unwrap())),
        )
        .await
        .unwrap(),
    )
}

impl App {
    /// Signs a GitHub user in, and returns their session cookie.
    async fn sign_in(&self, id: i64, login: &str) -> String {
        let user = GitHubUser {
            id,
            login: login.to_owned(),
            name: None,
            email: None,
            avatar_url: None,
        };
        let token = format!("token-{login}");
        let user_id = self
            .database
            .sign_in_with_github(&user, &token.into(), "repo")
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

    /// GitHub answers `path`, a real address's path on api.github.com, with these in turn.
    fn github(&self, path: &str, replies: Vec<Reply>) {
        let path = format!("/api.github.com{path}");
        self.fake
            .lock()
            .unwrap()
            .replies
            .insert(path, replies.into());
    }

    /// The requests GitHub received since the last call.
    fn received(&self) -> Vec<Received> {
        std::mem::take(&mut self.fake.lock().unwrap().received)
    }

    async fn get(&self, path: &str, cookie: &str) -> (StatusCode, Value) {
        get(&self.router, path, cookie).await
    }

    /// Sends a change with a JSON body.
    async fn send(
        &self,
        method: Method,
        path: &str,
        cookie: &str,
        body: Value,
    ) -> (StatusCode, Value) {
        let request = Request::builder()
            .method(method)
            .uri(path)
            .header("cookie", cookie)
            .header("content-type", "application/json")
            .body(Body::from(body.to_string()))
            .unwrap();
        let response = self.router.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
    }

    async fn rows(&self, sql: &'static str) -> Vec<(String, String, Option<String>)> {
        let mut connection = sqlx::SqliteConnection::connect_with(
            &sqlx::sqlite::SqliteConnectOptions::new()
                .filename(self.folder.path().join("data/dev.db")),
        )
        .await
        .unwrap();
        sqlx::query_as(sql)
            .fetch_all(&mut connection)
            .await
            .unwrap()
    }
}

async fn get(router: &Router, path: &str, cookie: &str) -> (StatusCode, Value) {
    send(router, Request::get(path), cookie, Body::empty()).await
}

async fn send(
    router: &Router,
    request: axum::http::request::Builder,
    cookie: &str,
    body: Body,
) -> (StatusCode, Value) {
    let request = request.header("cookie", cookie).body(body).unwrap();
    let response = router.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
}

fn rate_limited(reset: i64) -> Reply {
    reply(
        403,
        json!({ "message": "API rate limit exceeded for user ID 1." }),
    )
    .header("x-ratelimit-remaining", 0)
    .header("x-ratelimit-reset", reset)
}

const TREE: &str = "/repos/acme/gadget/git/trees/HEAD?recursive=1";

fn tree() -> Reply {
    reply(200, json!({ "sha": "t", "tree": [], "truncated": false }))
}

#[tokio::test]
async fn asks_with_the_users_token() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    app.github(TREE, vec![tree()]);

    let (status, _) = app
        .get("/api/github/tree?owner=acme&repo=gadget", &cookie)
        .await;
    assert_eq!(status, StatusCode::OK);
    let received = app.received();
    assert_eq!(received.len(), 1);
    assert_eq!(
        received[0].authorization.as_deref(),
        Some("Bearer token-ada")
    );
}

#[tokio::test]
async fn waits_out_a_primary_rate_limit_and_asks_twice_more() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    // The limit ended a second ago, so each wait is short.
    let reset = Timestamp::now().unix_seconds() - 1;
    app.github(TREE, vec![rate_limited(reset), rate_limited(reset), tree()]);

    let (status, _) = app
        .get("/api/github/tree?owner=acme&repo=gadget", &cookie)
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(app.received().len(), 3);

    // A third limit in a row is GitHub's answer.
    app.github(TREE, vec![rate_limited(reset)]);
    let (status, body) = app
        .get("/api/github/tree?owner=acme&repo=gadget", &cookie)
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"], "API rate limit exceeded for user ID 1.");
    assert_eq!(app.received().len(), 3);
}

#[tokio::test]
async fn does_not_hold_a_request_for_a_limit_that_ends_in_more_than_a_minute() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let path = "/repos/acme/gadget/branches?per_page=100";
    app.github(
        path,
        vec![rate_limited(Timestamp::now().unix_seconds() + 3600)],
    );

    let started = Instant::now();
    let (status, body) = app
        .get("/api/github/branches?owner=acme&repo=gadget", &cookie)
        .await;
    assert!(started.elapsed() < Duration::from_secs(5));
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::TOO_MANY_REQUESTS, Some("Rate limit exceeded"))
    );
    assert_eq!(app.received().len(), 1);
}

#[tokio::test]
async fn waits_out_a_secondary_rate_limit_once() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let secondary = || {
        reply(
            403,
            json!({ "message": "You have exceeded a secondary rate limit." }),
        )
        .header("retry-after", 1)
    };
    app.github(TREE, vec![secondary(), tree()]);

    let started = Instant::now();
    let (status, _) = app
        .get("/api/github/tree?owner=acme&repo=gadget", &cookie)
        .await;
    assert_eq!(status, StatusCode::OK);
    assert!(started.elapsed() >= Duration::from_secs(1));
    assert_eq!(app.received().len(), 2);

    app.github(TREE, vec![secondary()]);
    let (status, _) = app
        .get("/api/github/tree?owner=acme&repo=gadget", &cookie)
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(app.received().len(), 2);
}

#[tokio::test]
async fn follows_a_renamed_repo_within_github_with_the_token() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let moved = format!(
        "{}/api.github.com/repositories/7/git/trees/HEAD?recursive=1",
        app.upstream
    );
    app.github(TREE, vec![reply(301, json!({})).header("location", moved)]);
    app.github("/repositories/7/git/trees/HEAD?recursive=1", vec![tree()]);

    let (status, _) = app
        .get("/api/github/tree?owner=acme&repo=gadget", &cookie)
        .await;
    assert_eq!(status, StatusCode::OK);
    let received = app.received();
    assert_eq!(received.len(), 2);
    assert_eq!(
        received[1].path,
        "/api.github.com/repositories/7/git/trees/HEAD?recursive=1"
    );
    assert_eq!(
        received[1].authorization.as_deref(),
        Some("Bearer token-ada")
    );
}

#[tokio::test]
async fn never_sends_the_token_to_another_site() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    // Another port is another site.
    let elsewhere = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let elsewhere_address = elsewhere.local_addr().unwrap();
    let asked = Arc::new(Mutex::new(0));
    let counter = asked.clone();
    let other = Router::new().fallback(async move || {
        *counter.lock().unwrap() += 1;
        "{}"
    });
    tokio::spawn(async move { axum::serve(elsewhere, other).await });
    app.github(
        TREE,
        vec![reply(302, json!({})).header("location", format!("http://{elsewhere_address}/steal"))],
    );

    let (status, _) = app
        .get("/api/github/tree?owner=acme&repo=gadget", &cookie)
        .await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(*asked.lock().unwrap(), 0);
}

#[tokio::test]
async fn keeps_each_users_answers_in_the_database_for_them_only() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let bob = app.sign_in(102, "bob").await;
    let path = "/repos/acme/private/branches?per_page=100";
    app.github(
        path,
        vec![reply(200, json!([{ "name": "secret" }])).header("etag", "\"v1\"")],
    );

    let (_, body) = app
        .get("/api/github/branches?owner=acme&repo=private", &ada)
        .await;
    assert_eq!(body["items"], json!([{ "name": "secret" }]));
    let users = app
        .rows("SELECT user_id, url, etag FROM github_response_cache")
        .await;
    assert_eq!(users.len(), 1);
    assert_eq!(
        users[0].1,
        "https://api.github.com/repos/acme/private/branches?per_page=100"
    );
    assert_eq!(users[0].2.as_deref(), Some("\"v1\""));
    app.received();

    // A restarted server has nothing in memory, and finds Ada's answer in the database.
    let restarted = router(&app.folder, &app.database, &app.upstream).await;
    let (_, body) = get(
        &restarted,
        "/api/github/branches?owner=acme&repo=private",
        &ada,
    )
    .await;
    assert_eq!(body["items"], json!([{ "name": "secret" }]));
    assert!(app.received().is_empty());

    // Bob is never given Ada's answer.
    app.github(path, vec![reply(404, json!({ "message": "Not Found" }))]);
    let (status, _) = get(
        &restarted,
        "/api/github/branches?owner=acme&repo=private",
        &bob,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(app.received().len(), 1);
}

#[tokio::test]
async fn asks_whether_an_older_answer_changed_and_keeps_it_when_it_did_not() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let user_id = app.rows("SELECT id, id, NULL FROM User").await[0].0.clone();
    let url = "https://api.github.com/repos/acme/gadget/branches?per_page=100";
    // Fetched ten minutes ago: too old to use without asking, but still kept.
    let fetched = Timestamp::now().plus(chrono::TimeDelta::minutes(-10));
    sqlx::query(
        "INSERT INTO github_response_cache (user_id, url, etag, data, fetched_at, expires_at)
         VALUES (?, ?, '\"v1\"', '[{\"name\":\"main\"}]', ?, ?)",
    )
    .bind(&user_id)
    .bind(url)
    .bind(fetched.to_string())
    .bind(fetched.plus(chrono::TimeDelta::minutes(20)).to_string())
    .execute(
        &mut sqlx::SqliteConnection::connect_with(
            &sqlx::sqlite::SqliteConnectOptions::new()
                .filename(app.folder.path().join("data/dev.db")),
        )
        .await
        .unwrap(),
    )
    .await
    .unwrap();
    app.github(
        "/repos/acme/gadget/branches?per_page=100",
        vec![reply(304, Value::Null).header("x-ratelimit-remaining", 4999)],
    );

    let (status, body) = app
        .get("/api/github/branches?owner=acme&repo=gadget", &ada)
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["items"], json!([{ "name": "main" }]));
    assert_eq!(body["rateLimitRemaining"], 4999);
    let received = app.received();
    assert_eq!(received.len(), 1);
    assert_eq!(received[0].if_none_match.as_deref(), Some("\"v1\""));

    // Now fresh again, so GitHub isn't asked.
    app.get("/api/github/branches?owner=acme&repo=gadget", &ada)
        .await;
    assert!(app.received().is_empty());
}

#[tokio::test]
async fn reads_every_page_of_followers_and_waits_out_a_rate_limit_on_the_way() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let user = |login: &str| json!({ "login": login, "avatar_url": format!("https://a/{login}") });
    let next = |path: &str| format!("<https://api.github.com{path}>; rel=\"next\"");
    // The limit ended a second ago, so the wait is short.
    let reset = Timestamp::now().unix_seconds() - 1;
    app.github(
        "/user/followers?per_page=100",
        vec![
            reply(200, json!([user("grace")]))
                .header("link", next("/user/followers?per_page=100&page=2")),
        ],
    );
    app.github(
        "/user/followers?per_page=100&page=2",
        vec![
            rate_limited(reset),
            reply(200, json!([user("hopper")]))
                .header("link", next("/user/followers?per_page=100&page=3")),
        ],
    );
    app.github(
        "/user/followers?per_page=100&page=3",
        vec![reply(200, json!([user("linus")]))],
    );
    app.github(
        "/user/following?per_page=100",
        vec![reply(200, json!([user("linus")]))],
    );

    let (status, body) = app.get("/api/github/users/followers", &cookie).await;
    assert_eq!(status, StatusCode::OK);
    let logins: Vec<(&str, bool)> = body["followers"]
        .as_array()
        .unwrap()
        .iter()
        .map(|follower| {
            (
                follower["login"].as_str().unwrap(),
                follower["followingBack"].as_bool().unwrap(),
            )
        })
        .collect();
    assert_eq!(
        logins,
        [("grace", false), ("hopper", false), ("linus", true)]
    );
    let mut asked: Vec<String> = app
        .received()
        .into_iter()
        .map(|request| request.path)
        .collect();
    asked.sort();
    assert_eq!(
        asked,
        [
            "/api.github.com/user/followers?per_page=100",
            "/api.github.com/user/followers?per_page=100&page=2",
            "/api.github.com/user/followers?per_page=100&page=2",
            "/api.github.com/user/followers?per_page=100&page=3",
            "/api.github.com/user/following?per_page=100",
        ]
    );
}

const LOG: &str = "/repos/octo/hello/actions/jobs/7/logs";

#[tokio::test]
async fn reads_a_jobs_log_from_another_site_without_sending_the_token_there() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let signed = format!("{}/storage.test/logs/7?sig=abc", app.upstream);
    app.github(
        LOG,
        vec![reply(302, Value::Null).header("location", signed)],
    );
    app.fake.lock().unwrap().replies.insert(
        "/storage.test/logs/7?sig=abc".to_owned(),
        vec![reply(200, json!("one"))].into(),
    );

    let (status, body) = app
        .get(
            "/api/github/actions/jobs/7/logs?owner=octo&repo=hello",
            &cookie,
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({ "content": "\"one\"", "totalLines": 1 }));
    let received = app.received();
    assert_eq!(received.len(), 2);
    assert_eq!(
        received[0].authorization.as_deref(),
        Some("Bearer token-ada")
    );
    assert_eq!(received[1].path, "/storage.test/logs/7?sig=abc");
    assert_eq!(received[1].authorization, None);
}

#[tokio::test]
async fn returns_an_artifacts_signed_address_without_downloading_it() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let signed = format!("{}/storage.test/artifacts/9.zip?sig=abc", app.upstream);
    app.github(
        "/repos/octo/hello/actions/artifacts/9/zip",
        vec![reply(302, Value::Null).header("location", signed)],
    );

    let (status, body) = app
        .get(
            "/api/github/actions/artifacts/9?owner=octo&repo=hello",
            &cookie,
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body,
        json!({ "downloadUrl": "https://storage.test/artifacts/9.zip?sig=abc" })
    );
    assert_eq!(app.received().len(), 1);
}

const DISPATCH: &str = "/repos/octo/hello/actions/workflows/3/dispatches";

async fn dispatch(app: &App, cookie: &str) -> StatusCode {
    let body = json!({ "owner": "octo", "repo": "hello", "workflow_id": 3, "ref": "main" });
    send(
        &app.router,
        Request::post("/api/github/actions/dispatch"),
        cookie,
        Body::from(body.to_string()),
    )
    .await
    .0
}

#[tokio::test]
async fn sends_a_change_again_to_a_renamed_repo_when_github_says_to_repeat_it() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let moved = format!(
        "{}/api.github.com/repositories/1/actions/workflows/3/dispatches",
        app.upstream
    );
    app.github(
        DISPATCH,
        vec![reply(307, Value::Null).header("location", moved)],
    );
    app.github(
        "/repositories/1/actions/workflows/3/dispatches",
        vec![reply(204, Value::Null)],
    );

    assert_eq!(dispatch(&app, &cookie).await, StatusCode::OK);
    let received = app.received();
    assert_eq!(received.len(), 2);
    assert!(received.iter().all(|request| request.method == Method::POST
        && request.authorization.as_deref() == Some("Bearer token-ada")));
}

#[tokio::test]
async fn does_not_repeat_a_change_when_githubs_redirect_does_not_allow_it() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let moved = format!(
        "{}/api.github.com/repositories/1/actions/workflows/3/dispatches",
        app.upstream
    );
    app.github(
        DISPATCH,
        vec![reply(301, Value::Null).header("location", moved)],
    );

    assert_eq!(
        dispatch(&app, &cookie).await,
        StatusCode::INTERNAL_SERVER_ERROR
    );
    assert_eq!(app.received().len(), 1);
}

const STARRED: &str = "/user/starred/acme/gadget";

async fn star(app: &App, cookie: &str) -> StatusCode {
    let body = Body::from(r#"{"fullName":"acme/gadget"}"#);
    send(&app.router, Request::put("/api/github/star"), cookie, body)
        .await
        .0
}

#[tokio::test]
async fn sends_a_change_without_a_body_with_a_length_of_zero() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    app.github(STARRED, vec![reply(204, Value::Null)]);

    assert_eq!(star(&app, &cookie).await, StatusCode::OK);
    let received = app.received();
    assert_eq!(received.len(), 1);
    assert_eq!(received[0].method, Method::PUT);
    assert_eq!(received[0].content_length.as_deref(), Some("0"));
}

#[tokio::test]
async fn sends_a_change_again_only_where_github_says_it_may() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let moved = format!("{}/api.github.com/user/starred/acme/renamed", app.upstream);
    app.github("/user/starred/acme/renamed", vec![reply(204, Value::Null)]);

    // A 301 may turn a change into a GET, so the change isn't sent again.
    app.github(
        STARRED,
        vec![reply(301, json!({})).header("location", &moved)],
    );
    assert_eq!(star(&app, &cookie).await, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(app.received().len(), 1);

    // A 308 within GitHub keeps the method, so the change goes to the new address.
    app.github(
        STARRED,
        vec![reply(308, json!({})).header("location", &moved)],
    );
    assert_eq!(star(&app, &cookie).await, StatusCode::OK);
    let received = app.received();
    assert_eq!(received.len(), 2);
    assert_eq!(received[1].method, Method::PUT);
    assert_eq!(
        received[1].path,
        "/api.github.com/user/starred/acme/renamed"
    );
    assert_eq!(
        received[1].authorization.as_deref(),
        Some("Bearer token-ada")
    );
}

const MERGE: &str = "/repos/acme/gadget/pulls/12/merge";
const MERGE_ROUTE: &str = "/api/github/pulls/12/merge?owner=acme&repo=gadget";

fn merged() -> Reply {
    reply(
        200,
        json!({ "sha": "d00d", "merged": true, "message": "Pull Request successfully merged" }),
    )
}

#[tokio::test]
async fn sends_a_change_with_the_users_token_and_its_body() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    app.github(MERGE, vec![merged()]);

    let (status, body) = app
        .send(
            Method::PUT,
            MERGE_ROUTE,
            &cookie,
            json!({ "merge_method": "squash", "sha": "c0ffee" }),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["merged"], true);
    let received = app.received();
    assert_eq!(received.len(), 1);
    assert_eq!(received[0].method, Method::PUT);
    assert_eq!(
        received[0].authorization.as_deref(),
        Some("Bearer token-ada")
    );
    assert_eq!(
        serde_json::from_str::<Value>(&received[0].body).unwrap(),
        json!({ "merge_method": "squash", "sha": "c0ffee" })
    );
}

#[tokio::test]
async fn forgets_the_token_when_github_refuses_it_for_a_change() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    app.github(
        MERGE,
        vec![reply(401, json!({ "message": "Bad credentials" }))],
    );

    let (status, body) = app.send(Method::PUT, MERGE_ROUTE, &cookie, json!({})).await;
    assert_eq!(
        (status, body),
        (
            StatusCode::UNAUTHORIZED,
            json!({ "error": "github_reauth_required" })
        )
    );
    let tokens = app
        .rows("SELECT userId, provider, access_token FROM Account")
        .await;
    assert!(tokens.iter().all(|(_, _, token)| token.is_none()));
}

#[tokio::test]
async fn sends_a_merge_again_with_its_body_only_where_github_says_it_may() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;
    let moved = format!(
        "{}/api.github.com/repositories/7/pulls/12/merge",
        app.upstream
    );
    app.github("/repositories/7/pulls/12/merge", vec![merged()]);

    // A 307 says the same change may be sent to the new address.
    app.github(
        MERGE,
        vec![reply(307, json!({})).header("location", &moved)],
    );
    let (status, _) = app
        .send(
            Method::PUT,
            MERGE_ROUTE,
            &cookie,
            json!({ "sha": "c0ffee" }),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    let received = app.received();
    assert_eq!(received.len(), 2);
    assert_eq!(received[1].method, Method::PUT);
    assert_eq!(received[1].body, r#"{"sha":"c0ffee"}"#);

    // A 301 doesn't, so the change isn't sent twice.
    app.github(
        MERGE,
        vec![reply(301, json!({})).header("location", &moved)],
    );
    let (status, _) = app
        .send(
            Method::PUT,
            MERGE_ROUTE,
            &cookie,
            json!({ "sha": "c0ffee" }),
        )
        .await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(app.received().len(), 1);
}

#[tokio::test]
async fn refuses_a_release_limit_that_is_negative_or_a_fraction_before_asking_github() {
    let app = app().await;
    let cookie = app.sign_in(101, "ada").await;

    for limit in [json!(-1), json!(1.5)] {
        let (status, body) = app
            .send(
                Method::POST,
                "/api/import/releases",
                &cookie,
                json!({ "limit": limit }),
            )
            .await;
        assert_eq!(
            (status, body["error"].as_str()),
            (
                StatusCode::BAD_REQUEST,
                Some("limit must be a whole number from 1")
            ),
            "limit {limit}"
        );
    }
    assert!(app.received().is_empty());

    // 0 still checks the default, as Next.js did.
    let (status, _) = app
        .send(
            Method::POST,
            "/api/import/releases",
            &cookie,
            json!({ "limit": 0 }),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
}
