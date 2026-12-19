//! The program hears when a sync, a classification or a security scan ends by itself,
//! once for each thing the user started, so that the desktop app can say so. Work that is
//! cancelled ends without a word.

use std::{
    fs,
    path::Path,
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{
    Json, Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode},
    routing::{get, post},
};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, EndedWork, FieldKey, GitHubUser, MasterKey, Outcome,
    WorkEnded, date::Timestamp, github::GitHub, security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::{Value, json};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tower::ServiceExt;

/// How long the test waits for work to end, and then for anything more to be heard.
const ENDS_WITHIN: Duration = Duration::from_secs(10);
const QUIET_FOR: Duration = Duration::from_millis(500);

/// A GitHub that serves `acme/alpha` with one commit, and a security scan's tarball that
/// isn't one, so that the scan fails. Returns its address.
async fn github() -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    let commit = json!({
        "sha": "a1",
        "commit": {
            "author": { "name": "Ada", "email": "ada@example.com", "date": "2026-12-01T09:00:00Z" },
            "committer": { "name": "Ada", "email": "ada@example.com", "date": "2026-12-01T09:00:00Z" },
            "message": "Secret plans\n\nThe body"
        },
        "author": { "login": "ada" },
        "parents": []
    });
    let commits = Json(json!([commit]));
    let app = Router::new()
        .route(
            "/repos/acme/alpha",
            get(|| async {
                Json(json!({ "default_branch": "main", "pushed_at": "2026-12-01T09:00:00Z" }))
            }),
        )
        .route(
            "/repos/acme/alpha/commits",
            get(move || async move { commits }),
        )
        .route(
            "/repos/acme/alpha/branches",
            get(|| async { Json(json!([])) }),
        )
        .route("/repos/acme/alpha/tags", get(|| async { Json(json!([])) }))
        .route(
            "/graphql",
            post(|| async {
                Json(json!({ "data": { "repository": { "object": {
                    "associatedPullRequests": { "nodes": [] }
                } } } }))
            }),
        )
        .fallback(|| async {
            (
                StatusCode::NOT_FOUND,
                Json(json!({ "message": "Not Found" })),
            )
        });
    // The client asks for `api.github.com` under the address it is given.
    let app = Router::new().nest("/api.github.com", app);
    tokio::spawn(async move { axum::serve(listener, app).await });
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

struct App {
    router: Router,
    database: Database,
    cookie: String,
    user_id: String,
    heard: Arc<Mutex<Vec<WorkEnded>>>,
    folder: TempDir,
}

/// The web server, with GitHub at `github`, Ada signed in with `acme/alpha` saved, and a
/// list of every end the program heard.
async fn app(github: &str) -> App {
    let folder = tempfile::tempdir().unwrap();
    let database = Database::open(DataDir::open(&folder.path().join("data")).unwrap())
        .await
        .unwrap();
    let heard = Arc::new(Mutex::new(Vec::new()));
    let list = heard.clone();
    database.when_work_ends(move |ended| list.lock().unwrap().push(ended));
    fs::create_dir_all(folder.path().join("ui")).unwrap();
    fs::write(
        folder.path().join("ui/index.html"),
        "<title>RepoVault</title>",
    )
    .unwrap();
    let router = repovault_server::router(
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
        // An empty home folder, so that a scan of the local skills finds nothing.
        Scans::start_with_home(
            database.clone(),
            GitHub::new(Some(github.parse().unwrap())),
            Some(folder.path().join("home")),
        )
        .await
        .unwrap(),
    );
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
    let app = App {
        router,
        database,
        cookie: format!("{SESSION_COOKIE}={}", session.expose()),
        user_id,
        heard,
        folder,
    };
    app.save_repo().await;
    app
}

impl App {
    async fn connect(&self) -> SqliteConnection {
        let file = self.folder.path().join("data/dev.db");
        SqliteConnection::connect_with(&SqliteConnectOptions::new().filename(Path::new(&file)))
            .await
            .unwrap()
    }

    async fn save_repo(&self) {
        sqlx::query(
            "INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, createdAt, \
             updatedAt) VALUES ('repo-alpha', 1, 'acme/alpha', 'alpha', 'acme', \
             'https://github.com/acme/alpha', ?, '2026-01-01T09:00:00.000+00:00', \
             '2026-01-01T09:00:00.000+00:00')",
        )
        .bind(&self.user_id)
        .execute(&mut self.connect().await)
        .await
        .unwrap();
    }

    async fn send(&self, method: &str, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        let request = Request::builder()
            .method(method)
            .uri(path)
            .header("cookie", &self.cookie)
            .header("origin", "http://localhost:6809")
            .header("content-type", "application/json")
            .body(body.map_or_else(Body::empty, |body| Body::from(body.to_string())))
            .unwrap();
        let response = self.router.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
    }

    /// Waits for the first end the program hears, then a while longer, and returns all
    /// it heard.
    async fn ends(&self) -> Vec<WorkEnded> {
        let mut waited = Duration::ZERO;
        while self.heard.lock().unwrap().is_empty() {
            assert!(waited < ENDS_WITHIN, "no work ended");
            tokio::time::sleep(Duration::from_millis(20)).await;
            waited += Duration::from_millis(20);
        }
        tokio::time::sleep(QUIET_FOR).await;
        assert!(
            self.database.running_work().is_empty(),
            "nothing runs any more"
        );
        self.heard.lock().unwrap().clone()
    }
}

