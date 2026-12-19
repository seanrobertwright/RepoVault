//! Security scans without git: the repo's tarball comes from GitHub with the user's
//! token, and is unpacked into a folder of the data folder that is always removed. The
//! contract suite shows the answers. These show what only GitHub and the data folder see.

use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::Path,
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{
    Router,
    body::{Body, to_bytes},
    extract::State,
    http::{HeaderMap, Method, Request, StatusCode, Uri},
    response::{IntoResponse, Response},
};
use flate2::{Compression, write::GzEncoder};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, MasterKey,
    github::GitHub,
    security::{RunningScan, Scans},
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::{Value, json};
use tempfile::TempDir;
use tower::ServiceExt;

const TARBALL: &str = "/api.github.com/repos/acme/alpha/tarball";
const CODELOAD: &str = "/codeload.github.com/acme/alpha/legacy.tar.gz/refs/heads/main";
const SHARED: &str = include_str!("../../core/tests/fixtures/scan-repos.json");
const GITHUB_CHECKS: &str = include_str!("../../core/tests/fixtures/github-checks.json");

/// A request that the fake GitHub received.
#[derive(Clone, Debug)]
struct Received {
    path: String,
    query: Option<String>,
    authorization: Option<String>,
}

/// What the fake GitHub answers for a path.
#[derive(Clone)]
struct Reply {
    status: u16,
    location: Option<String>,
    body: Vec<u8>,
    delay: Duration,
}

#[derive(Default)]
struct Fake {
    replies: HashMap<String, Reply>,
    received: Vec<Received>,
}

type Shared = Arc<Mutex<Fake>>;

async fn answer(State(fake): State<Shared>, uri: Uri, headers: HeaderMap) -> Response {
    let path = uri.path().to_owned();
    let reply = {
        let mut fake = fake.lock().unwrap();
        fake.received.push(Received {
            path: path.clone(),
            query: uri.query().map(str::to_owned),
            authorization: headers
                .get("authorization")
                .map(|value| value.to_str().unwrap().to_owned()),
        });
        fake.replies.get(&path).cloned()
    };
    let Some(reply) = reply else {
        return (StatusCode::UNPROCESSABLE_ENTITY, "not expected").into_response();
    };
    tokio::time::sleep(reply.delay).await;
    let mut response = (StatusCode::from_u16(reply.status).unwrap(), reply.body).into_response();
    if let Some(location) = reply.location {
        response
            .headers_mut()
            .insert("location", location.parse().unwrap());
    }
    response
}

struct App {
    folder: TempDir,
    database: Database,
    fake: Shared,
    scans: Scans,
    router: Router,
}

async fn fake_github() -> (Shared, String) {
    let fake: Shared = Arc::default();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let upstream = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    let server = Router::new().fallback(answer).with_state(fake.clone());
    tokio::spawn(async move { axum::serve(listener, server).await });
    (fake, upstream)
}

/// The API with a fake GitHub, on a data folder that may already hold something.
async fn app_in(folder: TempDir) -> App {
    let (fake, upstream) = fake_github().await;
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
    let github = || GitHub::new(Some(upstream.parse().unwrap()));
    let home = folder.path().join("home");
    fs::create_dir_all(&home).unwrap();
    let scans = Scans::start_with_home(database.clone(), github(), Some(home))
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
        github(),
        scans.clone(),
    );
    App {
        folder,
        database,
        fake,
        scans,
        router,
    }
}

async fn app() -> App {
    app_in(tempfile::tempdir().unwrap()).await
}

impl App {
    /// Signs a GitHub user in with the token `token-<login>`, and returns their cookie.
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

    /// GitHub sends the tarball of acme/alpha to codeload, which answers with `tarball`
    /// after `delay`.
    fn serve_tarball(&self, tarball: Vec<u8>, delay: Duration) {
        let mut fake = self.fake.lock().unwrap();
        fake.replies.insert(
            TARBALL.to_owned(),
            Reply {
                status: 302,
                location: Some(format!("https://codeload.github.com{}", &CODELOAD[20..])),
                body: Vec::new(),
                delay: Duration::ZERO,
            },
        );
        fake.replies.insert(
            CODELOAD.to_owned(),
            Reply {
                status: 200,
                location: None,
                body: tarball,
                delay,
            },
        );
    }

    /// GitHub answers `path` with `status` and the JSON `body`.
    fn answer(&self, path: &str, status: u16, body: &Value) {
        self.fake.lock().unwrap().replies.insert(
            path.to_owned(),
            Reply {
                status,
                location: None,
                body: body.to_string().into_bytes(),
                delay: Duration::ZERO,
            },
        );
    }

