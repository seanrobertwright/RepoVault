//! Stopping the web server: what runs is cancelled and recorded, running requests get a
//! grace period and no more, and the database is closed.

use std::{
    fs,
    path::Path,
    time::{Duration, Instant},
};

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, MasterKey, Running, Shutdown, WorkKind,
    github::GitHub, security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::{Value, json};
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::oneshot,
    task::JoinHandle,
};
use tower::ServiceExt;

/// A GitHub that takes every request and never answers, so that work waiting for it keeps
/// running. Returns its address.
async fn silent_github() -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    tokio::spawn(async move {
        let mut held = Vec::new();
        while let Ok((socket, _)) = listener.accept().await {
            held.push(socket);
        }
    });
    address
}

struct Server {
    folder: TempDir,
    database: Database,
    shutdown: Shutdown,
    router: Router,
    address: String,
    stop: Option<oneshot::Sender<()>>,
    served: JoinHandle<std::io::Result<()>>,
    cookie: String,
}

/// Serves the API on a port of its own, with GitHub at `github`, until it is told to
/// stop. Running requests then get `grace`.
async fn serve(github: &str, grace: Duration) -> Server {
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
    let scans = Scans::start(database.clone(), GitHub::new(Some(github.parse().unwrap())))
        .await
        .unwrap();
    let shutdown = Shutdown::new(database.clone(), scans.clone());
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
        scans,
    );
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap().to_string();
    let (stop, stopped) = oneshot::channel::<()>();
    let served = tokio::spawn(repovault_server::serve(
        listener,
        router.clone(),
        shutdown.clone(),
        async {
            let _ = stopped.await;
        },
        grace,
    ));
    let cookie = sign_in(&database).await;
    Server {
        folder,
        database,
        shutdown,
        router,
        address,
        stop: Some(stop),
        served,
        cookie,
    }
}

/// Signs Ada in, and returns her session cookie.
async fn sign_in(database: &Database) -> String {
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
    format!("{SESSION_COOKIE}={}", session.expose())
}

impl Server {
    async fn connect(&self) -> SqliteConnection {
        let file = self.folder.path().join("data/dev.db");
        SqliteConnection::connect_with(&SqliteConnectOptions::new().filename(Path::new(&file)))
            .await
            .unwrap()
    }

    async fn save_repo(&self) {
        let (user_id,): (String,) = sqlx::query_as("SELECT id FROM User")
            .fetch_one(&mut self.connect().await)
            .await
            .unwrap();
        sqlx::query(
            "INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, createdAt, \
             updatedAt) VALUES ('repo-gadget', 1, 'acme/gadget', 'gadget', 'acme', \
             'https://github.com/acme/gadget', ?, '2026-01-01T09:00:00.000+00:00', \
             '2026-01-01T09:00:00.000+00:00')",
        )
        .bind(user_id)
        .execute(&mut self.connect().await)
        .await
        .unwrap();
    }

    async fn send(&self, method: &str, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        let request = Request::builder()
            .method(method)
            .uri(path)
            .header("cookie", &self.cookie)
            .header("content-type", "application/json")
            .body(body.map_or_else(Body::empty, |body| Body::from(body.to_string())))
            .unwrap();
        let response = self.router.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
    }

    /// Tells the server to stop, and waits until it has, for at most `limit`.
    async fn stop(&mut self, limit: Duration) {
        self.stop.take().unwrap().send(()).unwrap();
        tokio::time::timeout(limit, &mut self.served)
            .await
            .expect("the server stopped in time")
            .unwrap()
            .unwrap();
    }
}

#[tokio::test]
async fn stopping_cancels_running_syncs_and_scans_records_it_and_closes_the_database() {
    let mut server = serve(&silent_github().await, Duration::from_secs(20)).await;
    server.save_repo().await;
    let (status, _) = server
        .send("POST", "/api/sync/repo/acme/gadget", None)
        .await;
    assert_eq!(status, StatusCode::ACCEPTED);
    let scan = json!({
        "repoName": "acme/alpha",
        "repoUrl": "https://github.com/acme/alpha",
        "selectedTests": ["secrets"],
    });
    let (status, report) = server
        .send("POST", "/api/security/reports", Some(scan))
        .await;
    assert_eq!(status, StatusCode::CREATED);
    let mut running: Vec<String> = server
        .shutdown
        .running()
        .into_iter()
        .map(|running| match running {
            Running::Work(work) => match work.kind {
                WorkKind::Sync { repo } => format!("sync {repo}"),
                WorkKind::Classify { repo } => format!("classify {repo}"),
                WorkKind::Reply { .. } => "reply".to_owned(),
            },
            Running::Scan(scan) => format!("scan {}", scan.repo_name),
        })
        .collect();
    running.sort();
    assert_eq!(running, vec!["scan acme/alpha", "sync acme/gadget"]);

    server.stop(Duration::from_secs(10)).await;

    assert_eq!(server.shutdown.running(), vec![]);
    let (status, error): (String, Option<String>) =
        sqlx::query_as("SELECT status, lastError FROM SyncJob")
            .fetch_one(&mut server.connect().await)
            .await
            .unwrap();
    assert_eq!(
        (status.as_str(), error.as_deref()),
        ("failed", Some("cancelled"))
    );
    let (status, reason): (String, Option<String>) =
        sqlx::query_as("SELECT status, recommendationReason FROM SecurityReport WHERE id = ?")
            .bind(report["id"].as_str().unwrap())
            .fetch_one(&mut server.connect().await)
            .await
            .unwrap();
    assert_eq!(
        (status.as_str(), reason.as_deref()),
        ("failed", Some("The scan was cancelled."))
    );
    assert!(
        server.database.check().await.is_err(),
        "the database is closed"
    );
}

