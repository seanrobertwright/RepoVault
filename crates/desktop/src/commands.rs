//! What the UI can ask the app to do. A command also has to be listed in `build.rs`, and
//! the main window may use it only if `capabilities/main.json` allows it. Importing the
//! web version's database is in `import.rs`, and Scout's answers are in `scout.rs`.

use std::path::PathBuf;

use axum::{
    Router,
    body::Body,
    http::{HeaderValue, Request, StatusCode, Uri, header},
};
use http_body_util::{BodyExt, Limited};
use repovault_server::{DESKTOP_HOST, api::ErrorBody};
use tauri::{Runtime, State, WebviewWindow};
use tokio::{fs::File, io::AsyncWriteExt};
use tower::ServiceExt;

use crate::{Downloads, SCHEME, downloads::name_in, links::app_url};

type Failure = Box<dyn std::error::Error + Send + Sync>;

/// Saves the answer to a `GET` request for the API in the Downloads folder, however large
/// it is. Returns the file's path.
#[tauri::command]
pub async fn save_response<R: Runtime>(
    window: WebviewWindow<R>,
    router: State<'_, Router>,
    downloads: State<'_, Downloads>,
    address: String,
) -> Result<PathBuf, ErrorBody> {
    let saved = async {
        let request = request(&window, &address)?;
        save(router.inner().clone(), request, &downloads).await
    };
    saved.await.map_err(|error| {
        tracing::error!(%error, "An answer couldn't be saved");
        ErrorBody {
            error: error.to_string(),
        }
    })
}

/// Makes the request that the page would have sent, with its cookies.
fn request<R: Runtime>(window: &WebviewWindow<R>, address: &str) -> Result<Request<Body>, Failure> {
    if !address.starts_with("/api/") {
        return Err("Only an address of the API can be saved.".into());
    }
    let cookies = window.cookies_for_url(app_url())?;
    let cookies: Vec<_> = cookies
        .iter()
        .map(|one| one.stripped().to_string())
        .collect();
    let address = Uri::builder()
        .scheme(SCHEME)
        .authority(DESKTOP_HOST)
        .path_and_query(address)
        .build()?;
    let mut request = Request::get(address).body(Body::empty())?;
    if !cookies.is_empty() {
        let cookies = HeaderValue::try_from(cookies.join("; "))?;
        request.headers_mut().insert(header::COOKIE, cookies);
    }
    Ok(request)
}

async fn save(
    router: Router,
    request: Request<Body>,
    downloads: &Downloads,
) -> Result<PathBuf, Failure> {
    let (parts, body) = router.oneshot(request).await?.into_parts();
    if parts.status != StatusCode::OK {
        return Err(refusal(parts.status, body).await.into());
    }
    let not_saved = |error: Failure| format!("The file couldn't be saved: {error}");
    let disposition = parts.headers.get(header::CONTENT_DISPOSITION);
    let name = disposition
        .and_then(|value| name_in(&String::from_utf8_lossy(value.as_bytes())))
        .unwrap_or_default();
    let (file, path) = downloads
        .reserve(&name)
        .map_err(|error| not_saved(error.into()))?;
    if let Err(error) = write(body, File::from_std(file)).await {
        tokio::fs::remove_file(&path).await.ok();
        return Err(not_saved(error).into());
    }
    Ok(path)
}

async fn write(mut body: Body, mut file: File) -> Result<(), Failure> {
    while let Some(frame) = body.frame().await {
        if let Ok(bytes) = frame?.into_data() {
            file.write_all(&bytes).await?;
        }
    }
    Ok(file.sync_all().await?)
}

/// Why the API didn't answer with a file.
async fn refusal(status: StatusCode, body: Body) -> String {
    const LONGEST: usize = 64 * 1024;
    let body = Limited::new(body, LONGEST).collect().await;
    body.ok()
        .and_then(|body| serde_json::from_slice::<ErrorBody>(&body.to_bytes()).ok())
        .map_or_else(
            || format!("The file couldn't be loaded ({status})."),
            |body| body.error,
        )
}