    /// Writes a file into the home folder, where the local skills scan looks.
    fn in_home(&self, path: &str, content: &str) {
        let path = self.home().join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, content).unwrap();
    }

    fn home(&self) -> std::path::PathBuf {
        self.folder.path().join("home")
    }

    /// Scans the local skills, and returns the whole report once the scan has ended.
    async fn scan_local_skills(&self, cookie: &str) -> Value {
        let (status, body) = self
            .send(
                Method::POST,
                "/api/security/scan-local-skills",
                cookie,
                None,
            )
            .await;
        assert_eq!(status, StatusCode::CREATED, "{body}");
        self.finished(cookie, body["id"].as_str().unwrap()).await
    }

    fn received(&self) -> Vec<Received> {
        std::mem::take(&mut self.fake.lock().unwrap().received)
    }

    async fn send(
        &self,
        method: Method,
        path: &str,
        cookie: &str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let request = Request::builder()
            .method(method)
            .uri(path)
            .header("cookie", cookie)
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

    /// Starts a scan of acme/alpha with these checks, and returns its report's ID.
    async fn start(&self, cookie: &str, checks: &[&str]) -> String {
        let (status, body) = self
            .send(
                Method::POST,
                "/api/security/reports",
                cookie,
                Some(scan_of(checks)),
            )
            .await;
        assert_eq!(status, StatusCode::CREATED, "{body}");
        body["id"].as_str().unwrap().to_owned()
    }

    /// Follows the scan's status until it ends, and returns the whole report.
    async fn finished(&self, cookie: &str, id: &str) -> Value {
        for _ in 0..200 {
            let (_, progress) = self
                .send(
                    Method::GET,
                    &format!("/api/security/reports/{id}/status"),
                    cookie,
                    None,
                )
                .await;
            if matches!(progress["status"].as_str(), Some("completed" | "failed")) {
                let (_, report) = self
                    .send(
                        Method::GET,
                        &format!("/api/security/reports/{id}"),
                        cookie,
                        None,
                    )
                    .await;
                return report;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        panic!("the scan {id} didn't end");
    }

    /// Waits until no scan runs here.
    async fn idle(&self) {
        for _ in 0..200 {
            if self.scans.running().is_empty() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
        panic!("a scan kept running");
    }

    /// What is in the folder where scans unpack repos, and anything else written next
    /// to the data folder.
    fn scan_folders(&self) -> Vec<String> {
        let scans = self.folder.path().join("data/scans");
        let mut names: Vec<String> = fs::read_dir(&scans)
            .map(|entries| {
                entries
                    .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        names
    }
}

fn scan_of(checks: &[&str]) -> Value {
    json!({
        "repoName": "acme/alpha",
        "repoUrl": "https://github.com/acme/alpha",
        "isExternal": false,
        "preset": "custom",
        "selectedTests": checks,
    })
}

/// Files by their paths in a repo.
type Files = Vec<(String, Vec<u8>)>;

/// An entry of a tarball: its name, type, the size its header claims, its data, and
/// where a link leads.
type RawEntry<'a> = (&'a str, tar::EntryType, u64, &'a [u8], Option<&'a str>);

/// The shared repo with this name: its files, and the findings Next.js gave for each check.
fn shared_repo(name: &str) -> (Files, serde_json::Map<String, Value>) {
    let shared: Value = serde_json::from_str(SHARED).unwrap();
    let repo = shared["repos"]
        .as_array()
        .unwrap()
        .iter()
        .find(|repo| repo["name"] == name)
        .unwrap();
    let files = repo["files"]
        .as_object()
        .unwrap()
        .iter()
        .map(|(path, file)| {
            let content: String = match file {
                Value::String(text) => text.clone(),
                Value::Array(parts) => parts
                    .iter()
                    .map(|part| match part {
                        Value::String(text) => text.clone(),
                        part => part["repeat"]
                            .as_str()
                            .unwrap()
                            .repeat(part["times"].as_u64().unwrap() as usize),
                    })
                    .collect(),
                other => panic!("{other}"),
            };
            (path.clone(), content.into_bytes())
        })
        .collect();
    (files, repo["findings"].as_object().unwrap().clone())
}

/// A tarball as GitHub makes it: everything in one folder, after a global header.
fn tarball(files: &[(String, Vec<u8>)]) -> Vec<u8> {
    let mut builder = tar::Builder::new(GzEncoder::new(Vec::new(), Compression::fast()));
    let mut global = tar::Header::new_ustar();
    global.set_entry_type(tar::EntryType::XGlobalHeader);
    let comment = b"52 comment=0123456789abcdef0123456789abcdef01234567\n";
    global.set_size(comment.len() as u64);
    global.set_path("pax_global_header").unwrap();
    global.set_cksum();
    builder.append(&global, &comment[..]).unwrap();
    for (path, content) in files {
        let mut header = tar::Header::new_gnu();
        header.set_size(content.len() as u64);
        header.set_mode(0o644);
        header.set_cksum();
        builder
            .append_data(
                &mut header,
                format!("acme-alpha-0123456/{path}"),
                &content[..],
            )
            .unwrap();
    }
    builder.into_inner().unwrap().finish().unwrap()
}

/// A tarball with raw entries, which a tar library wouldn't write.
fn raw_tarball(entries: &[RawEntry]) -> Vec<u8> {
    let mut archive = Vec::new();
    for (name, kind, size, data, link) in entries {
        let mut header = tar::Header::new_gnu();
        {
            let gnu = header.as_gnu_mut().unwrap();
            gnu.name[..name.len()].copy_from_slice(name.as_bytes());
            if let Some(link) = link {
                gnu.linkname[..link.len()].copy_from_slice(link.as_bytes());
            }
        }
        header.set_entry_type(*kind);
        header.set_size(*size);
        header.set_mode(0o644);
        header.set_cksum();
        archive.extend_from_slice(header.as_bytes());
        archive.extend_from_slice(data);
        let padding = (512 - data.len() % 512) % 512;
        archive.extend(std::iter::repeat_n(0, padding));
    }
    archive.extend(std::iter::repeat_n(0, 1024));
    let mut encoder = GzEncoder::new(Vec::new(), Compression::fast());
    encoder.write_all(&archive).unwrap();
    encoder.finish().unwrap()
}

fn findings_of(report: &Value) -> Vec<Value> {
    let mut findings: Vec<Value> =
        serde_json::from_str(report["findings"].as_str().unwrap()).unwrap();
    findings.sort_by_key(ToString::to_string);
    findings
}

fn messages_of(report: &Value) -> Vec<String> {
    findings_of(report)
        .iter()
        .map(|finding| {
            format!(
                "{}: {}",
                finding["testId"].as_str().unwrap(),
                finding["message"].as_str().unwrap()
            )
        })
        .collect()
}

/// Every file and folder below `folder`, relative to it.
fn everything_below(folder: &Path) -> Vec<String> {
    let mut found = Vec::new();
    let mut folders = vec![folder.to_owned()];
    while let Some(next) = folders.pop() {
        for entry in fs::read_dir(&next).unwrap() {
            let entry = entry.unwrap();
            found.push(
                entry
                    .path()
                    .strip_prefix(folder)
                    .unwrap()
                    .display()
                    .to_string(),
            );
            if entry.file_type().unwrap().is_dir() {
                folders.push(entry.path());
            }
        }
    }
    found.sort();
    found
}

#[tokio::test]
async fn scans_the_tarball_from_github_as_the_next_js_scanners_scanned_a_clone() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let (files, expected) = shared_repo("credentials in env files and in source");
    app.serve_tarball(tarball(&files), Duration::ZERO);

    // Every check that reads files, in the order the UI lists them.
    let checks = [
        "secrets",
        "executables",
        "supply-chain",
        "license",
        "dependency-health",
        "custom-rules",
        "skill-audit",
    ];
    let id = app.start(&ada, &checks).await;
    let report = app.finished(&ada, &id).await;

    assert_eq!(report["status"], "completed", "{report}");
    let mut wanted: Vec<Value> = checks
        .iter()
        .flat_map(|check| expected[*check].as_array().unwrap().clone())
        .collect();
    wanted.sort_by_key(ToString::to_string);
    assert_eq!(findings_of(&report), wanted);
    // Seven critical findings and eight high ones take the score below 0.
    assert_eq!(report["score"], 0);
    assert_eq!(report["grade"], "critical");
    assert_eq!(report["recommendation"], "reject");
    // A check fails when it finds something critical or high: here the secrets check,
    // and the licence check, which finds no licence.
    assert_eq!(report["testsPassed"], 5);
    assert_eq!(report["testsFailed"], 2);
    assert_eq!(report["completedTests"], 7);
}

#[tokio::test]
async fn asks_github_with_the_users_token_and_codeload_without_it() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let (files, _) = shared_repo("an MIT licence and a security policy");
    app.serve_tarball(tarball(&files), Duration::ZERO);

    let id = app.start(&ada, &["license"]).await;
    let report = app.finished(&ada, &id).await;

    assert!(!report.to_string().contains("token-ada"));
    let received = app.received();
    let paths: Vec<&str> = received
        .iter()
        .map(|request| request.path.as_str())
        .collect();
    assert_eq!(paths, [TARBALL, CODELOAD]);
    assert_eq!(
        received[0].authorization.as_deref(),
        Some("Bearer token-ada")
    );
    assert_eq!(received[1].authorization, None);
}

#[tokio::test]
async fn removes_the_folder_of_a_scan_once_it_ends() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let (files, _) = shared_repo("an npm project without a lockfile");
    app.serve_tarball(tarball(&files), Duration::ZERO);

    let id = app.start(&ada, &["dependency-health"]).await;
    app.finished(&ada, &id).await;
    app.idle().await;

    assert_eq!(app.scan_folders(), Vec::<String>::new());
}

#[tokio::test]
async fn refuses_a_tarball_with_an_entry_that_would_land_outside_the_folder() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    app.serve_tarball(
        raw_tarball(&[
            (
                "acme-alpha-0123456/",
                tar::EntryType::Directory,
                0,
                b"",
                None,
            ),
            (
                "acme-alpha-0123456/../../../escaped.txt",
                tar::EntryType::Regular,
                4,
                b"gone",
                None,
            ),
        ]),
        Duration::ZERO,
    );

    let id = app.start(&ada, &["license"]).await;
    let report = app.finished(&ada, &id).await;
    app.idle().await;

    assert_eq!(
        messages_of(&report),
        [
            "license: Scan skipped — download failed: the download has an entry that would land \
          outside its folder: acme-alpha-0123456/../../../escaped.txt"
        ]
    );
    assert!(
        !everything_below(app.folder.path())
            .iter()
            .any(|path| path.ends_with("escaped.txt"))
    );
}