/// Starts a request to create a tag, and sends all of it except the last byte of its body.
/// Returns the connection, so that the test can finish the request.
async fn unfinished_request(server: &Server) -> TcpStream {
    let body = r#"{"name":"rust"}"#;
    let mut connection = TcpStream::connect(&server.address).await.unwrap();
    let head = format!(
        "POST /api/tags HTTP/1.1\r\nhost: 127.0.0.1\r\ncookie: {}\r\n\
         content-type: application/json\r\ncontent-length: {}\r\n\r\n",
        server.cookie,
        body.len()
    );
    connection.write_all(head.as_bytes()).await.unwrap();
    connection
        .write_all(&body.as_bytes()[..body.len() - 1])
        .await
        .unwrap();
    // Gives the server time to start answering it.
    tokio::time::sleep(Duration::from_millis(200)).await;
    connection
}

#[tokio::test]
async fn a_request_that_finishes_within_the_grace_period_gets_its_answer() {
    let mut server = serve(&silent_github().await, Duration::from_secs(20)).await;
    let mut connection = unfinished_request(&server).await;

    server.stop.take().unwrap().send(()).unwrap();
    tokio::time::sleep(Duration::from_millis(200)).await;
    connection.write_all(b"}").await.unwrap();
    let mut answer = String::new();
    connection.read_to_string(&mut answer).await.unwrap();

    assert!(
        answer.starts_with("HTTP/1.1 201"),
        "the tag was created: {answer}"
    );
    tokio::time::timeout(Duration::from_secs(10), &mut server.served)
        .await
        .expect("the server stopped once the request was answered")
        .unwrap()
        .unwrap();
    let (tags,): (i64,) = sqlx::query_as("SELECT count(*) FROM Tag")
        .fetch_one(&mut server.connect().await)
        .await
        .unwrap();
    assert_eq!(tags, 1);
}

#[tokio::test]
async fn a_request_that_never_finishes_keeps_the_server_only_for_the_grace_period() {
    let grace = Duration::from_secs(1);
    let mut server = serve(&silent_github().await, grace).await;
    let _connection = unfinished_request(&server).await;

    let stopping = Instant::now();
    server.stop(Duration::from_secs(10)).await;

    assert!(
        stopping.elapsed() >= grace,
        "the request had its grace period"
    );
    assert!(
        server.database.check().await.is_err(),
        "the database is closed"
    );
}

#[tokio::test]
async fn no_new_work_starts_once_the_server_is_told_to_stop() {
    let mut server = serve(&silent_github().await, Duration::from_secs(20)).await;
    // Keeps the server in its grace period while the scan is asked for.
    let mut held = unfinished_request(&server).await;
    let body = json!({
        "repoName": "acme/alpha",
        "repoUrl": "https://github.com/acme/alpha",
        "selectedTests": ["secrets"],
    })
    .to_string();
    let mut connection = TcpStream::connect(&server.address).await.unwrap();
    let head = format!(
        "POST /api/security/reports HTTP/1.1\r\nhost: 127.0.0.1\r\ncookie: {}\r\n\
         content-type: application/json\r\ncontent-length: {}\r\n\r\n",
        server.cookie,
        body.len()
    );
    connection.write_all(head.as_bytes()).await.unwrap();
    connection
        .write_all(&body.as_bytes()[..body.len() - 1])
        .await
        .unwrap();
    tokio::time::sleep(Duration::from_millis(200)).await;

    server.stop.take().unwrap().send(()).unwrap();
    tokio::time::sleep(Duration::from_millis(200)).await;
    connection.write_all(b"}").await.unwrap();
    let mut answer = String::new();
    connection.read_to_string(&mut answer).await.unwrap();

    assert!(
        answer.starts_with("HTTP/1.1 201"),
        "the scan was asked for: {answer}"
    );
    assert!(
        server.shutdown.running().is_empty(),
        "the scan asked for during the grace period didn't start"
    );
    held.write_all(b"}").await.unwrap();
    tokio::time::timeout(Duration::from_secs(10), &mut server.served)
        .await
        .expect("the server stopped once the request was answered")
        .unwrap()
        .unwrap();
}
