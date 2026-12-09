//! Throwaway spike: an axum `Router` served through a Tauri v2 custom URI
//! scheme on Windows/WebView2. See spike/tauri-scheme/README.md.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
    time::Instant,
};

use axum::{
    body::{Body, Bytes},
    extract::{Path, Request},
    http::{header, HeaderMap, Method, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use http_body_util::BodyExt;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{ipc::Channel, webview::DownloadEvent, Manager, WebviewUrl, WebviewWindowBuilder};
use tower::ServiceExt;

const CSP: &str = "default-src 'self'; script-src 'self'; style-src 'self'; \
img-src 'self' https: data:; connect-src 'self' ipc: http://ipc.localhost";

#[derive(Clone, Default)]
struct Log(Arc<Mutex<Vec<Value>>>);

impl Log {
    fn push(&self, v: Value) {
        self.0.lock().unwrap().push(v);
    }
    fn take(&self) -> Vec<Value> {
        self.0.lock().unwrap().clone()
    }
}

fn out_dir() -> PathBuf {
    std::env::var_os("SPIKE_OUT")
        .map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("spike-tauri-scheme"))
}

fn router(log: Log, app: tauri::AppHandle) -> Router {
    let log_report = log.clone();
    Router::new()
        .route("/", get(index))
        .route("/index.html", get(index))
        .route("/app.js", get(app_js))
        .route("/api/phase", get(phase))
        .route("/api/echo", get(echo).post(echo))
        .route("/api/status/{code}", get(status))
        .route("/api/cookie/set", get(cookie_set))
        .route("/api/cookie/check", get(cookie_check))
        .route("/api/blob/{mb}", get(blob))
        .route("/api/download/{mb}", get(download))
        .route(
            "/api/report",
            post(move |Json(mut body): Json<Value>| async move {
                body["download_events"] = Value::Array(log_report.take());
                let dir = out_dir();
                std::fs::create_dir_all(&dir).ok();
                let phase = std::env::var("SPIKE_PHASE").unwrap_or_else(|_| "1".into());
                let file = dir.join(format!("run-{phase}.json"));
                std::fs::write(&file, serde_json::to_vec_pretty(&body).unwrap()).unwrap();
                if std::env::var("SPIKE_AUTOEXIT").is_ok() {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
                        app.exit(0);
                    });
                }
                Json(json!({ "written": file.display().to_string() }))
            }),
        )
        .layer(middleware::from_fn(host_guard))
}

/// Defensive check, not the security boundary: only our own host.
async fn host_guard(req: Request, next: Next) -> Response {
    let host = req
        .uri()
        .host()
        .map(str::to_owned)
        .or_else(|| {
            req.headers()
                .get(header::HOST)
                .and_then(|h| h.to_str().ok())
                .map(str::to_owned)
        })
        .unwrap_or_default();
    if host != "localhost" && host != "app.localhost" {
        return (StatusCode::MISDIRECTED_REQUEST, format!("bad host {host:?}")).into_response();
    }
    next.run(req).await
}

async fn index() -> Response {
    (
        [
            (header::CONTENT_TYPE, "text/html; charset=utf-8"),
            (header::CONTENT_SECURITY_POLICY, CSP),
        ],
        include_str!("../ui/index.html"),
    )
        .into_response()
}

