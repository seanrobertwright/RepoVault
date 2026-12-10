//! What the UI can ask the app to do, through the app's own configuration.

use std::{fs, path::Path};

use axum::{
    Json, Router,
    body::{Body, Bytes},
    http::{StatusCode, header},
    routing::get,
};
use repovault_desktop::Downloads;
use serde_json::{Value, json};
use tauri::{
    Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    test::{INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder},
    webview::InvokeRequest,
};
use tempfile::TempDir;

/// More than the scheme can carry.
const LARGE: usize = 60 * 1024 * 1024;

struct App {
    app: tauri::App<MockRuntime>,
    downloads: TempDir,
}

/// The app as it is configured, with another API behind it.
fn app(router: Router) -> App {
    let downloads = tempfile::tempdir().unwrap();
    let app = repovault_desktop::configure(mock_builder())
        .build(repovault_desktop::context())
        .unwrap();
    app.manage(router);
    app.manage(Downloads::new(downloads.path().to_owned()));
    App { app, downloads }
}

impl App {
    fn window(&self, label: &str) -> WebviewWindow<MockRuntime> {
        if let Some(window) = self.app.get_webview_window(label) {
            return window;
        }
        let address = WebviewUrl::CustomProtocol("http://app.localhost/".parse().unwrap());
        WebviewWindowBuilder::new(&self.app, label, address)
            .build()
            .unwrap()
    }
}

fn call(
    window: &WebviewWindow<MockRuntime>,
    page: &str,
    command: &str,
    arguments: Value,
) -> Result<Value, Value> {
    let request = InvokeRequest {
        cmd: command.into(),
        callback: tauri::ipc::CallbackFn(0),
        error: tauri::ipc::CallbackFn(1),
        url: page.parse().unwrap(),
        body: arguments.into(),
        headers: Default::default(),
        invoke_key: INVOKE_KEY.to_owned(),
    };
    get_ipc_response(window, request).map(|body| body.deserialize().unwrap())
}

const PAGE: &str = "http://app.localhost/security";

fn save(app: &App, address: &str) -> Result<Value, Value> {
    let arguments = json!({ "address": address });
    call(&app.window("main"), PAGE, "save_response", arguments)
}

