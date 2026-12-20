//! Closing the window quits the app, and asks first while work runs. The prompt is a
//! stand-in for the system's dialog.

mod common;

use std::{
    sync::{Arc, Mutex, mpsc},
    time::Duration,
};

use repovault_core::{
    Ai, AiConfig, ClassifyStart, DataDir, Database, DefaultKeys, FieldKey, GitHubUser, MasterKey,
    Running, Shutdown, WorkKind,
    github::GitHub,
    security::{NewScan, Scans, Started},
};
use repovault_desktop::{QuitChoice, QuitPrompt, Quitting};
use tauri::{
    Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, async_runtime::block_on,
    test::mock_builder,
};
use tempfile::TempDir;
use tokio::net::TcpListener;

/// How long the test waits for the prompt. The test runtime handles one event a second.
const ASKED_WITHIN: Duration = Duration::from_secs(10);

/// Gives the test's answers in turn, and tells the test what it was asked.
struct Prompt {
    answers: Mutex<Vec<QuitChoice>>,
    asked: Mutex<mpsc::Sender<Vec<Running>>>,
}

impl QuitPrompt for Prompt {
    fn ask(&self, running: &[Running]) -> QuitChoice {
        self.asked.lock().unwrap().send(running.to_vec()).unwrap();
        self.answers.lock().unwrap().remove(0)
    }
}

struct App {
    app: tauri::App<tauri::test::MockRuntime>,
    folder_path: std::path::PathBuf,
    database: Database,
    scans: Scans,
    asked: mpsc::Receiver<Vec<Running>>,
    _folder: TempDir,
}

/// The app with its window, whose prompt gives `answers` in turn.
fn app(answers: Vec<QuitChoice>) -> App {
    let folder = tempfile::tempdir().unwrap();
    let (database, scans) = block_on(async {
        let database = Database::open(DataDir::open(folder.path()).unwrap(), common::field_key())
            .await
            .unwrap();
        let scans = Scans::start(database.clone(), GitHub::new(Some(silent_github().await)))
            .await
            .unwrap();
        (database, scans)
    });
    let (tell, asked) = mpsc::channel();
    let prompt = Prompt {
        answers: Mutex::new(answers),
        asked: Mutex::new(tell),
    };
    let app = repovault_desktop::configure(mock_builder())
        .build(repovault_desktop::context())
        .unwrap();
    app.manage(Quitting::new(
        Shutdown::new(database.clone(), scans.clone()),
        Arc::new(prompt),
    ));
    WebviewWindowBuilder::new(&app, "main", WebviewUrl::default())
        .build()
        .unwrap();
    App {
        app,
        folder_path: folder.path().to_owned(),
        database,
        scans,
        asked,
        _folder: folder,
    }
}

/// A GitHub that takes every request and never answers, so that a scan waiting for it
/// keeps running.
async fn silent_github() -> tauri::Url {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    tauri::async_runtime::spawn(async move {
        let mut held = Vec::new();
        while let Ok((socket, _)) = listener.accept().await {
            held.push(socket);
        }
    });
    address.parse().unwrap()
}

impl App {
    async fn sign_in(&self) -> String {
        let user = GitHubUser {
            id: 101,
            login: "ada".to_owned(),
            name: None,
            email: None,
            avatar_url: None,
        };
        self.database
            .sign_in_with_github(&user, &"token-ada".to_owned().into(), "repo")
            .await
            .unwrap()
            .unwrap()
    }

    /// Starts classifying the one commit of `acme/alpha`, which runs until it is
    /// cancelled, because neither GitHub nor Anthropic answers.
    fn start_classification(&self) {
        block_on(async {
            let user_id = self.sign_in().await;
            let file = self.folder_path.join("dev.db");
            let mut connection = <sqlx::SqliteConnection as sqlx::Connection>::connect_with(
                &sqlx::sqlite::SqliteConnectOptions::new().filename(file),
            )
            .await
            .unwrap();
            sqlx::raw_sql(sqlx::AssertSqlSafe(format!(
                "INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, createdAt, \
                 updatedAt) VALUES ('repo-alpha', 1, 'acme/alpha', 'alpha', 'acme', \
                 'https://github.com/acme/alpha', '{user_id}', '2026-01-01T09:00:00.000+00:00', \
                 '2026-01-01T09:00:00.000+00:00'); \
                 INSERT INTO \"Commit\" (sha, repoId, authorName, authorEmail, authoredAt, \
                 committerName, committerEmail, committedAt, message) VALUES ('sha-fix', \
                 'repo-alpha', 'Ada', 'ada@example.com', '2026-01-02T09:00:00.000+00:00', 'Ada', \
                 'ada@example.com', '2026-01-02T09:00:00.000+00:00', 'Fix the parser')"
            )))
            .execute(&mut connection)
            .await
            .unwrap();
            let silent = silent_github().await;
            let ai = Ai::new(
                self.database.clone(),
                FieldKey::new(&MasterKey::generate()),
                AiConfig {
                    default_keys: DefaultKeys::read(|name| {
                        (name == "ANTHROPIC_API_KEY").then(|| "key".to_owned())
                    }),
                    upstream: Some(silent.clone()),
                    ..AiConfig::default()
                },
            );
            let started = self
                .database
                .start_classification(
                    ai,
                    Arc::new(GitHub::new(Some(silent))),
                    &user_id,
                    "acme",
                    "alpha",
                )
                .await
                .unwrap();
            assert!(matches!(started, ClassifyStart::Started(_)));
        });
    }

