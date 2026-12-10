//! What the window gets for the requests it sends through the app's scheme.

use axum::{
    Router,
    body::Bytes,
    extract::Request,
    http::{HeaderMap, StatusCode, header},
    response::IntoResponse,
    routing::{get, post},
};
use repovault_desktop::answer;

/// The size the app sends through the scheme at most.
const LIMIT: usize = 50 * 1024 * 1024;

fn request(method: &str, path: &str, body: &str) -> tauri::http::Request<Vec<u8>> {
    tauri::http::Request::builder()
        .method(method)
        .uri(format!("app://localhost{path}"))
        .header("x-from-the-ui", "yes")
        .body(body.into())
        .unwrap()
}

#[tokio::test]
async fn a_request_reaches_the_router_whole_and_its_response_comes_back_whole() {
    let echo = async |headers: HeaderMap, request: Request| {
        let address = request.uri().to_string();
        let from_ui = headers["x-from-the-ui"].to_str().unwrap().to_owned();
        let body = axum::body::to_bytes(request.into_body(), 100)
            .await
            .unwrap();
        (
            StatusCode::CREATED,
            [("x-from-the-router", from_ui), ("set-cookie", "a=1".into())],
            format!("{address} {}", String::from_utf8_lossy(&body)),
        )
    };
    let router = Router::new().route("/api/echo", post(echo));

    let response = answer(router, request("POST", "/api/echo?x=1", "hello")).await;
    assert_eq!(response.status(), 201);
    assert_eq!(response.headers()["x-from-the-router"], "yes");
    assert_eq!(response.headers()["set-cookie"], "a=1");
    assert_eq!(
        String::from_utf8_lossy(response.body()),
        "app://localhost/api/echo?x=1 hello"
    );
}

#[tokio::test]
async fn a_response_over_the_limit_is_replaced_by_an_error() {
    let sized = |size| {
        get(async move || {
            let headers = [
                (header::CONTENT_TYPE, "application/zip"),
                (header::CONTENT_DISPOSITION, "attachment; filename=a.zip"),
                (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            ];
            (headers, Bytes::from(vec![0; size])).into_response()
        })
    };
    let router = Router::new()
        .route("/api/at-the-limit", sized(LIMIT))
        .route("/api/over-it", sized(LIMIT + 1));

    let response = answer(router.clone(), request("GET", "/api/at-the-limit", "")).await;
    assert_eq!(
        (response.status().as_u16(), response.body().len()),
        (200, LIMIT)
    );

    let response = answer(router, request("GET", "/api/over-it", "")).await;
    assert_eq!(response.status(), 500);
    assert_eq!(
        String::from_utf8_lossy(response.body()),
        r#"{"error":"The answer is too large to show. It can only be saved to a file."}"#
    );
    assert_eq!(response.headers()["content-type"], "application/json");
    assert_eq!(response.headers()["x-content-type-options"], "nosniff");
    assert!(!response.headers().contains_key("content-disposition"));
    assert!(!response.headers().contains_key("content-length"));
}
