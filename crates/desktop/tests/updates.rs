//! Updates, through the commands the UI has and the checks the app makes by itself. A local
//! server stands in for the update server, and serves a manifest signed the way a release
//! is. The installer and the dialogs are stand-ins, since the real ones end the app.

mod common;

use std::{
    io::Cursor,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    time::{Duration, Instant},
};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use minisign::{KeyAlgorithm, KeyPair};
use serde_json::{Value, json};
use tauri::{
    Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    async_runtime::block_on,
    test::{INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder},
    webview::InvokeRequest,
};
use tempfile::TempDir;
use tokio::net::TcpListener;

use repovault_core::{
    DataDir, Database, GitHubUser, Running, Shutdown,
    github::GitHub,
    security::{NewScan, Scans, Started},
};
use repovault_desktop::{
    Installer, QuitChoice, QuitPrompt, Quitting, Schedule, Update, UpdatePrompt, UpdateSource,
    Updates,
};

const PAGE: &str = "http://app.localhost/about";
const PACKAGE: &[u8] = b"the installer of a newer RepoVault";

/// A key pair like the one a release is signed with.
struct Key(KeyPair);

impl Key {
    fn new() -> Self {
        Self(KeyPair::generate_unencrypted_keypair(KeyAlgorithm::Ed25519).unwrap())
    }

    /// The public key, as the app is built with it.
    fn public(&self) -> String {
        STANDARD.encode(self.0.pk.to_box().unwrap().to_string())
    }

    /// The signature of `bytes`, as Tauri's CLI writes it in the manifest.
    fn sign(&self, bytes: &[u8]) -> String {
        let signature = minisign::sign(
            None,
            &self.0.sk,
            Cursor::new(bytes),
            Some("timestamp:1766102400\tfile:RepoVault_setup.exe"),
            Some("signature from tauri secret key"),
        )
        .unwrap();
        STANDARD.encode(signature.to_string())
    }
}

/// What the update server answers, and how often it was asked for the manifest.
#[derive(Clone, Default)]
struct Server {
    manifest: Arc<Mutex<Option<Value>>>,
    asked: Arc<AtomicUsize>,
    downloaded: Arc<AtomicUsize>,
}

async fn manifest(State(server): State<Server>) -> Response {
    server.asked.fetch_add(1, Ordering::SeqCst);
    match server.manifest.lock().unwrap().clone() {
        Some(manifest) => Json(manifest).into_response(),
        None => StatusCode::NO_CONTENT.into_response(),
    }
}

async fn package(State(server): State<Server>) -> &'static [u8] {
    server.downloaded.fetch_add(1, Ordering::SeqCst);
    PACKAGE
}

/// Starts the update server. Returns it with its address.
fn update_server() -> (Server, String) {
    let server = Server::default();
    let router = Router::new()
        .route("/latest.json", get(manifest))
        .route("/RepoVault_setup.exe", get(package))
        .with_state(server.clone());
    let listener = block_on(TcpListener::bind("127.0.0.1:0")).unwrap();
    let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    tauri::async_runtime::spawn(async move { axum::serve(listener, router).await });
    (server, address)
}

/// A manifest that offers `version`, signed with `signature`.
fn release(address: &str, version: &str, signature: &str) -> Value {
    json!({
        "version": version,
        "notes": "Faster syncs.",
        "pub_date": "2026-12-19T00:00:00Z",
        "platforms": {
            "windows-x86_64": {
                "url": format!("{address}/RepoVault_setup.exe"),
                "signature": signature,
            }
        }
    })
}

/// What the user answers in the app's dialogs, and what they were asked.
#[derive(Default)]
struct Dialogs {
    update_anyway: Mutex<Vec<bool>>,
    asked_about: Mutex<Vec<Vec<Running>>>,
    accept_offers: AtomicBool,
    offered: Mutex<Vec<(String, String)>>,
}

impl UpdatePrompt for Dialogs {
    fn offer(&self, version: &str, notes: &str) -> bool {
        let offer = (version.to_owned(), notes.to_owned());
        self.offered.lock().unwrap().push(offer);
        self.accept_offers.load(Ordering::SeqCst)
    }

    fn update_anyway(&self, running: &[Running]) -> bool {
        self.asked_about.lock().unwrap().push(running.to_vec());
        self.update_anyway.lock().unwrap().remove(0)
    }
}

