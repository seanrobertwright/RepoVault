//! The `repovault` program, started the way a person or a container starts it.

mod common;

use std::{
    fs,
    io::Read,
    net::TcpListener,
    path::Path,
    process::{Child, Command, Output, Stdio},
    time::{Duration, Instant},
};

use repovault_core::{
    Ai, AiConfig, DataDir, Database, DefaultKeys, FieldKey, MasterKey, github::GitHub,
};
use repovault_server::{Build, Ui};
use secrecy::ExposeSecret;
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;

/// Every variable the program reads, so that a developer's own don't reach it. The
/// default AI keys are in `DefaultKeys::VARIABLES`.
const VARIABLES: [&str; 30] = [
    "REPOVAULT_DATA_DIR",
    "REPOVAULT_UI_DIR",
    "REPOVAULT_BIND_ADDRESS",
    "REPOVAULT_PORT",
    "REPOVAULT_PUBLIC_URL",
    "NEXTAUTH_URL",
    "LOG_LEVEL",
    "REPOVAULT_MASTER_KEY",
    "AI_ENCRYPTION_KEY",
    "GITHUB_CLIENT_ID",
    "GITHUB_ID",
    "GITHUB_CLIENT_SECRET",
    "GITHUB_SECRET",
    "AUTH_ALLOWED_GITHUB_LOGINS",
    "REPOVAULT_TEST_UPSTREAM_URL",
    "SEARXNG_URL",
    "REPOVAULT_CLAUDE_PATH",
    "REPOVAULT_CODEX_PATH",
    "REPOVAULT_GH_PATH",
    "LANGFUSE_BASE_URL",
    "LANGFUSE_PUBLIC_KEY",
    "LANGFUSE_SECRET_KEY",
    "DEPLOYMENT_MODE",
    // The Next.js version's, which it names when they are set.
    "DATABASE_URL",
    "NEXTAUTH_SECRET",
    "AUTH_SECRET",
    "AUTH_TRUST_HOST",
    "PYTHON_AGENT_URL",
    "PYTHON_AGENT_TOKEN",
    "CLAUDE_OAUTH_CREDENTIALS",
];

const MASTER_KEY: &str = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"; // gitleaks:allow

/// A temporary folder with a built UI in it.
fn folder() -> TempDir {
    let folder = tempfile::tempdir().unwrap();
    fs::create_dir(folder.path().join("ui")).unwrap();
    fs::write(
        folder.path().join("ui/index.html"),
        "<title>RepoVault</title>",
    )
    .unwrap();
    folder
}

fn free_port() -> String {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.local_addr().unwrap().port().to_string()
}

/// The program, set up to keep its data in `folder/data`.
fn repovault(folder: &Path, port: &str) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_repovault"));
    for name in VARIABLES
        .into_iter()
        .chain(DefaultKeys::VARIABLES.map(|(name, _)| name))
    {
        command.env_remove(name);
    }
    command.envs([
        ("REPOVAULT_DATA_DIR", folder.join("data").as_os_str()),
        ("REPOVAULT_UI_DIR", folder.join("ui").as_os_str()),
        ("REPOVAULT_PORT", port.as_ref()),
        ("GITHUB_CLIENT_ID", "client-id".as_ref()),
        ("GITHUB_CLIENT_SECRET", "client-password".as_ref()),
    ]);
    command
}