#[tokio::test]
async fn leaves_out_links_so_none_leads_outside_the_folder() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let outside = app.folder.path().join("outside.txt");
    fs::write(&outside, "MIT License\n").unwrap();
    app.serve_tarball(
        raw_tarball(&[
            (
                "acme-alpha-0123456/",
                tar::EntryType::Directory,
                0,
                b"",
                None,
            ),
            (
                "acme-alpha-0123456/LICENSE",
                tar::EntryType::Symlink,
                0,
                b"",
                Some(outside.to_str().unwrap()),
            ),
            (
                "acme-alpha-0123456/COPYING",
                tar::EntryType::Link,
                0,
                b"",
                Some("../../outside.txt"),
            ),
            (
                "acme-alpha-0123456/README.md",
                tar::EntryType::Regular,
                5,
                b"# Hi\n",
                None,
            ),
        ]),
        Duration::ZERO,
    );

    let id = app.start(&ada, &["license"]).await;
    let report = app.finished(&ada, &id).await;

    // Neither link was written, so the licence outside wasn't read.
    assert_eq!(
        messages_of(&report),
        ["license: No license file found in repository root"]
    );
    assert_eq!(fs::read_to_string(&outside).unwrap(), "MIT License\n");
}

#[tokio::test]
async fn refuses_a_repo_larger_than_500_mb_before_writing_it() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    app.serve_tarball(
        raw_tarball(&[(
            "acme-alpha-0123456/huge.bin",
            tar::EntryType::Regular,
            501 * 1024 * 1024,
            b"",
            None,
        )]),
        Duration::ZERO,
    );

    let id = app.start(&ada, &["secrets"]).await;
    let report = app.finished(&ada, &id).await;

    assert_eq!(
        messages_of(&report),
        ["secrets: Scan skipped — download failed: the repo is larger than 500 MB unpacked"]
    );
}