/// Checks the times, which the test can't know, and returns the rest.
fn without_times(
    ended: &[WorkEnded],
    before: Timestamp,
) -> Vec<(String, String, EndedWork, Outcome)> {
    ended
        .iter()
        .map(|ended| {
            assert!(before <= ended.started_at, "it started after the request");
            assert!(
                ended.started_at <= ended.ended_at,
                "it ended after it started"
            );
            assert!(ended.ended_at <= Timestamp::now(), "it ended before now");
            (
                ended.user_id.clone(),
                ended.repo.clone(),
                ended.work,
                ended.outcome,
            )
        })
        .collect()
}

#[tokio::test]
async fn a_sync_that_fails_ends_once_as_failed() {
    let app = app(&refusing_github().await).await;
    let before = Timestamp::now();

    let (status, _) = app.send("POST", "/api/sync/repo/acme/alpha", None).await;

    assert_eq!(status, StatusCode::ACCEPTED);
    assert_eq!(
        without_times(&app.ends().await, before),
        vec![(
            app.user_id.clone(),
            "acme/alpha".to_owned(),
            EndedWork::Sync,
            Outcome::Failed
        )]
    );
}

#[tokio::test]
async fn a_classification_that_the_user_starts_ends_once_as_finished() {
    let app = app(&refusing_github().await).await;
    let before = Timestamp::now();

    let (status, _) = app
        .send("POST", "/api/classify/repo/acme/alpha", None)
        .await;

    assert_eq!(status, StatusCode::ACCEPTED);
    assert_eq!(
        without_times(&app.ends().await, before),
        vec![(
            app.user_id.clone(),
            "acme/alpha".to_owned(),
            EndedWork::Classify,
            Outcome::Finished
        )]
    );
}

#[tokio::test]
async fn a_sync_and_the_classification_it_starts_end_once_as_the_sync() {
    let app = app(&github().await).await;
    let before = Timestamp::now();

    let (status, _) = app.send("POST", "/api/sync/repo/acme/alpha", None).await;

    assert_eq!(status, StatusCode::ACCEPTED);
    let ended = app.ends().await;
    assert_eq!(
        without_times(&ended, before),
        vec![(
            app.user_id.clone(),
            "acme/alpha".to_owned(),
            EndedWork::Sync,
            Outcome::Finished
        )]
    );
    let (synced, classified): (String, String) = sqlx::query_as("SELECT kind, status FROM SyncJob")
        .fetch_one(&mut app.connect().await)
        .await
        .map(|(kind, status): (String, String)| (kind, status))
        .unwrap();
    assert_eq!(
        (synced.as_str(), classified.as_str()),
        ("full", "completed")
    );
    let started: Timestamp = sqlx::query_scalar("SELECT startedAt FROM SyncJob")
        .fetch_one(&mut app.connect().await)
        .await
        .unwrap();
    assert_eq!(ended[0].started_at, started, "it started when the sync did");
}

/// A scan whose download fails completes, with a finding that says so, so it finishes
/// as its report does.
#[tokio::test]
async fn a_scan_ends_once_as_its_report_does() {
    let app = app(&refusing_github().await).await;
    let before = Timestamp::now();
    let scan = json!({
        "repoName": "acme/alpha",
        "repoUrl": "https://github.com/acme/alpha",
        "isExternal": false,
        "preset": "custom",
        "selectedTests": ["secrets"],
    });

    let (status, body) = app.send("POST", "/api/security/reports", Some(scan)).await;

    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(
        without_times(&app.ends().await, before),
        vec![(
            app.user_id.clone(),
            "acme/alpha".to_owned(),
            EndedWork::Scan,
            Outcome::Finished
        )]
    );
    let id = body["id"].as_str().unwrap();
    let (_, progress) = app
        .send("GET", &format!("/api/security/reports/{id}/status"), None)
        .await;
    assert_eq!(progress["status"], "completed");
}

#[tokio::test]
async fn a_scan_of_the_local_skills_ends_once_under_their_name() {
    let app = app(&refusing_github().await).await;
    fs::create_dir_all(app.folder.path().join("home")).unwrap();
    let before = Timestamp::now();

    let (status, _) = app
        .send("POST", "/api/security/scan-local-skills", None)
        .await;

    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(
        without_times(&app.ends().await, before),
        vec![(
            app.user_id.clone(),
            "Local Skills".to_owned(),
            EndedWork::Scan,
            Outcome::Finished
        )]
    );
}

/// A GitHub that takes every request and never answers, so that work waiting for it
/// keeps running. Returns its address.
async fn silent_github() -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    tokio::spawn(async move {
        let mut held = Vec::new();
        while let Ok((socket, _)) = listener.accept().await {
            held.push(socket);
        }
    });
    address
}

#[tokio::test]
async fn work_that_is_cancelled_ends_without_a_word() {
    let app = app(&silent_github().await).await;
    let (status, _) = app.send("POST", "/api/sync/repo/acme/alpha", None).await;
    assert_eq!(status, StatusCode::ACCEPTED);
    assert_eq!(app.database.running_work().len(), 1, "the sync runs");

    app.database.cancel_all_work().await.unwrap();
    tokio::time::sleep(QUIET_FOR).await;

    assert!(app.heard.lock().unwrap().is_empty());
}