    /// Starts a scan of `acme/alpha`, which runs until it is cancelled. Returns its ID.
    fn start_scan(&self) -> String {
        block_on(async {
            let user_id = self.sign_in().await;
            let new = NewScan {
                repo_name: Some("acme/alpha".to_owned()),
                repo_url: Some("https://github.com/acme/alpha".to_owned()),
                is_external: None,
                preset: None,
                selected_tests: Some(vec!["secrets".to_owned()]),
            };
            match self.scans.begin(&user_id, new).await.unwrap() {
                Started::Scan(id) => id,
                _ => panic!("the scan didn't start"),
            }
        })
    }

    /// Runs the app, closes its window once it runs, and returns when the app has ended.
    fn close_and_run(self) -> (Database, Scans, mpsc::Receiver<Vec<Running>>) {
        let Self {
            app,
            database,
            scans,
            asked,
            ..
        } = self;
        app.run(|app, event| {
            if let RunEvent::Ready = event {
                app.get_webview_window("main").unwrap().close().unwrap();
            }
            repovault_desktop::on_run_event(app, event);
        });
        (database, scans, asked)
    }
}

#[test]
fn with_nothing_running_closing_quits_at_once_and_closes_the_database() {
    let app = app(vec![]);

    let (database, _, asked) = app.close_and_run();

    assert!(asked.try_recv().is_err(), "nothing was asked");
    assert!(
        block_on(database.check()).is_err(),
        "the database is closed"
    );
}

#[test]
fn while_work_runs_closing_asks_and_keep_working_keeps_the_window_and_the_work() {
    let mut app = app(vec![QuitChoice::KeepWorking, QuitChoice::QuitAnyway]);
    let scan = app.start_scan();
    let window = app.app.get_webview_window("main").unwrap();
    let scans = app.scans.clone();
    let asked = std::mem::replace(&mut app.asked, mpsc::channel().1);
    // Once the user keeps working, notes what still runs and closes the window again.
    let watched = std::thread::spawn(move || {
        let first = asked.recv_timeout(ASKED_WITHIN).expect("closing asked");
        std::thread::sleep(Duration::from_millis(500));
        let after_keep = scans.running();
        window.close().unwrap();
        let second = asked
            .recv_timeout(ASKED_WITHIN)
            .expect("closing again asked again");
        (first, after_keep, second)
    });

    let (database, scans, _) = app.close_and_run();
    let (first, after_keep, second) = watched.join().unwrap();

    let repos: Vec<String> = first
        .into_iter()
        .map(|running| match running {
            Running::Scan(scan) => scan.repo_name,
            Running::Work(work) => panic!("only the scan runs, not {work:?}"),
        })
        .collect();
    assert_eq!(repos, vec!["acme/alpha".to_owned()]);
    assert_eq!(
        after_keep
            .into_iter()
            .map(|scan| scan.report_id)
            .collect::<Vec<_>>(),
        vec![scan.clone()],
        "Keep working left the scan running"
    );
    assert_eq!(second.len(), 1, "closing again asked again");
    assert!(scans.running().is_empty(), "Quit anyway cancelled the scan");
    assert!(
        block_on(database.check()).is_err(),
        "the database is closed"
    );
}

#[test]
fn while_commits_are_being_classified_closing_asks_and_names_the_repo() {
    let app = app(vec![QuitChoice::QuitAnyway]);
    app.start_classification();

    let (database, _, asked) = app.close_and_run();

    let asked = asked.recv_timeout(ASKED_WITHIN).expect("closing asked");
    let kinds: Vec<WorkKind> = asked
        .into_iter()
        .map(|running| match running {
            Running::Work(work) => work.kind,
            Running::Scan(scan) => panic!("only the classification runs, not {scan:?}"),
        })
        .collect();
    assert_eq!(
        kinds,
        vec![WorkKind::Classify {
            repo: "acme/alpha".to_owned()
        }]
    );
    assert!(
        database.running_work().is_empty(),
        "Quit anyway cancelled it"
    );
}