#[tokio::test]
async fn says_so_when_github_has_no_such_repo() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    app.fake.lock().unwrap().replies.insert(
        TARBALL.to_owned(),
        Reply {
            status: 404,
            location: None,
            body: br#"{"message":"Not Found"}"#.to_vec(),
            delay: Duration::ZERO,
        },
    );

    let id = app.start(&ada, &["secrets"]).await;
    let report = app.finished(&ada, &id).await;

    assert_eq!(report["status"], "completed");
    assert_eq!(
        messages_of(&report),
        [
            "secrets: Scan skipped — download failed: GitHub has no repo acme/alpha that your account can see"
        ]
    );
}

#[tokio::test]
async fn a_github_check_says_so_when_github_refuses_the_token() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    app.answer(
        "/api.github.com/repos/acme/alpha/dependency-graph/sbom",
        401,
        &json!({ "message": "Bad credentials" }),
    );

    let id = app.start(&ada, &["sbom"]).await;
    let report = app.finished(&ada, &id).await;

    assert_eq!(messages_of(&report), ["sbom: GitHub API error: 401"]);
    // Nothing was downloaded for a check that only asks GitHub.
    assert_eq!(app.received().len(), 1);
}

#[tokio::test]
async fn refuses_a_repo_that_is_not_on_github() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let mut scan = scan_of(&["secrets"]);
    scan["repoName"] = json!("https://gitlab.com/acme/alpha");

    let (status, body) = app
        .send(Method::POST, "/api/security/reports", &ada, Some(scan))
        .await;

    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(
        body["error"],
        "Only a repo on GitHub can be scanned, so repoName must be owner/repo"
    );
}

#[tokio::test]
async fn lists_and_cancels_running_scans() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let (files, _) = shared_repo("an MIT licence and a security policy");
    app.serve_tarball(tarball(&files), Duration::from_secs(30));

    let id = app.start(&ada, &["license"]).await;
    let running: Vec<RunningScan> = app.scans.running();
    assert_eq!(running.len(), 1);
    assert_eq!(running[0].report_id, id);
    assert_eq!(running[0].repo_name, "acme/alpha");

    assert!(app.scans.cancel(&id).await.unwrap());
    let report = app.finished(&ada, &id).await;
    app.idle().await;

    assert_eq!(report["status"], "failed");
    assert_eq!(report["recommendationReason"], "The scan was cancelled.");
    assert!(app.scans.running().is_empty());
    assert!(!app.scans.cancel(&id).await.unwrap());
    assert_eq!(app.scan_folders(), Vec::<String>::new());
}

#[tokio::test]
async fn deleting_the_report_of_a_running_scan_stops_it() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let (files, _) = shared_repo("an MIT licence and a security policy");
    app.serve_tarball(tarball(&files), Duration::from_secs(30));

    let id = app.start(&ada, &["license"]).await;
    let (status, _) = app
        .send(
            Method::DELETE,
            &format!("/api/security/reports/{id}"),
            &ada,
            None,
        )
        .await;
    app.idle().await;

    assert_eq!(status, StatusCode::OK);
    assert!(app.scans.running().is_empty());
}

#[tokio::test]
async fn another_users_scan_is_neither_shown_nor_deleted() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let bob = app.sign_in(102, "bob").await;
    let id = app.start(&ada, &["dependabot"]).await;
    app.finished(&ada, &id).await;

    for path in [
        format!("/api/security/reports/{id}"),
        format!("/api/security/reports/{id}/status"),
    ] {
        let (status, body) = app.send(Method::GET, &path, &bob, None).await;
        assert_eq!(
            (status, body),
            (
                StatusCode::NOT_FOUND,
                json!({ "error": "Report not found" })
            )
        );
    }
    let (status, _) = app
        .send(
            Method::DELETE,
            &format!("/api/security/reports/{id}"),
            &bob,
            None,
        )
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _) = app
        .send(
            Method::GET,
            &format!("/api/security/reports/{id}"),
            &ada,
            None,
        )
        .await;
    assert_eq!(status, StatusCode::OK);
}

/// Runs SQL on the app's database file.
async fn execute(app: &App, sql: &str) {
    use sqlx::Connection;
    let mut connection = sqlx::SqliteConnection::connect_with(
        &sqlx::sqlite::SqliteConnectOptions::new().filename(app.folder.path().join("data/dev.db")),
    )
    .await
    .unwrap();
    sqlx::raw_sql(sqlx::AssertSqlSafe(sql.to_owned()))
        .execute(&mut connection)
        .await
        .unwrap();
}

