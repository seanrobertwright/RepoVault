//! The saved repo list and the pages that show saved repos, with more saved repos than
//! one answer shows. The contract suite covers the rest of the saved repo handlers.

use std::{
    fs,
    time::{Duration, Instant},
};

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, MasterKey, github::GitHub,
    security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::Value;
use sqlx::Connection;
use tempfile::TempDir;
use tower::ServiceExt;

/// One more than an answer shows.
const SAVED: i64 = 10_001;

/// How long one answer may take, in a debug build on a busy machine.
const QUICK: Duration = Duration::from_secs(5);

struct App {
    _folder: TempDir,
    router: Router,
    cookie: String,
}

/// Ada, signed in, with `SAVED` repos, each with her tag. Repo `r{n}` has `n` stars and
/// its latest activity `n` minutes into 2026.
async fn app() -> App {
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
    let ada = GitHubUser {
        id: 101,
        login: "ada".to_owned(),
        name: None,
        email: None,
        avatar_url: None,
    };
    let user_id = database
        .sign_in_with_github(&ada, &"token-ada".to_owned().into(), "repo")
        .await
        .unwrap()
        .unwrap();
    let (session, _) = database.start_session(&user_id).await.unwrap().unwrap();

    let mut connection = sqlx::SqliteConnection::connect_with(
        &sqlx::sqlite::SqliteConnectOptions::new().filename(folder.path().join("data/dev.db")),
    )
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO Repo (id, githubId, fullName, name, owner, url, stargazersCount,
                           lastActivityAt, userId, createdAt, updatedAt)
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)
         SELECT 'r' || i, i, 'acme/r' || i, 'r' || i, 'acme', 'https://github.com/acme/r' || i, i,
                strftime('%Y-%m-%dT%H:%M:%S.000+00:00', '2026-01-01', '+' || i || ' minutes'),
                ?2, '2026-01-01T00:00:00.000+00:00', '2026-01-01T00:00:00.000+00:00'
         FROM n",
    )
    .bind(SAVED)
    .bind(&user_id)
    .execute(&mut connection)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO Tag (id, name, color, userId, createdAt)
         VALUES ('tag-rust', 'rust', '#ff8800', ?, '2026-01-01T00:00:00.000+00:00')",
    )
    .bind(&user_id)
    .execute(&mut connection)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO RepoTag (id, repoId, tagId) SELECT 'label-' || id, id, 'tag-rust' FROM Repo",
    )
    .execute(&mut connection)
    .await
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
        GitHub::new(None),
        Scans::start(database, GitHub::new(None)).await.unwrap(),
    );
    App {
        _folder: folder,
        router,
        cookie: format!("{SESSION_COOKIE}={}", session.expose()),
    }
}

impl App {
    /// The answer, which must come within [`QUICK`].
    async fn get(&self, path: &str) -> (StatusCode, Value) {
        let request = Request::get(path)
            .header("cookie", &self.cookie)
            .body(Body::empty())
            .unwrap();
        let started = Instant::now();
        let response = self.router.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        let took = started.elapsed();
        assert!(took < QUICK, "{path} took {took:?}");
        (status, serde_json::from_slice(&body).unwrap())
    }
}

fn names(repos: &Value) -> Vec<&str> {
    repos
        .as_array()
        .unwrap()
        .iter()
        .map(|repo| repo["name"].as_str().unwrap())
        .collect()
}

#[tokio::test]
async fn the_pages_show_the_ten_thousand_most_recently_active_repos_with_their_tags() {
    let app = app().await;

    for (path, field) in [
        ("/api/pages/repos", "repos"),
        ("/api/pages/dashboard", "initialRepos"),
    ] {
        let (status, page) = app.get(path).await;
        assert_eq!(status, StatusCode::OK);
        let shown = names(&page[field]);
        assert_eq!(shown.len(), 10_000);
        assert_eq!(shown.first(), Some(&"r10001"));
        assert_eq!(shown.last(), Some(&"r2"));
        assert_eq!(page[field][0]["tags"][0]["name"], "rust");
    }
}

#[tokio::test]
async fn the_list_pages_the_repos_most_stars_first_and_shows_at_most_ten_thousand_at_once() {
    let app = app().await;

    let (status, list) = app.get("/api/repos?limit=9999").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(list["repos"].as_array().unwrap().len(), 9999);
    assert_eq!(list["repos"][0]["name"], "r10001");
    assert_eq!(list["repos"][0]["repoTags"][0]["tag"]["name"], "rust");
    assert_eq!(
        (list["total"].clone(), list["totalPages"].clone()),
        (10_001.into(), 2.into())
    );

    let (_, list) = app.get("/api/repos?limit=20000").await;
    assert_eq!(list["limit"], 10_000);
    assert_eq!(list["repos"].as_array().unwrap().len(), 10_000);

    let (_, list) = app.get("/api/repos?limit=20000&page=2").await;
    assert_eq!(names(&list["repos"]), ["r1"]);

    let (_, list) = app.get("/api/repos?search=r1000").await;
    assert_eq!(
        (list["total"].clone(), list["repos"][0]["name"].clone()),
        (3.into(), "r10001".into())
    );
}
