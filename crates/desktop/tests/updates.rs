//! Updates, through the commands the UI has and the checks the app makes by itself. A local
//! server stands in for the update server, and serves a manifest signed the way a release
//! is. The installer and the dialogs are stand-ins, since the real ones end the app.

use std::{
    io::Cursor,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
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

use repovault_core::{DataDir, Database, Running, Shutdown, github::GitHub, security::Scans};
use repovault_desktop::{
    Installer, QuitChoice, QuitPrompt, Quitting, Update, UpdatePrompt, UpdateSource, Updates,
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
}

impl UpdatePrompt for Dialogs {
    fn offer(&self, _version: &str, _notes: &str) -> bool {
        false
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
    dialogs: Arc<Dialogs>,
    installer: Arc<Kept>,
    _folder: TempDir,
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
        let database = Database::open(DataDir::open(folder.path()).unwrap())
            .await
            .unwrap();
        let scans = Scans::start(database.clone(), GitHub::new(None))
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
        Shutdown::new(database.clone(), scans),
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
        let request = InvokeRequest {
            cmd: command.into(),
            callback: tauri::ipc::CallbackFn(0),
            error: tauri::ipc::CallbackFn(1),
            url: PAGE.parse().unwrap(),
            body: arguments.into(),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_owned(),
        };
        get_ipc_response(&self.window(), request).map(|body| body.deserialize().unwrap())
    }

    fn offer(&self, version: &str) {
        let signature = self.key.sign(PACKAGE);
        *self.server.manifest.lock().unwrap() = Some(release(&self.address, version, &signature));
    }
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