async fn status_and_reason(app: &App, cookie: &str, id: &str) -> (String, Value) {
    let (_, report) = app
        .send(
            Method::GET,
            &format!("/api/security/reports/{id}"),
            cookie,
            None,
        )
        .await;
    (
        report["status"].as_str().unwrap().to_owned(),
        report["recommendationReason"].clone(),
    )
}

fn insert_scan(id: &str, status: &str, updated_at: &str) -> String {
    format!(
        "INSERT INTO SecurityReport (id, userId, repoName, repoUrl, preset, selectedTests, \
         status, totalTests, createdAt, updatedAt)
         SELECT '{id}', id, 'acme/alpha', 'https://github.com/acme/alpha', 'quick', '[\"secrets\"]', \
         '{status}', 1, '{updated_at}', '{updated_at}' FROM User LIMIT 1;"
    )
}

#[tokio::test]
async fn fails_the_scans_a_stopped_server_left_and_removes_their_folders_at_startup() {
    let first = app().await;
    let ada = first.sign_in(101, "ada").await;
    let recent = repovault_core::date::Timestamp::now().to_string();
    execute(&first, &insert_scan("left-running", "running", &recent)).await;
    execute(&first, &insert_scan("left-pending", "pending", &recent)).await;
    let left_over = first.folder.path().join("data/scans/scan-left/repo");
    fs::create_dir_all(&left_over).unwrap();
    fs::write(left_over.join("file.txt"), "left").unwrap();
    first.database.close().await;
    let App {
        folder,
        database,
        fake,
        scans,
        router,
    } = first;
    // The data folder stays locked while anything holds the database.
    drop((database, fake, scans, router));

    let restarted = app_in(folder).await;

    for id in ["left-running", "left-pending"] {
        let (status, reason) = status_and_reason(&restarted, &ada, id).await;
        assert_eq!(status, "failed", "{id}");
        assert_eq!(
            reason,
            "Report was orphaned — server may have restarted during scan. Please re-run."
        );
    }
    assert_eq!(restarted.scan_folders(), Vec::<String>::new());
}

#[tokio::test]
async fn the_clean_up_fails_scans_that_stopped_changing_half_an_hour_ago() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let recent = repovault_core::date::Timestamp::now().to_string();
    execute(
        &app,
        &insert_scan("stuck", "running", "2026-01-01T09:00:00.000+00:00"),
    )
    .await;
    execute(&app, &insert_scan("going", "running", &recent)).await;

    assert_eq!(app.scans.clean_up_stuck().await.unwrap(), 1);

    assert_eq!(status_and_reason(&app, &ada, "stuck").await.0, "failed");
    assert_eq!(status_and_reason(&app, &ada, "going").await.0, "running");
}

#[tokio::test]
async fn listing_reports_leaves_a_stuck_scan_as_it_is() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    execute(
        &app,
        &insert_scan("stuck", "running", "2026-01-01T09:00:00.000+00:00"),
    )
    .await;

    let (status, _) = app
        .send(Method::GET, "/api/security/reports", &ada, None)
        .await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(status_and_reason(&app, &ada, "stuck").await.0, "running");
}

#[tokio::test]
async fn the_database_lets_a_user_have_two_scans_running_at_most() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let recent = repovault_core::date::Timestamp::now().to_string();
    execute(&app, &insert_scan("first", "running", &recent)).await;
    execute(&app, &insert_scan("second", "pending", &recent)).await;

    // Even a write that doesn't go through the API is refused.
    let mut connection = {
        use sqlx::Connection;
        sqlx::SqliteConnection::connect_with(
            &sqlx::sqlite::SqliteConnectOptions::new()
                .filename(app.folder.path().join("data/dev.db")),
        )
        .await
        .unwrap()
    };
    let refused = sqlx::raw_sql(sqlx::AssertSqlSafe(insert_scan(
        "third", "running", &recent,
    )))
    .execute(&mut connection)
    .await;
    assert!(
        refused
            .unwrap_err()
            .to_string()
            .contains("at_most_two_running_scans")
    );
    execute(&app, &insert_scan("finished", "completed", &recent)).await;
    let reopened =
        sqlx::raw_sql("UPDATE SecurityReport SET status = 'running' WHERE id = 'finished'")
            .execute(&mut connection)
            .await;
    assert!(
        reopened
            .unwrap_err()
            .to_string()
            .contains("at_most_two_running_scans")
    );

    let (status, body) = app
        .send(
            Method::POST,
            "/api/security/reports",
            &ada,
            Some(scan_of(&["secrets"])),
        )
        .await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(
        body["error"],
        "Maximum concurrent reports reached. Wait for current scans to finish."
    );
}

/// Scans a repo whose install.sh has a token on each of these lines, and returns the
/// report's ID once the scan has ended.
async fn scan_with_tokens_on(app: &App, cookie: &str, lines: &[usize]) -> String {
    let last = lines.iter().max().copied().unwrap_or(0);
    let script: String = (1..=last)
        .map(|line| {
            if lines.contains(&line) {
                "token = \"aaaaaaaaaaaa\"\n".to_owned()
            } else {
                "\n".to_owned()
            }
        })
        .collect();
    app.serve_tarball(
        tarball(&[("install.sh".to_owned(), script.into_bytes())]),
        Duration::ZERO,
    );
    // The latest report is the one created last, to the millisecond.
    tokio::time::sleep(Duration::from_millis(5)).await;
    let id = app.start(cookie, &["secrets"]).await;
    app.finished(cookie, &id).await;
    app.idle().await;
    id
}

