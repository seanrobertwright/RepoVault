use axum::{
    Router,
    body::{Body, Bytes},
    http::{HeaderValue, StatusCode, header},
};
use http_body_util::{BodyExt, LengthLimitError, Limited};
use repovault_server::api::ErrorBody;
use tauri::http::{Request, Response, response::Parts};
use tower::ServiceExt;

/// The largest body sent through the scheme. WebView2 holds each one in memory several
/// times over, so `save_response` writes larger ones to disk.
const LARGEST_BODY: usize = 50 * 1024 * 1024;

/// Passes a request from the window to the API and the UI.
pub async fn answer(router: Router, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let response = match router.oneshot(request.map(Body::from)).await {
        Ok(response) => response,
        Err(never) => match never {},
    };
    let (parts, body) = response.into_parts();
    match Limited::new(body, LARGEST_BODY).collect().await {
        Ok(body) => Response::from_parts(parts, Bytes::into(body.to_bytes())),
        Err(error) if error.is::<LengthLimitError>() => failure(
            parts,
            "The answer is too large to show. It can only be saved to a file.",
        ),
        Err(error) => {
            tracing::error!(%error, "An answer ended early");
            failure(parts, "The answer ended early.")
        }
    }
}

/// Replaces a body that can't be sent. The headers that don't describe it still apply.
fn failure(mut parts: Parts, message: &str) -> Response<Vec<u8>> {
    parts.status = StatusCode::INTERNAL_SERVER_ERROR;
    for name in [
        header::CACHE_CONTROL,
        header::CONTENT_DISPOSITION,
        header::CONTENT_ENCODING,
        header::CONTENT_LENGTH,
        header::ETAG,
        header::LAST_MODIFIED,
    ] {
        parts.headers.remove(name);
    }
    parts.headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );
    let body = ErrorBody {
        error: message.to_owned(),
    };
    let body = serde_json::to_vec(&body).expect("an error body can be written as JSON");
    Response::from_parts(parts, body)
}
