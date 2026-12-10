//! The `repovault` program, started the way a person or a container starts it.

use std::{
    fs,
    net::TcpListener,
    path::Path,
    process::{Child, Command, Output, Stdio},
    time::{Duration, Instant},
};

use repovault_core::{DataDir, Database};
use repovault_server::{Build, Ui};
use tempfile::TempDir;

/// Every variable the program reads, so that a developer's own don't reach it.
const VARIABLES: [&str; 7] = [
    "REPOVAULT_DATA_DIR",
    "REPOVAULT_UI_DIR",
    "REPOVAULT_BIND_ADDRESS",
    "REPOVAULT_PORT",
    "REPOVAULT_PUBLIC_URL",
    "NEXTAUTH_URL",
    "LOG_LEVEL",
];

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
    for name in VARIABLES {
        command.env_remove(name);
    }
    command.envs([
        ("REPOVAULT_DATA_DIR", folder.join("data").as_os_str()),
        ("REPOVAULT_UI_DIR", folder.join("ui").as_os_str()),
        ("REPOVAULT_PORT", port.as_ref()),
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

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

#[tokio::test]
async fn starts_with_a_new_database_and_serves_the_ui() {
    let folder = folder();
    let port = free_port();
    let healthy = || {
        let output = finish(repovault(folder.path(), &port).arg("healthcheck"));
        output.status.success()
    };
    assert!(!healthy(), "nothing is running yet");

    let mut server = Server(repovault(folder.path(), &port).spawn().unwrap());
    let deadline = Instant::now() + Duration::from_secs(30);
    while !healthy() {
        assert!(server.0.try_wait().unwrap().is_none(), "it stopped");
        assert!(Instant::now() < deadline, "it didn't become healthy");
    }

    let address = format!("http://127.0.0.1:{port}");
    let page = reqwest::get(format!("{address}/login")).await.unwrap();
    assert_eq!(page.text().await.unwrap(), "<title>RepoVault</title>");
    let health = reqwest::get(format!("{address}/healthz")).await.unwrap();
    assert_eq!(health.text().await.unwrap(), r#"{"status":"ok"}"#);
    assert!(folder.path().join("data/dev.db").is_file());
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
    let database = Database::open(DataDir::open(&folder.path().join("data")).unwrap())
        .await
        .unwrap();
    database.close().await;
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port().to_string();
    let ui = Ui::open(&folder.path().join("ui")).unwrap();
    let router = repovault_server::router(database, ui, Build::Web);
    tokio::spawn(async move { axum::serve(listener, router).await });

    let output = finish(repovault(folder.path(), &port).arg("healthcheck"));
    assert_eq!(output.status.code(), Some(1));
    let message = String::from_utf8(output.stderr).unwrap();
    assert!(message.contains("database isn't answering"), "{message}");
}