async fn app_js() -> Response {
    (
        [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
        include_str!("../ui/app.js"),
    )
        .into_response()
}

async fn phase() -> Json<Value> {
    Json(json!({ "phase": std::env::var("SPIKE_PHASE").unwrap_or_else(|_| "1".into()) }))
}

async fn echo(method: Method, headers: HeaderMap, req_uri: axum::http::Uri, body: Bytes) -> Response {
    let hdrs: serde_json::Map<String, Value> = headers
        .iter()
        .map(|(k, v)| (k.to_string(), Value::String(v.to_str().unwrap_or("?").into())))
        .collect();
    let parsed: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let status = if method == Method::POST { StatusCode::CREATED } else { StatusCode::OK };
    (
        status,
        [("x-spike", "yes"), ("cache-control", "no-store")],
        Json(json!({
            "method": method.as_str(),
            "uri": req_uri.to_string(),
            "headers": hdrs,
            "body": parsed,
        })),
    )
        .into_response()
}

async fn status(Path(code): Path<u16>) -> Response {
    let code = StatusCode::from_u16(code).unwrap_or(StatusCode::BAD_REQUEST);
    (code, [("x-spike", "status")], format!("status {code}")).into_response()
}

async fn cookie_set() -> Response {
    Response::builder()
        .header(header::SET_COOKIE, "sess=persist123; HttpOnly; Path=/; SameSite=Lax; Max-Age=86400")
        .header(header::SET_COOKIE, "sess_tmp=session456; HttpOnly; Path=/; SameSite=Lax")
        .header(header::SET_COOKIE, "sess_sec=secure789; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age=86400")
        .body(Body::from("set"))
        .unwrap()
}

async fn cookie_check(headers: HeaderMap) -> Json<Value> {
    let cookie = headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    Json(json!({ "cookie": cookie }))
}

fn payload(mb: usize) -> Vec<u8> {
    let mut v = vec![b'x'; mb * 1024 * 1024];
    if let Some(last) = v.last_mut() {
        *last = b'\n';
    }
    v
}

async fn blob(Path(mb): Path<usize>) -> Response {
    let t = Instant::now();
    let body = payload(mb);
    (
        [
            (header::CONTENT_TYPE, "application/octet-stream".to_string()),
            ("x-gen-ms".parse().unwrap(), t.elapsed().as_millis().to_string()),
        ],
        body,
    )
        .into_response()
}

async fn download(Path(mb): Path<usize>) -> Response {
    let name = format!("spike-{mb}mb.txt");
    let body = if mb == 0 { b"hello from the scheme\n".to_vec() } else { payload(mb) };
    (
        [
            (header::CONTENT_TYPE, "text/plain".to_string()),
            (header::CONTENT_DISPOSITION, format!("attachment; filename=\"{name}\"")),
        ],
        body,
    )
        .into_response()
}

#[tauri::command]
fn ping(name: String) -> String {
    format!("pong {name}")
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum ChatEvent {
    Delta { text: String },
    Done { count: u32 },
}

#[tauri::command]
async fn stream(n: u32, on_event: Channel<ChatEvent>) -> Result<(), String> {
    for i in 0..n {
        on_event
            .send(ChatEvent::Delta { text: format!("chunk-{i}") })
            .map_err(|e| e.to_string())?;
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    on_event.send(ChatEvent::Done { count: n }).map_err(|e| e.to_string())
}

fn main() {
    let log = Log::default();
    let log_dl = log.clone();

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![ping, stream])
        .register_asynchronous_uri_scheme_protocol("app", |ctx, req, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn(async move {
                let router = app.state::<Router>().inner().clone();
                let (parts, body) = req.into_parts();
                let req = axum::http::Request::from_parts(parts, Body::from(body));
                let resp = router.oneshot(req).await.expect("infallible");
                let (parts, body) = resp.into_parts();
                let bytes = body.collect().await.map(|c| c.to_bytes()).unwrap_or_default();
                responder.respond(tauri::http::Response::from_parts(parts, bytes.to_vec()));
            });
        })
        .setup(move |app| {
            app.manage(router(log.clone(), app.handle().clone()));
            let start = std::env::var("SPIKE_URL").unwrap_or_else(|_| "app://localhost/".into());
            let url = if start.starts_with("tauri://") {
                WebviewUrl::App("index.html".into())
            } else {
                WebviewUrl::CustomProtocol(start.parse()?)
            };
            let dl_dir = out_dir().join("downloads");
            std::fs::create_dir_all(&dl_dir).ok();
            WebviewWindowBuilder::new(app, "main", url)
                .title("spike: axum behind app://")
                .on_download(move |_w, event| {
                    match event {
                        DownloadEvent::Requested { url, destination } => {
                            let name = destination
                                .file_name()
                                .map(|n| n.to_owned())
                                .unwrap_or_else(|| "download.bin".into());
                            *destination = dl_dir.join(name);
                            log_dl.push(json!({ "event": "requested", "url": url.to_string(), "dest": destination.display().to_string() }));
                        }
                        DownloadEvent::Finished { url, path, success } => {
                            log_dl.push(json!({ "event": "finished", "url": url.to_string(), "path": path.map(|p| p.display().to_string()), "success": success }));
                        }
                        _ => {}
                    }
                    true
                })
                .on_navigation(|url| {
                    let ok = matches!(url.scheme(), "app" | "tauri")
                        || url.host_str().is_some_and(|h| h == "app.localhost" || h == "tauri.localhost");
                    ok
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