impl QuitPrompt for Dialogs {
    fn ask(&self, _: &[Running]) -> QuitChoice {
        QuitChoice::KeepWorking
    }
}

/// Keeps the package it is given, and notes whether the database was closed by then.
struct Kept {
    database: Database,
    installed: Mutex<Vec<(Vec<u8>, bool)>>,
}

impl Installer for Kept {
    fn install(&self, _update: &Update, package: Vec<u8>) -> Result<(), String> {
        let closed = block_on(self.database.check()).is_err();
        self.installed.lock().unwrap().push((package, closed));
        Ok(())
    }
}

struct App {
    app: tauri::App<MockRuntime>,
    server: Server,
    address: String,
    key: Key,
    database: Database,
    scans: Scans,
    dialogs: Arc<Dialogs>,
    installer: Arc<Kept>,
    _folder: TempDir,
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

fn app() -> App {
    let (server, address) = update_server();
    app_at(server, address)
}

/// An address where nothing answers.
fn nowhere() -> String {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port())
}

/// The app, with its update server at `address`.
fn app_at(server: Server, address: String) -> App {
    let folder = tempfile::tempdir().unwrap();
    let key = Key::new();
    let (database, scans) = block_on(async {
        let database = Database::open(DataDir::open(folder.path()).unwrap(), common::field_key())
            .await
            .unwrap();
        let scans = Scans::start(database.clone(), GitHub::new(Some(silent_github().await)))
            .await
            .unwrap();
        (database, scans)
    });
    let dialogs = Arc::new(Dialogs::default());
    let installer = Arc::new(Kept {
        database: database.clone(),
        installed: Mutex::default(),
    });
    let app = repovault_desktop::configure(mock_builder())
        .build(repovault_desktop::context())
        .unwrap();
    app.manage(Quitting::new(
        Shutdown::new(database.clone(), scans.clone()),
        dialogs.clone(),
    ));
    let source = UpdateSource {
        manifest: format!("{address}/latest.json").parse().unwrap(),
        public_key: key.public(),
    };
    app.manage(Updates::new(
        Some(source),
        folder.path().join("updates.json"),
        dialogs.clone(),
        installer.clone(),
    ));
    App {
        app,
        server,
        address,
        key,
        database,
        scans,
        dialogs,
        installer,
        _folder: folder,
    }
}

impl App {
    fn window(&self) -> WebviewWindow<MockRuntime> {
        if let Some(window) = self.app.get_webview_window("main") {
            return window;
        }
        let address = WebviewUrl::CustomProtocol("http://app.localhost/".parse().unwrap());
        WebviewWindowBuilder::new(&self.app, "main", address)
            .build()
            .unwrap()
    }

    fn call(&self, command: &str, arguments: Value) -> Result<Value, Value> {
        call(&self.window(), command, arguments)
    }

    /// The settings that the app finds when it starts again.
    fn settings_after_a_restart(&self) -> Result<Value, Value> {
        let app = repovault_desktop::configure(mock_builder())
            .build(repovault_desktop::context())
            .unwrap();
        app.manage(Updates::new(
            None,
            self._folder.path().join("updates.json"),
            self.dialogs.clone(),
            self.installer.clone(),
        ));
        let address = WebviewUrl::CustomProtocol("http://app.localhost/".parse().unwrap());
        let window = WebviewWindowBuilder::new(&app, "main", address)
            .build()
            .unwrap();
        call(&window, "update_settings", json!({}))
    }

    /// Lets the app check by itself, at once and then every `every`.
    fn check_by_itself(&self, every: Duration) {
        let schedule = Schedule {
            after_launch: Duration::from_millis(20),
            every,
        };
        repovault_desktop::check_for_updates_on_schedule(self.app.handle(), schedule);
    }

    /// Starts a scan of `acme/alpha`, which runs until it is cancelled.
    fn start_scan(&self) {
        block_on(async {
            let user = GitHubUser {
                id: 101,
                login: "ada".to_owned(),
                name: None,
                email: None,
                avatar_url: None,
            };
            let user_id = self
                .database
                .sign_in_with_github(&user, &"token-ada".to_owned().into(), "repo")
                .await
                .unwrap()
                .unwrap();
            let new = NewScan {
                repo_name: Some("acme/alpha".to_owned()),
                repo_url: Some("https://github.com/acme/alpha".to_owned()),
                is_external: None,
                preset: None,
                selected_tests: Some(vec!["secrets".to_owned()]),
            };
            assert!(matches!(
                self.scans.begin(&user_id, new).await.unwrap(),
                Started::Scan(_)
            ));
        });
    }

