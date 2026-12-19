//! What happens to a sync outside a request: a stopped process leaves it running, and
//! the program lists and cancels the work that runs. The contract suite shows the
//! answers and the rows a sync writes.

use std::{fs, path::Path, time::Duration};

use axum::{
    Json, Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode},
    response::IntoResponse,
};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, MasterKey, RunningWork, WorkKind,
    date::Timestamp, github::GitHub, security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::{Value, json};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tower::ServiceExt;

/// A GitHub whose rate limit lasts another hour, so a sync waits for it and keeps
/// running until it is cancelled. Returns its address.
async fn limited_github() -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    let answer = || async {
        let reset = Timestamp::now().unix_seconds() + 3600;
        let mut response = (
            StatusCode::FORBIDDEN,
            Json(json!({ "message": "API rate limit exceeded" })),
        )
            .into_response();
        let headers = response.headers_mut();
        headers.insert("x-ratelimit-remaining", "0".parse().unwrap());
        headers.insert("x-ratelimit-reset", reset.to_string().parse().unwrap());
        response
    };
    tokio::spawn(async move { axum::serve(listener, Router::new().fallback(answer)).await });
    address
}

/// A GitHub that refuses every token with a `401`. Returns its address.
async fn refusing_github() -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    let answer = || async {
        (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "message": "Bad credentials" })),
        )
    };
    tokio::spawn(async move { axum::serve(listener, Router::new().fallback(answer)).await });
    address
}

async fn open(folder: &TempDir) -> Database {
    Database::open(
        DataDir::open(&folder.path().join("data")).unwrap(),
        repovault_core::FieldKey::new(&repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap()),
    )
    .await
    .unwrap()
}

async fn router(folder: &TempDir, database: &Database, github: &str) -> Router {
    fs::create_dir_all(folder.path().join("ui")).unwrap();
    fs::write(
        folder.path().join("ui/index.html"),
        "<title>RepoVault</title>",
    )
    .unwrap();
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
        GitHub::new(Some(github.parse().unwrap())),
        Scans::start(database.clone(), GitHub::new(Some(github.parse().unwrap())))
            .await
            .unwrap(),
    )
}

/// Signs Ada in, and returns her ID and session cookie.
async fn sign_in(database: &Database) -> (String, String) {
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
    (user_id, format!("{SESSION_COOKIE}={}", session.expose()))
}

async fn connect(folder: &TempDir) -> SqliteConnection {
    let file = folder.path().join("data/dev.db");
    SqliteConnection::connect_with(&SqliteConnectOptions::new().filename(Path::new(&file)))
        .await
        .unwrap()
}

/// Saves the repo `acme/{name}` for the user, with the ID `repo-{name}`.
async fn save_repo(folder: &TempDir, user_id: &str, name: &str) {
    sqlx::query(
        "INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, createdAt, updatedAt) \
         VALUES (?, ?, ?, ?, 'acme', 'https://github.com/acme', ?, '2026-01-01T09:00:00.000+00:00', \
         '2026-01-01T09:00:00.000+00:00')",
    )
    .bind(format!("repo-{name}"))
    .bind(i64::from(name.as_bytes()[0]))
    .bind(format!("acme/{name}"))
    .bind(name)
    .bind(user_id)
    .execute(&mut connect(folder).await)
    .await
    .unwrap();
}

async fn send(router: &Router, method: &str, path: &str, cookie: &str) -> (StatusCode, Value) {
    let request = Request::builder()
        .method(method)
        .uri(path)
        .header("cookie", cookie)
        .body(Body::empty())
        .unwrap();
    let response = router.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
}