fn files(folder: &Path) -> Vec<String> {
    let mut names: Vec<_> = fs::read_dir(folder)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

#[test]
fn a_response_too_large_for_the_window_is_saved_to_a_file() {
    let large = || async {
        let name = "attachment; filename=\"logs.zip\"";
        ([(header::CONTENT_DISPOSITION, name)], vec![7_u8; LARGE])
    };
    let app = app(Router::new().route("/api/logs/{id}", get(large)));

    let saved = save(&app, "/api/logs/1?owner=a").unwrap();
    let file = app.downloads.path().join("logs.zip");
    assert_eq!(saved, json!(file));
    let bytes = fs::read(&file).unwrap();
    assert!(bytes.len() == LARGE && bytes.iter().all(|byte| *byte == 7));
}

#[test]
fn a_saved_file_never_replaces_another_one() {
    let csv = || async {
        let name = "attachment; filename=report.csv";
        ([(header::CONTENT_DISPOSITION, name)], "new")
    };
    let app = app(Router::new().route("/api/report", get(csv)));
    fs::write(app.downloads.path().join("report.csv"), "old").unwrap();

    save(&app, "/api/report").unwrap();
    save(&app, "/api/report").unwrap();
    assert_eq!(
        files(app.downloads.path()),
        ["report (1).csv", "report (2).csv", "report.csv"]
    );
    let old = fs::read_to_string(app.downloads.path().join("report.csv")).unwrap();
    assert_eq!(old, "old");
}

#[test]
fn a_file_is_saved_in_the_folder_under_a_name_that_windows_accepts() {
    for (header, expected) in [
        ("attachment; filename=\"a report.zip\"", "a report.zip"),
        ("attachment; FileName=a.zip; size=3", "a.zip"),
        (
            "attachment; filename=\"x.zip\"; filename*=UTF-8''caf%C3%A9%20%E2%82%AC.zip",
            "café €.zip",
        ),
        (r#"attachment; filename="..\\..\\evil.exe""#, "evil.exe"),
        ("attachment; filename=\"../../evil.exe\"", "evil.exe"),
        ("attachment; filename=\"C:evil.exe\"", "C_evil.exe"),
        ("attachment; filename=\"a:b*c?.txt\"", "a_b_c_.txt"),
        ("attachment; filename=\"con.txt\"", "_con.txt"),
        ("attachment; filename=\"name. . \"", "name"),
        ("attachment; filename=\"..\"", "download"),
        ("attachment", "download"),
    ] {
        let file = move || async move { ([(header::CONTENT_DISPOSITION, header)], "content") };
        let app = app(Router::new().route("/api/file", get(file)));
        save(&app, "/api/file").unwrap();
        assert_eq!(files(app.downloads.path()), [expected], "{header}");
    }
}

#[test]
fn a_failed_answer_leaves_no_file() {
    let refused = || async {
        let body = Json(json!({ "error": "The artifact has expired" }));
        (StatusCode::GONE, body)
    };
    let cut_off = || async {
        let part = Ok(Bytes::from_static(b"part"));
        let parts = [part, Err(std::io::Error::other("the connection closed"))];
        Body::from_stream(futures_util::stream::iter(parts))
    };
    let app = app(Router::new()
        .route("/api/refused", get(refused))
        .route("/api/cut-off", get(cut_off))
        .route("/page", get("not the API")));

    for (address, expected) in [
        ("/api/refused", "The artifact has expired"),
        (
            "/api/missing",
            "The file couldn't be loaded (404 Not Found).",
        ),
        (
            "/api/cut-off",
            "The file couldn't be saved: the connection closed",
        ),
        ("/page", "Only an address of the API can be saved."),
        (
            "http://example.com/api/file",
            "Only an address of the API can be saved.",
        ),
    ] {
        let error = save(&app, address).unwrap_err();
        assert_eq!(error, json!({ "error": expected }), "{address}");
    }
    assert!(files(app.downloads.path()).is_empty());
}

fn refused_by_the_capability(result: Result<Value, Value>) -> bool {
    let error = result.unwrap_err();
    error
        .as_str()
        .is_some_and(|text| text.contains("not allowed"))
}

/// Registered like the app's own commands, but in neither the app manifest nor the
/// capability file.
#[tauri::command]
fn unlisted() -> &'static str {
    "ran"
}

#[test]
fn a_command_that_is_not_listed_is_refused() {
    let app = repovault_desktop::configure(mock_builder())
        .invoke_handler(tauri::generate_handler![unlisted])
        .build(repovault_desktop::context())
        .unwrap();
    let address = WebviewUrl::CustomProtocol(PAGE.parse().unwrap());
    let window = WebviewWindowBuilder::new(&app, "main", address)
        .build()
        .unwrap();

    let result = call(&window, PAGE, "unlisted", json!({}));
    assert!(refused_by_the_capability(result));
}

#[test]
fn only_the_main_window_can_use_the_commands_and_only_on_the_apps_own_pages() {
    let app = app(Router::new().route("/api/file", get("content")));
    let arguments = json!({ "address": "/api/file" });
    let (main, other) = (app.window("main"), app.window("other"));

    for (window, page) in [
        (&other, PAGE),
        (&main, "https://example.com/"),
        (&main, "http://localhost/"),
    ] {
        let result = call(window, page, "save_response", arguments.clone());
        assert!(refused_by_the_capability(result), "{page}");
    }
    // Tauri's own commands aren't RepoVault's, so the main window can't use them either.
    for command in [
        "plugin:window|close",
        "plugin:event|listen",
        "plugin:webview|create_webview",
    ] {
        let result = call(&main, PAGE, command, json!({}));
        assert!(refused_by_the_capability(result), "{command}");
    }
    assert!(files(app.downloads.path()).is_empty());
    assert!(call(&main, PAGE, "save_response", arguments).is_ok());
}