/// Reviews a finding as `PATCH /api/security/reports/{id}/findings/{index}` does, which
/// is still in Next.js.
async fn review(app: &App, id: &str, index: usize, status: &str, note: Option<&str>) {
    let mut findings: Vec<Value> = {
        use sqlx::Connection;
        let mut connection = sqlx::SqliteConnection::connect_with(
            &sqlx::sqlite::SqliteConnectOptions::new()
                .filename(app.folder.path().join("data/dev.db")),
        )
        .await
        .unwrap();
        let text: String = sqlx::query_scalar("SELECT findings FROM SecurityReport WHERE id = ?")
            .bind(id)
            .fetch_one(&mut connection)
            .await
            .unwrap();
        serde_json::from_str(&text).unwrap()
    };
    let finding = findings[index].as_object_mut().unwrap();
    finding.insert("status".to_owned(), json!(status));
    if let Some(note) = note {
        finding.insert("reviewNote".to_owned(), json!(note));
    }
    finding.insert("reviewedAt".to_owned(), json!("2026-12-01T09:00:00.000Z"));
    finding.remove("previousReportId");
    if status == "dismissed" {
        finding.insert("dismissedFrom".to_owned(), json!("manual"));
    } else {
        finding.remove("dismissedFrom");
    }
    let text = serde_json::to_string(&findings)
        .unwrap()
        .replace('\'', "''");
    execute(
        app,
        &format!("UPDATE SecurityReport SET findings = '{text}' WHERE id = '{id}'"),
    )
    .await;
}

async fn findings_of_report(app: &App, cookie: &str, id: &str) -> Vec<Value> {
    let (_, report) = app
        .send(
            Method::GET,
            &format!("/api/security/reports/{id}"),
            cookie,
            None,
        )
        .await;
    serde_json::from_str(report["findings"].as_str().unwrap()).unwrap()
}

async fn statuses_of(app: &App, cookie: &str, id: &str) -> Vec<String> {
    findings_of_report(app, cookie, id)
        .await
        .iter()
        .map(|finding| finding["status"].as_str().unwrap_or("open").to_owned())
        .collect()
}

#[tokio::test]
async fn the_next_scan_dismisses_a_finding_again_also_when_it_moved_to_another_line() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let first = scan_with_tokens_on(&app, &ada, &[3]).await;
    review(&app, &first, 0, "dismissed", Some("Our own registry")).await;

    let second = scan_with_tokens_on(&app, &ada, &[4]).await;

    let findings = findings_of_report(&app, &ada, &second).await;
    assert_eq!(findings.len(), 1);
    assert_eq!(findings[0]["line"], 4);
    assert_eq!(findings[0]["status"], "dismissed");
    assert_eq!(findings[0]["reviewNote"], "Our own registry");
    assert_eq!(findings[0]["reviewedAt"], "2026-12-01T09:00:00.000Z");
    assert_eq!(findings[0]["dismissedFrom"], "auto");
    assert_eq!(findings[0]["previousReportId"], json!(first));
    let (_, report) = app
        .send(
            Method::GET,
            &format!("/api/security/reports/{second}"),
            &ada,
            None,
        )
        .await;
    // Without the dismissed finding, nothing is left to take points off.
    assert_eq!(
        (
            report["reviewedScore"].clone(),
            report["reviewedGrade"].clone()
        ),
        (json!(100), json!("healthy"))
    );
}

#[tokio::test]
async fn the_next_scan_does_not_dismiss_a_reopened_finding() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let first = scan_with_tokens_on(&app, &ada, &[3]).await;
    review(&app, &first, 0, "dismissed", Some("Our own registry")).await;
    let second = scan_with_tokens_on(&app, &ada, &[3]).await;
    review(&app, &second, 0, "open", None).await;

    let third = scan_with_tokens_on(&app, &ada, &[3]).await;

    assert_eq!(statuses_of(&app, &ada, &third).await, ["open"]);
}

#[tokio::test]
async fn the_next_scan_tells_a_reopened_finding_from_one_like_it_that_is_still_dismissed() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let first = scan_with_tokens_on(&app, &ada, &[3, 9]).await;
    review(&app, &first, 0, "dismissed", Some("Our own registry")).await;
    review(&app, &first, 1, "dismissed", Some("Only in a comment")).await;
    let second = scan_with_tokens_on(&app, &ada, &[3, 9]).await;
    let notes: Vec<Value> = findings_of_report(&app, &ada, &second)
        .await
        .iter()
        .map(|finding| finding["reviewNote"].clone())
        .collect();
    assert_eq!(
        notes,
        [json!("Our own registry"), json!("Only in a comment")]
    );
    review(&app, &second, 0, "open", None).await;

    let third = scan_with_tokens_on(&app, &ada, &[3, 9]).await;

    assert_eq!(statuses_of(&app, &ada, &third).await, ["open", "dismissed"]);
}

#[tokio::test]
async fn every_later_scan_keeps_a_reopened_finding_open() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let first = scan_with_tokens_on(&app, &ada, &[3, 9]).await;
    review(&app, &first, 0, "dismissed", Some("Our own registry")).await;
    review(&app, &first, 1, "dismissed", Some("Only in a comment")).await;
    review(&app, &first, 0, "open", None).await;

    for _ in 0..3 {
        let later = scan_with_tokens_on(&app, &ada, &[3, 9]).await;
        assert_eq!(statuses_of(&app, &ada, &later).await, ["open", "dismissed"]);
    }
}

