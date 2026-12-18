//! Answers that more than one handler gives.

use axum::{
    Json,
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};

use crate::api::ErrorBody;

/// `401`, when nobody is signed in.
pub(crate) fn unauthorized() -> Response {
    let body = ErrorBody {
        error: "Unauthorized".to_owned(),
    };
    (StatusCode::UNAUTHORIZED, Json(body)).into_response()
}

/// `500`, after logging the error with what couldn't be done.
pub(crate) fn server_error(error: &repovault_core::Error, what_failed: &str) -> Response {
    tracing::error!(%error, "{what_failed}");
    let body = ErrorBody {
        error: "Internal server error".to_owned(),
    };
    (StatusCode::INTERNAL_SERVER_ERROR, Json(body)).into_response()
}

/// Marks a response as one that is never kept in a cache.
pub(crate) fn no_store(response: impl IntoResponse) -> Response {
    let mut response = response.into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}