    /// The repos of the work that the user was told about, each time they were asked.
    fn asked_about(&self) -> Vec<Vec<String>> {
        let asked = self.dialogs.asked_about.lock().unwrap();
        asked
            .iter()
            .map(|running| {
                running
                    .iter()
                    .map(|work| match work {
                        Running::Scan(scan) => scan.repo_name.clone(),
                        Running::Work(work) => panic!("only the scan runs, not {work:?}"),
                    })
                    .collect()
            })
            .collect()
    }

    fn offer(&self, version: &str) {
        let signature = self.key.sign(PACKAGE);
        *self.server.manifest.lock().unwrap() = Some(release(&self.address, version, &signature));
    }
}

fn call(
    window: &WebviewWindow<MockRuntime>,
    command: &str,
    arguments: Value,
) -> Result<Value, Value> {
    let request = InvokeRequest {
        cmd: command.into(),
        callback: tauri::ipc::CallbackFn(0),
        error: tauri::ipc::CallbackFn(1),
        url: PAGE.parse().unwrap(),
        body: arguments.into(),
        headers: Default::default(),
        invoke_key: INVOKE_KEY.to_owned(),
    };
    get_ipc_response(window, request).map(|body| body.deserialize().unwrap())
}

/// Whether `condition` holds within a few seconds.
fn eventually(condition: impl Fn() -> bool) -> bool {
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(10) {
        if condition() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    false
}

/// The version that the app was built as.
fn this_version() -> String {
    env!("CARGO_PKG_VERSION").to_owned()
}

#[test]
fn check_now_with_this_version_on_the_server_finds_no_update() {
    let app = app();
    app.offer(&this_version());

    let checked = app.call("check_for_update", json!({}));

    assert_eq!(checked, Ok(json!({ "state": "upToDate" })));
    assert_eq!(app.server.asked.load(Ordering::SeqCst), 1);
}

#[test]
fn check_now_finds_a_newer_version_with_its_notes_and_downloads_nothing() {
    let app = app();
    app.offer("9.9.9");

    let checked = app.call("check_for_update", json!({}));

    assert_eq!(
        checked,
        Ok(json!({ "state": "available", "version": "9.9.9", "notes": "Faster syncs." }))
    );
    assert_eq!(app.server.downloaded.load(Ordering::SeqCst), 0);
}

#[test]
fn without_a_connection_check_now_says_so_at_once() {
    let app = app_at(Server::default(), nowhere());

    let started = Instant::now();
    let checked = app.call("check_for_update", json!({}));

    assert_eq!(
        checked,
        Err(
            json!({ "error": "RepoVault couldn't reach the update server. Check your connection, then try again." })
        )
    );
    assert!(started.elapsed() < Duration::from_secs(10));
}

#[test]
fn update_and_restart_closes_the_database_then_installs_the_signed_package() {
    let app = app();
    app.offer("9.9.9");
    app.call("check_for_update", json!({})).unwrap();
    assert_eq!(app.server.downloaded.load(Ordering::SeqCst), 0);

    let installed = app.call("install_update", json!({}));

    assert_eq!(installed, Ok(json!({ "outcome": "installing" })));
    assert_eq!(
        *app.installer.installed.lock().unwrap(),
        vec![(PACKAGE.to_vec(), true)],
        "the package was installed after the database closed"
    );
    assert!(
        app.dialogs.asked_about.lock().unwrap().is_empty(),
        "nothing ran, so nothing was asked"
    );
    assert!(block_on(app.database.check()).is_err());
}

#[test]
fn an_update_signed_with_another_key_is_refused_and_the_app_goes_on() {
    let app = app();
    let signature = Key::new().sign(PACKAGE);
    *app.server.manifest.lock().unwrap() = Some(release(&app.address, "9.9.9", &signature));
    app.call("check_for_update", json!({})).unwrap();

    let installed = app.call("install_update", json!({}));

    assert_eq!(
        installed,
        Err(
            json!({ "error": "This update doesn't carry a valid signature from RepoVault, so it wasn't installed." })
        )
    );
    assert!(app.installer.installed.lock().unwrap().is_empty());
    assert!(
        block_on(app.database.check()).is_ok(),
        "the database is still open"
    );
}

#[test]
fn an_update_without_a_signature_is_refused_before_anything_downloads() {
    let app = app();
    let mut unsigned = release(&app.address, "9.9.9", "");
    unsigned["platforms"]["windows-x86_64"]
        .as_object_mut()
        .unwrap()
        .remove("signature");
    *app.server.manifest.lock().unwrap() = Some(unsigned);

    let checked = app.call("check_for_update", json!({}));
    let installed = app.call("install_update", json!({}));

    let refused = json!({ "error": "This update doesn't carry a valid signature from RepoVault, so it wasn't installed." });
    assert_eq!(checked, Err(refused));
    assert_eq!(
        installed,
        Err(json!({ "error": "Check for updates first." }))
    );
    assert_eq!(app.server.downloaded.load(Ordering::SeqCst), 0);
}

#[test]
fn an_update_with_an_empty_signature_is_refused() {
    let app = app();
    *app.server.manifest.lock().unwrap() = Some(release(&app.address, "9.9.9", ""));
    app.call("check_for_update", json!({})).unwrap();

    let installed = app.call("install_update", json!({}));

    assert_eq!(
        installed,
        Err(
            json!({ "error": "This update doesn't carry a valid signature from RepoVault, so it wasn't installed." })
        )
    );
    assert!(app.installer.installed.lock().unwrap().is_empty());
}

#[test]
fn while_work_runs_update_and_restart_says_so_and_keep_working_downloads_nothing() {
    let app = app();
    app.start_scan();
    app.offer("9.9.9");
    app.call("check_for_update", json!({})).unwrap();
    *app.dialogs.update_anyway.lock().unwrap() = vec![false];

    let installed = app.call("install_update", json!({}));

    assert_eq!(installed, Ok(json!({ "outcome": "keptWorking" })));
    assert_eq!(app.asked_about(), vec![vec!["acme/alpha".to_owned()]]);
    assert_eq!(app.server.downloaded.load(Ordering::SeqCst), 0);
    assert_eq!(app.scans.running().len(), 1, "the scan still runs");
    assert!(
        block_on(app.database.check()).is_ok(),
        "the database is still open"
    );
}

#[test]
fn while_work_runs_updating_anyway_stops_the_work_then_installs() {
    let app = app();
    app.start_scan();
    app.offer("9.9.9");
    app.call("check_for_update", json!({})).unwrap();
    *app.dialogs.update_anyway.lock().unwrap() = vec![true];

    let installed = app.call("install_update", json!({}));

    assert_eq!(installed, Ok(json!({ "outcome": "installing" })));
    assert_eq!(app.asked_about().len(), 1);
    assert!(app.scans.running().is_empty(), "the scan was cancelled");
    assert_eq!(
        *app.installer.installed.lock().unwrap(),
        vec![(PACKAGE.to_vec(), true)]
    );
}

#[test]
fn checking_by_itself_is_on_until_the_user_turns_it_off_and_stays_off() {
    let app = app();

    let before = app.call("update_settings", json!({}));
    let turned_off = app.call("set_automatic_updates", json!({ "automatic": false }));

    assert_eq!(before, Ok(json!({ "automatic": true, "canUpdate": true })));
    assert_eq!(
        turned_off,
        Ok(json!({ "automatic": false, "canUpdate": true }))
    );
    assert_eq!(
        app.settings_after_a_restart(),
        Ok(json!({ "automatic": false, "canUpdate": false })),
        "the choice is kept, and a build without an update server can't update"
    );
}

#[test]
fn the_app_checks_shortly_after_it_starts_and_again_on_schedule() {
    let app = app();
    app.offer(&this_version());

    app.check_by_itself(Duration::from_millis(100));

    assert!(eventually(|| app.server.asked.load(Ordering::SeqCst) >= 3));
    assert!(
        app.dialogs.offered.lock().unwrap().is_empty(),
        "there was nothing to offer"
    );
}

#[test]
fn turned_off_the_app_never_checks_by_itself_but_check_now_still_works() {
    let app = app();
    app.offer(&this_version());
    app.call("set_automatic_updates", json!({ "automatic": false }))
        .unwrap();

    app.check_by_itself(Duration::from_millis(20));
    std::thread::sleep(Duration::from_millis(500));
    assert_eq!(app.server.asked.load(Ordering::SeqCst), 0);

    let checked = app.call("check_for_update", json!({}));
    assert_eq!(checked, Ok(json!({ "state": "upToDate" })));
    assert_eq!(app.server.asked.load(Ordering::SeqCst), 1);
}

#[test]
fn an_update_found_by_itself_is_offered_and_nothing_downloads_until_the_user_agrees() {
    let app = app();
    app.offer("9.9.9");

    app.check_by_itself(Duration::from_secs(3600));

    assert!(eventually(|| !app
        .dialogs
        .offered
        .lock()
        .unwrap()
        .is_empty()));
    assert_eq!(
        *app.dialogs.offered.lock().unwrap(),
        vec![("9.9.9".to_owned(), "Faster syncs.".to_owned())]
    );
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(
        app.server.downloaded.load(Ordering::SeqCst),
        0,
        "Not now downloads nothing"
    );
    assert!(block_on(app.database.check()).is_ok());
}

#[test]
fn choosing_update_and_restart_on_an_offer_installs_the_update() {
    let app = app();
    app.offer("9.9.9");
    app.dialogs.accept_offers.store(true, Ordering::SeqCst);

    app.check_by_itself(Duration::from_secs(3600));

    assert!(eventually(|| !app
        .installer
        .installed
        .lock()
        .unwrap()
        .is_empty()));
    assert_eq!(
        *app.installer.installed.lock().unwrap(),
        vec![(PACKAGE.to_vec(), true)]
    );
}

#[test]
fn without_a_connection_checking_by_itself_bothers_nobody_and_the_app_works_on() {
    let app = app_at(Server::default(), nowhere());

    app.check_by_itself(Duration::from_millis(50));
    std::thread::sleep(Duration::from_secs(3));

    assert!(app.dialogs.offered.lock().unwrap().is_empty());
    assert!(block_on(app.database.check()).is_ok());
    assert!(app.call("update_settings", json!({})).is_ok());
}

#[test]
fn the_ui_can_use_only_the_apps_own_update_commands_not_the_plugins() {
    let app = app();
    app.offer("9.9.9");

    for command in [
        "plugin:updater|check",
        "plugin:updater|download",
        "plugin:updater|install",
        "plugin:updater|download_and_install",
    ] {
        let refused = app.call(command, json!({})).unwrap_err();
        let refused = refused.as_str().unwrap_or_default();
        assert!(refused.contains("not allowed"), "{command}: {refused}");
    }
    assert_eq!(app.server.asked.load(Ordering::SeqCst), 0);
}

#[test]
fn release_notes_come_back_as_plain_text_without_control_characters() {
    let app = app();
    let signature = app.key.sign(PACKAGE);
    let mut manifest = release(&app.address, "9.9.9", &signature);
    manifest["notes"] = json!("<img src=x onerror=alert(1)>\n\u{1b}[31mFixed\u{7} **sync**");
    *app.server.manifest.lock().unwrap() = Some(manifest);

    let checked = app.call("check_for_update", json!({})).unwrap();

    assert_eq!(
        checked["notes"],
        json!("<img src=x onerror=alert(1)>\n[31mFixed **sync**")
    );
}

#[test]
fn an_update_server_without_a_manifest_is_like_being_offline() {
    let (server, address) = update_server();
    let app = app_at(server, format!("{address}/gone"));

    let checked = app.call("check_for_update", json!({}));

    assert_eq!(
        checked,
        Err(
            json!({ "error": "RepoVault couldn't reach the update server. Check your connection, then try again." })
        )
    );
}

#[test]
fn a_build_can_update_only_with_both_a_manifest_address_and_a_public_key() {
    let manifest = "https://example.com/latest.json";

    let both = UpdateSource::built_with(Some(manifest), Some(" key \n"));

    let both = both.expect("a build with both can update");
    assert_eq!(both.manifest.as_str(), manifest);
    assert_eq!(both.public_key, "key");
    for (manifest, key) in [
        (None, Some("key")),
        (Some(manifest), None),
        (Some(" "), Some("key")),
        (Some(manifest), Some("")),
        (Some("not an address"), Some("key")),
    ] {
        assert!(UpdateSource::built_with(manifest, key).is_none());
    }
}