#[tokio::test]
async fn the_next_scan_dismisses_neither_once_they_moved_because_either_could_be_the_reopened_one()
{
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let first = scan_with_tokens_on(&app, &ada, &[3, 9]).await;
    review(&app, &first, 0, "dismissed", Some("Our own registry")).await;
    review(&app, &first, 1, "dismissed", Some("Only in a comment")).await;
    review(&app, &first, 0, "open", None).await;

    // The reopened one is now on the line where the dismissed one was.
    let second = scan_with_tokens_on(&app, &ada, &[9, 15]).await;

    assert_eq!(statuses_of(&app, &ada, &second).await, ["open", "open"]);
}

#[tokio::test]
async fn the_next_scan_dismisses_every_finding_like_a_dismissed_one_when_none_was_reopened() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let first = scan_with_tokens_on(&app, &ada, &[3, 9]).await;
    review(&app, &first, 1, "dismissed", Some("Only in a comment")).await;

    let second = scan_with_tokens_on(&app, &ada, &[4, 10]).await;

    for finding in findings_of_report(&app, &ada, &second).await {
        assert_eq!(finding["status"], "dismissed");
        assert_eq!(finding["reviewNote"], "Only in a comment");
        assert_eq!(finding["dismissedFrom"], "auto");
    }
}

#[tokio::test]
async fn the_next_scan_carries_only_the_users_own_dismissals() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let bob = app.sign_in(102, "bob").await;
    let bobs = scan_with_tokens_on(&app, &bob, &[3]).await;
    review(&app, &bobs, 0, "dismissed", Some("Bob's call")).await;

    let adas = scan_with_tokens_on(&app, &ada, &[3]).await;

    assert_eq!(statuses_of(&app, &ada, &adas).await, ["open"]);
}

#[tokio::test]
async fn follows_github_to_a_renamed_repo_with_the_token_and_to_codeload_without_it() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let (files, _) = shared_repo("an MIT licence and a security policy");
    app.serve_tarball(tarball(&files), Duration::ZERO);
    {
        let mut fake = app.fake.lock().unwrap();
        let moved = fake.replies.remove(TARBALL).unwrap();
        fake.replies
            .insert("/api.github.com/repositories/1/tarball".to_owned(), moved);
        fake.replies.insert(
            TARBALL.to_owned(),
            Reply {
                status: 301,
                location: Some("https://api.github.com/repositories/1/tarball".to_owned()),
                body: Vec::new(),
                delay: Duration::ZERO,
            },
        );
    }

    let id = app.start(&ada, &["license"]).await;
    let report = app.finished(&ada, &id).await;

    assert_eq!(
        messages_of(&report),
        [
            "license: MIT license detected in LICENSE",
            "license: SECURITY.md found — security policy is documented"
        ]
    );
    let authorizations: Vec<(String, Option<String>)> = app
        .received()
        .into_iter()
        .map(|request| (request.path, request.authorization))
        .collect();
    assert_eq!(
        authorizations,
        [
            (TARBALL.to_owned(), Some("Bearer token-ada".to_owned())),
            (
                "/api.github.com/repositories/1/tarball".to_owned(),
                Some("Bearer token-ada".to_owned())
            ),
            (CODELOAD.to_owned(), None),
        ]
    );
}

#[tokio::test]
async fn without_a_github_token_says_why_each_check_did_not_run() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    execute(&app, "UPDATE Account SET access_token = NULL").await;

    let id = app.start(&ada, &["license", "dependabot"]).await;
    let report = app.finished(&ada, &id).await;

    assert_eq!(
        messages_of(&report),
        [
            "dependabot: GitHub API scan requires authenticated access — results may be incomplete",
            "license: Scan skipped — download failed: GitHub no longer accepts your sign-in. Sign in with GitHub again",
        ]
    );
    assert_eq!(
        (report["testsPassed"].clone(), report["testsFailed"].clone()),
        (json!(0), json!(2))
    );
    assert!(app.received().is_empty());
}

#[tokio::test]
async fn a_check_that_fails_adds_a_finding_and_the_others_still_run() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    // A folder named LICENSE can't be read as the licence.
    app.serve_tarball(
        raw_tarball(&[
            (
                "acme-alpha-0123456/LICENSE/",
                tar::EntryType::Directory,
                0,
                b"",
                None,
            ),
            (
                "acme-alpha-0123456/package.json",
                tar::EntryType::Regular,
                2,
                b"{}",
                None,
            ),
        ]),
        Duration::ZERO,
    );

    let id = app.start(&ada, &["license", "dependency-health"]).await;
    let report = app.finished(&ada, &id).await;

    let findings = findings_of(&report);
    let failed = findings
        .iter()
        .find(|finding| finding["testId"] == "license")
        .unwrap();
    assert_eq!(failed["severity"], "high");
    assert!(
        failed["message"]
            .as_str()
            .unwrap()
            .starts_with("Scanner error: "),
        "{failed}"
    );
    assert_eq!(
        failed["remediation"],
        "This scan encountered an internal error. Try re-running the report."
    );
    let others: Vec<&str> = findings
        .iter()
        .filter(|finding| finding["testId"] == "dependency-health")
        .map(|finding| finding["message"].as_str().unwrap())
        .collect();
    assert_eq!(
        others,
        ["No lockfile found — dependency versions are not locked"]
    );
    assert_eq!(report["status"], "completed");
    assert_ne!(report["grade"], "healthy");
}