/// Asks for the repo's sync status until it says what `until` waits for.
async fn status_until(
    router: &Router,
    name: &str,
    cookie: &str,
    until: impl Fn(&Value) -> bool,
) -> Value {
    for _ in 0..100 {
        let (_, status) = send(
            router,
            "GET",
            &format!("/api/sync/repo/acme/{name}/status"),
            cookie,
        )
        .await;
        if until(&status) {
            return status;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    panic!("the sync of acme/{name} never got there");
}

fn waits_for_github(status: &Value) -> bool {
    status["lastError"]
        .as_str()
        .is_some_and(|error| error.starts_with("Rate limited, resuming at "))
}

#[tokio::test]
async fn a_sync_that_a_stopped_process_left_running_fails_when_the_database_opens_and_can_be_retried()
 {
    let folder = tempfile::tempdir().unwrap();
    let database = open(&folder).await;
    let (user_id, cookie) = sign_in(&database).await;
    save_repo(&folder, &user_id, "gadget").await;
    sqlx::query(
        "INSERT INTO SyncJob (id, repoId, kind, status, progress, startedAt) \
         VALUES ('job-left', 'repo-gadget', 'full', 'running', 300, '2026-01-01T09:00:00.000+00:00')",
    )
    .execute(&mut connect(&folder).await)
    .await
    .unwrap();
    database.close().await;
    drop(database);

    let database = open(&folder).await;
    let (status, last_error, completed): (String, Option<String>, Option<String>) =
        sqlx::query_as("SELECT status, lastError, completedAt FROM SyncJob WHERE id = 'job-left'")
            .fetch_one(&mut connect(&folder).await)
            .await
            .unwrap();
    assert_eq!(
        (status.as_str(), last_error.as_deref()),
        ("failed", Some("server restart"))
    );
    assert!(completed.is_some());

    let router = router(&folder, &database, &limited_github().await).await;
    let (status, body) = send(&router, "GET", "/api/sync/repo/acme/gadget/status", &cookie).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body,
        json!({ "status": "failed", "progress": 300, "total": null, "lastError": "server restart" })
    );

    // Retry.
    let (status, body) = send(&router, "POST", "/api/sync/repo/acme/gadget", &cookie).await;
    assert_eq!(status, StatusCode::ACCEPTED);
    assert_ne!(body["jobId"], "job-left");
    status_until(&router, "gadget", &cookie, waits_for_github).await;
    database.cancel_all_work().await.unwrap();
}

#[tokio::test]
async fn the_program_lists_running_work_and_cancels_it() {
    let folder = tempfile::tempdir().unwrap();
    let database = open(&folder).await;
    let (user_id, cookie) = sign_in(&database).await;
    save_repo(&folder, &user_id, "gadget").await;
    save_repo(&folder, &user_id, "widget").await;
    let router = router(&folder, &database, &limited_github().await).await;
    assert_eq!(database.running_work(), Vec::<RunningWork>::new());

    let (_, gadget) = send(&router, "POST", "/api/sync/repo/acme/gadget", &cookie).await;
    let (_, widget) = send(&router, "POST", "/api/sync/repo/acme/widget", &cookie).await;
    let gadget = gadget["jobId"].as_str().unwrap().to_owned();
    let widget = widget["jobId"].as_str().unwrap().to_owned();
    let mut running: Vec<(String, WorkKind)> = database
        .running_work()
        .into_iter()
        .map(|work| (work.id, work.kind))
        .collect();
    running.sort_by_key(|(id, _)| id != &gadget);
    let sync = |repo: &str| WorkKind::Sync {
        repo: repo.to_owned(),
    };
    assert_eq!(
        running,
        vec![
            (gadget.clone(), sync("acme/gadget")),
            (widget.clone(), sync("acme/widget")),
        ]
    );
    status_until(&router, "gadget", &cookie, waits_for_github).await;

    assert!(database.cancel_work(&gadget).await.unwrap());
    assert!(!database.cancel_work(&gadget).await.unwrap());
    let ended = status_until(&router, "gadget", &cookie, |status| {
        status["status"] == "failed"
    })
    .await;
    assert_eq!(ended["lastError"], "cancelled");
    assert_eq!(
        database
            .running_work()
            .into_iter()
            .map(|work| work.id)
            .collect::<Vec<_>>(),
        vec![widget.clone()]
    );

    database.cancel_all_work().await.unwrap();
    assert_eq!(database.running_work(), Vec::<RunningWork>::new());
    status_until(&router, "widget", &cookie, |status| {
        status["status"] == "failed"
    })
    .await;

    // A cancelled sync can be started again.
    let (status, _) = send(&router, "POST", "/api/sync/repo/acme/gadget", &cookie).await;
    assert_eq!(status, StatusCode::ACCEPTED);
    database.cancel_all_work().await.unwrap();
}

#[tokio::test]
async fn a_sync_that_github_refuses_with_401_fails_and_forgets_the_token_without_refreshing_it() {
    let folder = tempfile::tempdir().unwrap();
    let database = open(&folder).await;
    let (user_id, cookie) = sign_in(&database).await;
    save_repo(&folder, &user_id, "gadget").await;
    let router = router(&folder, &database, &refusing_github().await).await;

    let (status, _) = send(&router, "POST", "/api/sync/repo/acme/gadget", &cookie).await;
    assert_eq!(status, StatusCode::ACCEPTED);
    let ended = status_until(&router, "gadget", &cookie, |status| {
        status["status"] == "failed"
    })
    .await;
    assert_eq!(ended["lastError"], "GitHub request returned 401");
    let (forgotten,): (bool,) = sqlx::query_as(
        "SELECT access_token IS NULL FROM Account WHERE userId = ? AND provider = 'github'",
    )
    .bind(&user_id)
    .fetch_one(&mut connect(&folder).await)
    .await
    .unwrap();
    assert!(forgotten);

    // Retry fails at once: no token was refreshed, so the user has to sign in again.
    let (status, _) = send(&router, "POST", "/api/sync/repo/acme/gadget", &cookie).await;
    assert_eq!(status, StatusCode::ACCEPTED);
    let ended = status_until(&router, "gadget", &cookie, |status| {
        status["status"] == "failed" && status["lastError"] != "GitHub request returned 401"
    })
    .await;
    assert_eq!(ended["lastError"], "No GitHub account linked");
}

#[tokio::test]
async fn a_classification_that_a_stopped_process_left_is_cleaned_up_when_the_database_opens() {
    let folder = tempfile::tempdir().unwrap();
    let database = open(&folder).await;
    let (user_id, cookie) = sign_in(&database).await;
    save_repo(&folder, &user_id, "gadget").await;
    sqlx::raw_sql(
        "INSERT INTO \"Commit\" (sha, repoId, authorName, authorEmail, authoredAt, committerName,
                                committerEmail, committedAt, message)
         VALUES ('sha-left', 'repo-gadget', 'Ada', 'ada@example.com', '2026-01-01T09:00:00.000+00:00',
                 'Ada', 'ada@example.com', '2026-01-01T09:00:00.000+00:00', 'Left classifying'),
                ('sha-done', 'repo-gadget', 'Ada', 'ada@example.com', '2026-01-01T09:00:00.000+00:00',
                 'Ada', 'ada@example.com', '2026-01-01T09:00:00.000+00:00', 'Classified');
         INSERT INTO CommitClassification (repoId, commitSha, types, domains, modelUsed, status, classifiedAt)
         VALUES ('repo-gadget', 'sha-left', '[]', '[]', 'claude-haiku-4-5-20251001', 'classifying',
                 '2026-12-31T09:00:00.000+00:00'),
                ('repo-gadget', 'sha-done', '[\"fix\"]', '[]', 'claude-haiku-4-5-20251001', 'classified',
                 '2026-12-31T09:00:00.000+00:00');
         INSERT INTO ClassifierLock (repoId, startedAt) VALUES ('repo-gadget', '2026-12-31T09:00:00.000+00:00')",
    )
    .execute(&mut connect(&folder).await)
    .await
    .unwrap();
    database.close().await;
    drop(database);

    let database = open(&folder).await;
    let left: Vec<(String, String)> =
        sqlx::query_as("SELECT commitSha, status FROM CommitClassification ORDER BY commitSha")
            .fetch_all(&mut connect(&folder).await)
            .await
            .unwrap();
    assert_eq!(left, [("sha-done".to_owned(), "classified".to_owned())]);
    let locks: i64 = sqlx::query_scalar("SELECT count(*) FROM ClassifierLock")
        .fetch_one(&mut connect(&folder).await)
        .await
        .unwrap();
    assert_eq!(locks, 0);

    // It can be started again.
    let router = router(&folder, &database, &limited_github().await).await;
    let (status, body) = send(&router, "POST", "/api/classify/repo/acme/gadget", &cookie).await;
    assert_eq!(status, StatusCode::ACCEPTED, "{body}");
    assert_eq!(body, json!({ "accepted": true, "repoId": "repo-gadget" }));
}