/// Runs a command that should stop by itself. One that doesn't is killed, so that the
/// test fails instead of hanging.
fn finish(command: &mut Command) -> Output {
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let deadline = Instant::now() + Duration::from_secs(20);
    while child.try_wait().unwrap().is_none() {
        if Instant::now() > deadline {
            child.kill().unwrap();
            break;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    child.wait_with_output().unwrap()
}

/// Stops the server when the test ends, however it ends.
struct Server(Child);

impl Server {
    /// Starts the program and waits until its healthcheck passes.
    fn start(command: &mut Command, folder: &Path, port: &str) -> Self {
        let mut server = Self(command.spawn().unwrap());
        let deadline = Instant::now() + Duration::from_secs(30);
        while !healthy(folder, port) {
            assert!(server.0.try_wait().unwrap().is_none(), "it stopped");
            assert!(Instant::now() < deadline, "it didn't become healthy");
        }
        server
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn healthy(folder: &Path, port: &str) -> bool {
    let output = finish(repovault(folder, port).arg("healthcheck"));
    output.status.success()
}

#[tokio::test]
async fn starts_with_a_new_database_and_serves_the_ui() {
    let folder = folder();
    let port = free_port();
    assert!(!healthy(folder.path(), &port), "nothing is running yet");
    let _server = Server::start(&mut repovault(folder.path(), &port), folder.path(), &port);

    let address = format!("http://127.0.0.1:{port}");
    let page = reqwest::get(format!("{address}/login")).await.unwrap();
    assert_eq!(page.text().await.unwrap(), "<title>RepoVault</title>");
    let health = reqwest::get(format!("{address}/healthz")).await.unwrap();
    assert_eq!(health.text().await.unwrap(), r#"{"status":"ok"}"#);
    assert!(folder.path().join("data/dev.db").is_file());
    assert!(folder.path().join("data/master-key").is_file());
}

/// Starts the program, stops it once it is healthy, and returns what it logged.
fn log_of_a_start(command: &mut Command, folder: &Path, port: &str) -> String {
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let deadline = Instant::now() + Duration::from_secs(30);
    while !healthy(folder, port) {
        if child.try_wait().unwrap().is_some() || Instant::now() > deadline {
            break;
        }
    }
    let _ = child.kill();
    let output = child.wait_with_output().unwrap();
    String::from_utf8(output.stdout).unwrap() + &String::from_utf8(output.stderr).unwrap()
}

#[test]
fn the_old_public_address_variable_still_works_with_a_warning() {
    let folder = folder();
    let port = free_port();
    let mut command = repovault(folder.path(), &port);
    command.env("NEXTAUTH_URL", "https://old.example.com");
    let log = log_of_a_start(&mut command, folder.path(), &port);

    let warning = log
        .lines()
        .find(|line| line.contains("NEXTAUTH_URL"))
        .unwrap_or_else(|| panic!("no warning: {log}"));
    assert!(warning.contains("WARN"), "{warning}");
    assert!(warning.contains("REPOVAULT_PUBLIC_URL"), "{warning}");
    assert!(
        log.contains("RepoVault is ready at https://old.example.com"),
        "it applies: {log}"
    );
}

#[test]
fn old_settings_that_do_nothing_are_named_in_one_line() {
    let folder = folder();
    let port = free_port();
    let mut command = repovault(folder.path(), &port);
    let old = [
        "DATABASE_URL",
        "NEXTAUTH_SECRET",
        "AUTH_SECRET",
        "AUTH_TRUST_HOST",
        "PYTHON_AGENT_URL",
        "PYTHON_AGENT_TOKEN",
    ];
    for name in old {
        command.env(name, "old-value");
    }
    // Set together with the new name, the old one does nothing either.
    command.envs([
        ("REPOVAULT_PUBLIC_URL", "http://localhost:6809"),
        ("NEXTAUTH_URL", "http://localhost:6809"),
    ]);
    let log = log_of_a_start(&mut command, folder.path(), &port);

    let lines: Vec<_> = log
        .lines()
        .filter(|line| old.iter().any(|name| line.contains(name)))
        .collect();
    assert_eq!(lines.len(), 1, "{log}");
    assert!(lines[0].contains("WARN"), "{}", lines[0]);
    for name in old.into_iter().chain(["NEXTAUTH_URL"]) {
        assert!(lines[0].contains(name), "{name}: {}", lines[0]);
    }
    assert!(!log.contains("old-value"), "values aren't printed: {log}");
}

#[test]
fn nothing_old_is_named_when_nothing_old_is_set() {
    let folder = folder();
    let port = free_port();
    let log = log_of_a_start(&mut repovault(folder.path(), &port), folder.path(), &port);
    assert!(log.contains("RepoVault is ready"), "{log}");
    // sqlx warns about any statement slower than a second, which a busy machine can be
    // while the database opens. That isn't the program warning about the environment.
    let warnings: Vec<_> = log
        .lines()
        .filter(|line| line.contains("WARN") && !line.contains("slow statement"))
        .collect();
    assert!(warnings.is_empty(), "{log}");
}

#[test]
fn claude_sign_in_in_a_variable_gets_a_warning_with_the_sign_in_command() {
    let folder = folder();
    let port = free_port();
    let mut command = repovault(folder.path(), &port);
    command.env("CLAUDE_OAUTH_CREDENTIALS", "not-to-be-printed");
    let log = log_of_a_start(&mut command, folder.path(), &port);

    let warning = log
        .lines()
        .find(|line| line.contains("CLAUDE_OAUTH_CREDENTIALS"))
        .unwrap_or_else(|| panic!("no warning: {log}"));
    assert!(warning.contains("WARN"), "{warning}");
    assert!(warning.contains("claude auth login"), "{warning}");
    assert!(!log.contains("not-to-be-printed"), "{log}");
}

/// Saves a user's AI settings with this key in a new database, where an upgrade puts the
/// key that the Next.js version shared, for its sole user.
async fn save_api_key(folder: &Path, stored: &str) {
    let database = Database::open(
        DataDir::open(&folder.join("data")).unwrap(),
        common::field_key(),
    )
    .await
    .unwrap();
    database.close().await;
    sqlx::raw_sql("INSERT INTO User (id) VALUES ('ada')")
        .execute(&mut connect(folder).await)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO ai_settings (user_id, api_key, updated_at) VALUES ('ada', ?, '2026-03-01')",
    )
    .bind(stored)
    .execute(&mut connect(folder).await)
    .await
    .unwrap();
}

async fn saved_api_key(folder: &Path) -> String {
    sqlx::query_scalar("SELECT api_key FROM ai_settings")
        .fetch_one(&mut connect(folder).await)
        .await
        .unwrap()
}

async fn connect(folder: &Path) -> SqliteConnection {
    let options = SqliteConnectOptions::new().filename(folder.join("data/dev.db"));
    SqliteConnection::connect_with(&options).await.unwrap()
}

#[tokio::test]
async fn an_old_ai_key_is_stored_again_under_the_master_key_and_never_printed() {
    let old_key = "an old key of another length";
    // Made by `encrypt` in the Next.js version's `src/lib/ai/encryption.ts`.
    let stored = "9AxZa4h3BQpL20Qaqj/lYA==:RXfjVk4sm8cE1JzeFc43hg==:PuHHK5sHh2sdcD+ouPz+bog=";
    let folder = folder();
    save_api_key(folder.path(), stored).await;

    let port = free_port();
    let mut command = repovault(folder.path(), &port);
    command
        .envs([
            ("REPOVAULT_MASTER_KEY", MASTER_KEY),
            ("AI_ENCRYPTION_KEY", old_key),
            ("LOG_LEVEL", "debug"),
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut server = Server::start(&mut command, folder.path(), &port);
    let mut printed = String::new();
    server.0.kill().unwrap();
    let (mut stdout, mut stderr) = (server.0.stdout.take(), server.0.stderr.take());
    stdout
        .as_mut()
        .unwrap()
        .read_to_string(&mut printed)
        .unwrap();
    stderr
        .as_mut()
        .unwrap()
        .read_to_string(&mut printed)
        .unwrap();

    let stored_again = saved_api_key(folder.path()).await;
    let key = FieldKey::new(&MasterKey::parse(MASTER_KEY).unwrap());
    let value = key.decrypt(&stored_again).unwrap();
    assert_eq!(value.expose_secret(), "a plain API value");

    assert!(printed.contains("RepoVault is ready"), "{printed}");
    for secret in [MASTER_KEY, old_key, "a plain API value"] {
        assert!(!printed.contains(secret), "{printed}");
    }
    assert!(!folder.path().join("data/master-key").exists());
}

#[tokio::test]
async fn a_saved_ai_key_it_cannot_decrypt_does_not_stop_it() {
    // `.env.example` sets an empty `AI_ENCRYPTION_KEY`, which means there is none.
    for old_key in ["", "a wrong key"] {
        let folder = folder();
        save_api_key(folder.path(), "not encrypted").await;
        let port = free_port();
        let mut command = repovault(folder.path(), &port);
        command.env("AI_ENCRYPTION_KEY", old_key);
        let _server = Server::start(&mut command, folder.path(), &port);
        assert_eq!(saved_api_key(folder.path()).await, "not encrypted");
    }
}

/// Runs the program with one bad setting, and returns what it printed when it stopped.
fn refusal(setup: impl FnOnce(&mut Command, &Path)) -> String {
    let folder = folder();
    let mut command = repovault(folder.path(), &free_port());
    setup(&mut command, folder.path());
    let output = finish(&mut command);
    let message = String::from_utf8(output.stderr).unwrap();
    assert_eq!(output.status.code(), Some(1), "{message}");
    message
}

#[test]
fn missing_github_credentials_stop_it() {
    for missing in ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"] {
        let message = refusal(|command, _| {
            command.env_remove(missing);
        });
        assert!(message.contains(missing), "{message}");
        assert!(
            message.contains("http://localhost:") && message.contains("/api/auth/callback/github"),
            "{message}"
        );
    }
    let message = refusal(|command, _| {
        command.env("GITHUB_CLIENT_SECRET", " ");
    });
    assert!(message.contains("GITHUB_CLIENT_SECRET"), "{message}");
}

#[tokio::test]
async fn reads_the_github_credentials_under_their_old_names() {
    let folder = folder();
    let port = free_port();
    let mut command = repovault(folder.path(), &port);
    command
        .env_remove("GITHUB_CLIENT_ID")
        .env_remove("GITHUB_CLIENT_SECRET")
        .envs([("GITHUB_ID", "old-id"), ("GITHUB_SECRET", "old-password")]);
    let _server = Server::start(&mut command, folder.path(), &port);

    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap();
    let response = client
        .get(format!("http://127.0.0.1:{port}/api/auth/signin/github"))
        .send()
        .await
        .unwrap();
    let location = response.headers()["location"].to_str().unwrap();
    assert!(location.contains("client_id=old-id"), "{location}");
}

#[tokio::test]
async fn a_changed_allowlist_ends_the_sessions_of_people_no_longer_on_it_when_it_starts() {
    let folder = folder();
    let database = Database::open(
        DataDir::open(&folder.path().join("data")).unwrap(),
        common::field_key(),
    )
    .await
    .unwrap();
    database.close().await;
    drop(database);
    sqlx::raw_sql(
        r#"INSERT INTO "User" (id, githubId) VALUES ('ada', '101'), ('grace', '102');
           INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at) VALUES
               ('hash-ada', 'ada', '2999-01-01T00:00:00.000+00:00', '2026-12-01T00:00:00.000+00:00'),
               ('hash-grace', 'grace', '2999-01-01T00:00:00.000+00:00', '2026-12-01T00:00:00.000+00:00');"#,
    )
    .execute(&mut connect(folder.path()).await)
    .await
    .unwrap();

    for (allowlist, left) in [("101, 102", ["ada", "grace"].as_slice()), ("101", &["ada"])] {
        let port = free_port();
        let mut command = repovault(folder.path(), &port);
        command.env("AUTH_ALLOWED_GITHUB_LOGINS", allowlist);
        drop(Server::start(&mut command, folder.path(), &port));
        let sessions: Vec<String> =
            sqlx::query_scalar("SELECT user_id FROM auth_session ORDER BY user_id")
                .fetch_all(&mut connect(folder.path()).await)
                .await
                .unwrap();
        assert_eq!(sessions, left, "{allowlist}");
    }
}

#[test]
fn an_empty_allowlist_stops_it_unless_it_listens_on_loopback() {
    for (name, value) in [
        ("REPOVAULT_BIND_ADDRESS", "0.0.0.0"),
        ("REPOVAULT_BIND_ADDRESS", "::"),
        ("--bind-address", "192.168.1.5"),
    ] {
        for allowlist in [None, Some(" , ")] {
            let message = refusal(|command, _| {
                if name.starts_with("--") {
                    command.args([name, value]);
                } else {
                    command.env(name, value);
                }
                if let Some(allowlist) = allowlist {
                    command.env("AUTH_ALLOWED_GITHUB_LOGINS", allowlist);
                }
            });
            assert!(
                message.contains("AUTH_ALLOWED_GITHUB_LOGINS is empty"),
                "{message}"
            );
            assert!(
                message.contains(name) && message.contains(value),
                "{message}"
            );
        }
    }
}

#[test]
fn an_allowlist_entry_that_is_not_a_github_account_stops_it() {
    for entry in ["@ada", "ada lovelace", "-1", "99999999999999999999"] {
        let message = refusal(|command, _| {
            command.env("AUTH_ALLOWED_GITHUB_LOGINS", format!("grace, {entry}"));
        });
        assert!(message.contains("AUTH_ALLOWED_GITHUB_LOGINS"), "{message}");
        assert!(message.contains(entry), "{message}");
    }
}

#[test]
fn a_test_upstream_elsewhere_is_refused() {
    let message = refusal(|command, _| {
        command.env("REPOVAULT_TEST_UPSTREAM_URL", "http://github.example.com");
    });
    assert!(message.contains("REPOVAULT_TEST_UPSTREAM_URL"), "{message}");
}

#[test]
fn an_unknown_deployment_mode_stops_it() {
    let message = refusal(|command, _| {
        command.env("DEPLOYMENT_MODE", "cloud");
    });
    assert!(message.contains("DEPLOYMENT_MODE"), "{message}");
    assert!(message.contains("local or remote"), "{message}");
}

#[test]
fn a_bad_value_stops_it_with_the_name_of_the_setting() {
    for (name, value) in [
        ("REPOVAULT_DATA_DIR", ""),
        ("REPOVAULT_UI_DIR", ""),
        ("REPOVAULT_BIND_ADDRESS", ""),
        ("REPOVAULT_BIND_ADDRESS", "localhost"),
        ("REPOVAULT_BIND_ADDRESS", "127.0.0.256"),
        ("REPOVAULT_PORT", ""),
        ("REPOVAULT_PORT", "http"),
        ("REPOVAULT_PORT", "0"),
        ("REPOVAULT_PORT", "65536"),
        ("REPOVAULT_PORT", "-1"),
        ("REPOVAULT_PUBLIC_URL", ""),
        ("REPOVAULT_PUBLIC_URL", "repovault.example.com"),
        ("REPOVAULT_PUBLIC_URL", "ftp://repovault.example.com"),
        ("REPOVAULT_PUBLIC_URL", "https://example.com/repovault"),
        ("NEXTAUTH_URL", "localhost"),
        ("LOG_LEVEL", ""),
        ("LOG_LEVEL", "loud"),
    ] {
        let message = refusal(|command, _| {
            command.envs([(name, value)]);
        });
        assert!(message.contains(name), "{name}={value:?}: {message}");
        assert!(message.contains(value), "{name}={value:?}: {message}");
    }
}

#[test]
fn a_bad_master_key_stops_it_without_being_printed() {
    let message = refusal(|command, _| {
        command.env("REPOVAULT_MASTER_KEY", "");
    });
    assert!(
        message.contains("REPOVAULT_MASTER_KEY is empty"),
        "{message}"
    );

    for value in [&MASTER_KEY[..62], "a 32-byte text, but not in hex.."] {
        let message = refusal(|command, _| {
            command.env("REPOVAULT_MASTER_KEY", value);
        });
        assert!(message.contains("REPOVAULT_MASTER_KEY"), "{message}");
        assert!(message.contains("64 hexadecimal digits"), "{message}");
        assert!(!message.contains(value), "{message}");
    }
}

#[test]
fn a_damaged_master_key_file_stops_it() {
    let message = refusal(|_, folder| {
        fs::create_dir(folder.join("data")).unwrap();
        fs::write(folder.join("data/master-key"), &MASTER_KEY[..62]).unwrap();
    });
    assert!(message.contains("master-key is damaged"), "{message}");
    assert!(!message.contains(&MASTER_KEY[..62]), "{message}");
}

#[test]
fn a_flag_wins_over_the_variable() {
    let message = refusal(|command, _| {
        command.args(["--port", "70000"]);
    });
    assert!(message.contains("--port"), "{message}");
    assert!(message.contains("70000"), "{message}");
}

#[test]
fn a_data_folder_it_cannot_write_to_stops_it() {
    let message = refusal(|command, folder| {
        fs::write(folder.join("data"), "a file, not a folder").unwrap();
        command.arg("--log-level=info");
    });
    assert!(message.contains("REPOVAULT_DATA_DIR"), "{message}");
    assert!(message.contains("can't be written to"), "{message}");
    // A volume that a root container of the Node version left gets the command that gives
    // it to the image's user.
    let data = folder_of(&message);
    assert!(
        message.contains(&format!(
            "docker run --rm --user 0 --volume <volume>:{data} --entrypoint chown \
             ghcr.io/seanrobertwright/repovault:{} -R 10001:10001 {data}",
            env!("CARGO_PKG_VERSION")
        )),
        "{message}"
    );
}

/// The data folder that a refusal names.
fn folder_of(message: &str) -> String {
    let start = message.find("the data folder ").unwrap() + "the data folder ".len();
    let end = start + message[start..].find(" can't").unwrap();
    message[start..end].to_owned()
}

#[test]
fn a_missing_ui_stops_it() {
    let message = refusal(|_, folder| fs::remove_file(folder.join("ui/index.html")).unwrap());
    assert!(message.contains("REPOVAULT_UI_DIR"), "{message}");
}

#[test]
fn a_folder_from_a_flag_is_refused_with_the_name_of_the_flag() {
    for (flag, variable) in [
        ("--data-dir", "REPOVAULT_DATA_DIR"),
        ("--ui-dir", "REPOVAULT_UI_DIR"),
    ] {
        let message = refusal(|command, folder| {
            command.arg(flag).arg(folder.join("ui/index.html"));
        });
        assert!(message.contains(flag), "{message}");
        assert!(!message.contains(variable), "{message}");
    }
}

#[test]
fn a_port_in_use_stops_it() {
    let taken = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = taken.local_addr().unwrap().port().to_string();
    let message = refusal(|command, _| {
        command.args(["--port", &port]);
    });
    assert!(message.contains("REPOVAULT_BIND_ADDRESS"), "{message}");
    assert!(message.contains("--port"), "{message}");
    assert!(message.contains(&port), "{message}");
}

#[tokio::test(flavor = "multi_thread")]
async fn the_healthcheck_fails_when_the_database_does_not_answer() {
    let folder = folder();
    let database = Database::open(
        DataDir::open(&folder.path().join("data")).unwrap(),
        common::field_key(),
    )
    .await
    .unwrap();
    let scans = repovault_core::security::Scans::start(database.clone(), GitHub::new(None))
        .await
        .unwrap();
    database.close().await;
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port().to_string();
    let ui = Ui::open(&folder.path().join("ui")).unwrap();
    let router = repovault_server::router(
        database.clone(),
        no_ai(&database),
        ui,
        Build::Web,
        None,
        None,
        GitHub::new(None),
        scans,
    );
    tokio::spawn(async move { axum::serve(listener, router).await });

    let output = finish(repovault(folder.path(), &port).arg("healthcheck"));
    assert_eq!(output.status.code(), Some(1));
    let message = String::from_utf8(output.stderr).unwrap();
    assert!(message.contains("database isn't answering"), "{message}");
}

/// A database with Ada (GitHub ID 101) on the allowlist and signed in with the session
/// token `ada`.
async fn ada_signed_in(folder: &Path) {
    let database = Database::open(
        DataDir::open(&folder.join("data")).unwrap(),
        common::field_key(),
    )
    .await
    .unwrap();
    sqlx::raw_sql(
        r#"INSERT INTO "User" (id, githubId) VALUES ('ada', '101');
           INSERT INTO allowlist_entry (entry, github_id) VALUES ('101', '101');"#,
    )
    .execute(&mut connect(folder).await)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at)
         VALUES (?, 'ada', '2999-01-01T00:00:00.000+00:00', '2026-12-01T00:00:00.000+00:00')",
    )
    .bind(hex::encode(<sha2::Sha256 as sha2::Digest>::digest(b"ada")))
    .execute(&mut connect(folder).await)
    .await
    .unwrap();
    database.close().await;
}

async fn instance_settings(port: &str) -> serde_json::Value {
    let response = reqwest::Client::new()
        .get(format!("http://127.0.0.1:{port}/api/settings/instance"))
        .header("cookie", "repovault_session=ada")
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    response.json().await.unwrap()
}

#[tokio::test]
async fn an_allowlist_saved_on_the_instance_page_lasts_when_no_variable_sets_it() {
    let folder = folder();
    ada_signed_in(folder.path()).await;
    for allowlist in [None, Some(""), Some(" , ")] {
        let port = free_port();
        let mut command = repovault(folder.path(), &port);
        if let Some(allowlist) = allowlist {
            command.env("AUTH_ALLOWED_GITHUB_LOGINS", allowlist);
        }
        let _server = Server::start(&mut command, folder.path(), &port);
        let settings = instance_settings(&port).await;
        assert_eq!(
            settings["allowlist"],
            serde_json::json!({ "entries": ["101"], "setByEnvironment": false }),
            "{allowlist:?}"
        );
        assert_eq!(settings["editable"], serde_json::json!(true));
    }
}

#[tokio::test]
async fn environment_variables_win_over_saved_instance_settings() {
    let folder = folder();
    ada_signed_in(folder.path()).await;
    // Absolute on every platform. It needn't exist yet.
    let claude = folder.path().join("bin/claude");
    let claude = claude.to_str().unwrap();
    let port = free_port();
    let mut command = repovault(folder.path(), &port);
    command.envs([
        ("AUTH_ALLOWED_GITHUB_LOGINS", "101"),
        ("SEARXNG_URL", "http://searxng:8080"),
        ("REPOVAULT_CLAUDE_PATH", claude),
        ("LANGFUSE_SECRET_KEY", "sk-lf-from-the-environment"),
        // Empty, as `.env.example` leaves it, means not set.
        ("LANGFUSE_PUBLIC_KEY", ""),
    ]);
    let _server = Server::start(&mut command, folder.path(), &port);
    let settings = instance_settings(&port).await;
    assert_eq!(
        settings["searxngUrl"],
        serde_json::json!({ "value": "http://searxng:8080", "setByEnvironment": true })
    );
    assert_eq!(
        settings["claudePath"],
        serde_json::json!({ "value": claude, "setByEnvironment": true })
    );
    assert_eq!(
        settings["langfuseSecretKey"],
        serde_json::json!({ "isSet": true, "setByEnvironment": true })
    );
    assert_eq!(
        settings["langfusePublicKey"],
        serde_json::json!({ "value": null, "setByEnvironment": false })
    );
    assert_eq!(
        settings["allowlist"]["setByEnvironment"],
        serde_json::json!(true)
    );
    assert!(!settings.to_string().contains("sk-lf-from-the-environment"));
}

#[test]
fn a_bad_instance_setting_variable_stops_it_without_printing_a_secret() {
    for (name, value) in [
        ("SEARXNG_URL", "localhost:8888"),
        ("LANGFUSE_BASE_URL", "ftp://langfuse.example"),
        ("REPOVAULT_CLAUDE_PATH", "claude"),
        ("LANGFUSE_SECRET_KEY", "sk lf secret"),
    ] {
        let message = refusal(|command, _| {
            command.env(name, value);
        });
        assert!(message.contains(name), "{message}");
        assert_eq!(
            message.contains(value),
            name != "LANGFUSE_SECRET_KEY",
            "{message}"
        );
    }
}

/// AI that the test doesn't use.
fn no_ai(database: &Database) -> Ai {
    Ai::new(
        database.clone(),
        FieldKey::new(&MasterKey::generate()),
        AiConfig::default(),
    )
}

/// A container stops the program with `SIGTERM`. It quits cleanly: the database is closed,
/// which removes its write-ahead log, and the program reports success.
#[cfg(unix)]
#[test]
fn sigterm_closes_the_database_and_stops_the_program() {
    let folder = folder();
    let port = free_port();
    let mut server = Server::start(&mut repovault(folder.path(), &port), folder.path(), &port);
    assert!(
        folder.path().join("data/dev.db-wal").exists(),
        "the database is open"
    );

    let sent = Command::new("kill")
        .args(["-TERM", &server.0.id().to_string()])
        .status()
        .unwrap();
    assert!(sent.success());
    let deadline = Instant::now() + Duration::from_secs(30);
    let status = loop {
        if let Some(status) = server.0.try_wait().unwrap() {
            break status;
        }
        assert!(Instant::now() < deadline, "it didn't stop");
        std::thread::sleep(Duration::from_millis(20));
    };

    assert!(status.success(), "it stopped cleanly: {status}");
    assert!(
        !folder.path().join("data/dev.db-wal").exists(),
        "the database was closed"
    );
}

/// Serves `router` on a port of its own, and returns its address.
async fn serve(router: axum::Router) -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    tokio::spawn(async move { axum::serve(listener, router).await });
    address
}

#[tokio::test]
async fn traces_go_to_the_langfuse_that_environment_variables_set() {
    use axum::{
        Json,
        http::HeaderMap,
        routing::{any, post},
    };
    use std::sync::{Arc, Mutex};

    let provider = serve(axum::Router::new().route(
        "/{*address}",
        post(|| async {
            Json(serde_json::json!({
                "model": "claude-sonnet-4-20250514",
                "content": [{ "type": "text", "text": "From Claude" }],
                "usage": { "input_tokens": 3, "output_tokens": 4 },
            }))
        }),
    ))
    .await;
    let received: Arc<Mutex<Vec<(String, String)>>> = Arc::default();
    let langfuse = serve(axum::Router::new().route(
        "/{*path}",
        any({
            let received = received.clone();
            move |uri: axum::http::Uri, headers: HeaderMap| async move {
                let authorization = headers["authorization"].to_str().unwrap().to_owned();
                received
                    .lock()
                    .unwrap()
                    .push((uri.path().to_owned(), authorization));
            }
        }),
    ))
    .await;

    let folder = folder();
    ada_signed_in(folder.path()).await;
    sqlx::raw_sql(
        "INSERT INTO ai_settings (user_id, provider, endpoint_url, updated_at)
         VALUES ('ada', 'anthropic', '', '2026-01-01T00:00:00.000+00:00');
         INSERT INTO instance_setting (name, value)
         VALUES ('langfuse_base_url', 'http://127.0.0.1:9'), ('langfuse_public_key', 'pk-saved');",
    )
    .execute(&mut connect(folder.path()).await)
    .await
    .unwrap();
    let port = free_port();
    let public_url = format!("http://127.0.0.1:{port}");
    let mut command = repovault(folder.path(), &port);
    command.envs([
        ("REPOVAULT_PUBLIC_URL", public_url.as_str()),
        ("REPOVAULT_TEST_UPSTREAM_URL", provider.as_str()),
        ("ANTHROPIC_API_KEY", "sk-ant-from-the-environment"),
        ("LANGFUSE_BASE_URL", langfuse.as_str()),
        ("LANGFUSE_PUBLIC_KEY", "pk-lf-env"),
        ("LANGFUSE_SECRET_KEY", "sk-lf-env"),
    ]);
    let _server = Server::start(&mut command, folder.path(), &port);

    let response = reqwest::Client::new()
        .post(format!("{public_url}/api/ai/chat"))
        .header("cookie", "repovault_session=ada")
        .header("origin", &public_url)
        .json(&serde_json::json!({
            "feature": "prSummary",
            "messages": [{ "role": "user", "content": "Hello" }],
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), 200, "{}", response.text().await.unwrap());

    let deadline = Instant::now() + Duration::from_secs(5);
    while received.lock().unwrap().is_empty() {
        assert!(Instant::now() < deadline, "Langfuse received nothing");
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    // `Basic` and the base64 of `pk-lf-env:sk-lf-env`.
    assert_eq!(
        received.lock().unwrap().clone(),
        [(
            "/api/public/otel/v1/traces".to_owned(),
            "Basic cGstbGYtZW52OnNrLWxmLWVudg==".to_owned()
        )]
    );
}

/// How many times the stub's child has written to its heartbeat file in `folder`.
#[cfg(unix)]
fn heartbeats(folder: &Path) -> usize {
    fs::read(folder.join("heartbeat")).map_or(0, |beats| beats.len())
}

#[cfg(unix)]
#[tokio::test]
async fn a_stop_signal_stops_the_server_and_every_program_it_started() {
    use serde_json::json;

    let folder = folder();
    ada_signed_in(folder.path()).await;
    // The test stand-in for the AI programs, as `claude`. Its check of a new version
    // passes, and the question starts a child and then waits for ever.
    let stub = folder.path().join("claude");
    fs::create_dir_all(&stub).unwrap();
    let claude = stub.join("claude");
    fs::copy(env!("CARGO_BIN_EXE_cli-stub"), &claude).unwrap();
    let script = json!({ "version": "2.1.340 (Claude Code)", "signed_in": true, "runs": [
        { "when": "repovault-canary", "lines": [
            { "type": "system", "subtype": "init", "tools": [] },
            { "type": "result", "subtype": "success", "is_error": false,
              "result": "I can't read files." },
        ] },
        { "child": true, "hang": true },
    ] });
    fs::write(stub.join("script.json"), script.to_string()).unwrap();

    let port = free_port();
    let address = format!("http://127.0.0.1:{port}");
    let mut command = repovault(folder.path(), &port);
    command.envs([
        ("REPOVAULT_CLAUDE_PATH", claude.as_os_str()),
        ("REPOVAULT_PUBLIC_URL", address.as_ref()),
    ]);
    let mut server = Server::start(&mut command, folder.path(), &port);

    let client = reqwest::Client::new();
    let saved = client
        .put(format!("{address}/api/settings/ai"))
        .header("cookie", "repovault_session=ada")
        .header("origin", &address)
        .json(&json!({ "provider": "claude-cli", "model": "sonnet" }))
        .send()
        .await
        .unwrap();
    assert_eq!(saved.status(), 200, "{}", saved.text().await.unwrap());
    let asked = tokio::spawn(
        client
            .post(format!("{address}/api/ai/chat"))
            .header("cookie", "repovault_session=ada")
            .header("origin", &address)
            .json(&json!({ "feature": "prSummary",
                "messages": [{ "role": "user", "content": "Hang" }] }))
            .send(),
    );
    let deadline = Instant::now() + Duration::from_secs(20);
    while heartbeats(&stub) == 0 {
        assert!(
            Instant::now() < deadline,
            "the program's child didn't start"
        );
        tokio::time::sleep(Duration::from_millis(50)).await;
    }

    let signalled = Command::new("kill")
        .args(["-TERM", &server.0.id().to_string()])
        .status()
        .unwrap();
    assert!(signalled.success());
    let deadline = Instant::now() + Duration::from_secs(20);
    let stopped = loop {
        if let Some(status) = server.0.try_wait().unwrap() {
            break status;
        }
        assert!(Instant::now() < deadline, "the server didn't stop");
        tokio::time::sleep(Duration::from_millis(50)).await;
    };
    assert!(stopped.success(), "{stopped}");
    let _ = asked.await;

    tokio::time::sleep(Duration::from_millis(500)).await;
    let before = heartbeats(&stub);
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert_eq!(
        heartbeats(&stub),
        before,
        "the program's child is still running"
    );
}