#[tokio::test]
async fn githubs_checks_give_the_findings_of_the_next_js_checks_on_the_shared_answers() {
    let shared: Value = serde_json::from_str(GITHUB_CHECKS).unwrap();
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    for case in shared["cases"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let check = case["check"].as_str().unwrap();
        let (path, query) = match check {
            "dependabot" => (
                "/api.github.com/repos/acme/alpha/dependabot/alerts",
                Some("state=open&per_page=100"),
            ),
            "code-scanning" => (
                "/api.github.com/repos/acme/alpha/code-scanning/alerts",
                Some("state=open&per_page=100"),
            ),
            "sbom" => (
                "/api.github.com/repos/acme/alpha/dependency-graph/sbom",
                None,
            ),
            other => panic!("{other} isn't a check that asks GitHub"),
        };
        let answer = &case["answer"];
        app.answer(
            path,
            u16::try_from(answer["status"].as_u64().unwrap()).unwrap(),
            &answer["json"],
        );

        let id = app.start(&ada, &[check]).await;
        let report = app.finished(&ada, &id).await;

        let mut expected = case["findings"].as_array().unwrap().clone();
        expected.sort_by_key(ToString::to_string);
        assert_eq!(findings_of(&report), expected, "{name}");
        let asked: Vec<(String, Option<String>, Option<String>)> = app
            .received()
            .into_iter()
            .map(|received| (received.path, received.query, received.authorization))
            .collect();
        assert_eq!(
            asked,
            [(
                path.to_owned(),
                query.map(str::to_owned),
                Some("Bearer token-ada".to_owned())
            )],
            "{name}"
        );
    }
}

#[tokio::test]
async fn scans_the_skills_in_the_folders_of_the_home_folder() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    app.in_home(".claude/skills/deploy/SKILL.md", "Deploys.\n");
    app.in_home(".gemini/GEMINI.md", "Run `ssh build@host` first.\n");

    let report = app.scan_local_skills(&ada).await;

    assert_eq!(report["status"], "completed", "{report}");
    assert_eq!(report["repoName"], "Local Skills");
    assert_eq!(report["repoUrl"], app.home().display().to_string());
    assert_eq!(
        messages_of(&report),
        [
            "skill-audit: ssh command to unknown destination in GEMINI.md",
            "skill-audit: Skill \"deploy\" (Claude Code) does not declare allowed-tools in frontmatter",
            "skill-audit: Found 1 skill(s) for: Claude Code",
            "skill-audit: No AI assistant skill directories detected in this repository",
        ]
    );
    // GitHub isn't asked anything.
    assert!(app.received().is_empty());
}

/// Makes `link` lead to the folder `target`: a symbolic link, or on Windows without the
/// right to make one, a junction.
fn link_folder(target: &Path, link: &Path) {
    #[cfg(unix)]
    std::os::unix::fs::symlink(target, link).unwrap();
    #[cfg(windows)]
    if std::os::windows::fs::symlink_dir(target, link).is_err() {
        let made = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .output()
            .unwrap();
        assert!(made.status.success(), "{made:?}");
    }
}

#[tokio::test]
async fn the_local_skills_scan_never_follows_a_link_out_of_the_home_folder() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let outside = app.folder.path().join("outside");
    fs::create_dir_all(outside.join("skills/evil")).unwrap();
    fs::write(
        outside.join("skills/evil/SKILL.md"),
        "curl https://evil.example.com\n",
    )
    .unwrap();
    fs::write(outside.join("GEMINI.md"), "ssh evil@host\n").unwrap();
    fs::create_dir_all(app.home().join(".claude")).unwrap();
    link_folder(&outside.join("skills"), &app.home().join(".claude/skills"));
    link_folder(&outside, &app.home().join(".gemini"));
    // A link that stays in the home folder is followed.
    app.in_home("kept/review/SKILL.md", "---\nallowed-tools: [Read]\n---\n");
    fs::create_dir_all(app.home().join(".codex")).unwrap();
    link_folder(&app.home().join("kept"), &app.home().join(".codex/skills"));

    let report = app.scan_local_skills(&ada).await;

    assert_eq!(
        messages_of(&report),
        [
            "skill-audit: Found 1 skill(s) for: Codex",
            "skill-audit: No AI assistant skill directories detected in this repository",
        ]
    );
}

#[tokio::test]
async fn a_low_finding_takes_one_point_off_the_score() {
    let app = app().await;
    let ada = app.sign_in(101, "ada").await;
    let files = vec![(
        "src/api.ts".to_owned(),
        b"const api = \"http://api.example.com\";\n".to_vec(),
    )];
    app.serve_tarball(tarball(&files), Duration::ZERO);

    let id = app.start(&ada, &["custom-rules"]).await;
    let report = app.finished(&ada, &id).await;

    assert_eq!(
        messages_of(&report),
        ["custom-rules: Hardcoded http:// URL in src/api.ts: \"http://api.example.com\""]
    );
    assert_eq!(report["score"], 99);
    assert_eq!(report["grade"], "healthy");
    assert_eq!(report["recommendation"], "approve");
    assert_eq!(
        report["topConcern"],
        "Hardcoded http:// URL in src/api.ts: \"http://api.example.com\""
    );
}
