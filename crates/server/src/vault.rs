//! What the handlers share: who is signed in, the body of a request, and the answers for
//! a missing item, bad input, nobody signed in or a failure.

use axum::{
    Json,
    body::Bytes,
    extract::{FromRef, FromRequest, FromRequestParts, Request},
    http::{HeaderValue, StatusCode, header, request::Parts},
    response::{IntoResponse, Response},
};
use repovault_core::Database;
use serde::de::DeserializeOwned;

use crate::{api::ErrorBody, cookies, sign_in::SESSION_COOKIE};

/// The ID of the signed-in user. A request without a session gets a `401`.
pub(crate) struct User(pub String);

impl<S> FromRequestParts<S> for User
where
    Database: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = Response;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let Some(token) = cookies::read(&parts.headers, SESSION_COOKIE) else {
            return Err(unauthorized());
        };
        match Database::from_ref(state).signed_in_user(token).await {
            Ok(Some(user_id)) => Ok(Self(user_id)),
            Ok(None) => Err(unauthorized()),
            Err(failure) => Err(server_error(&failure)),
        }
    }
}

/// A JSON body, whatever the request's `Content-Type` says, as the Next.js handlers
/// read it. A body that isn't JSON of this shape gets a `400`.
pub(crate) struct Body<T>(pub T);

impl<S, T> FromRequest<S> for Body<T>
where
    S: Send + Sync,
    T: DeserializeOwned,
{
    type Rejection = Response;

    async fn from_request(request: Request, state: &S) -> Result<Self, Self::Rejection> {
        let bytes = Bytes::from_request(request, state)
            .await
            .map_err(IntoResponse::into_response)?;
        parse_body(&bytes).map(Self)
    }
}

/// A JSON body read as [`Body`] reads it, for a handler that checks other things first.
pub(crate) fn parse_body<T: DeserializeOwned>(bytes: &[u8]) -> Result<T, Response> {
    serde_json::from_slice(bytes)
        .map_err(|_| error(StatusCode::BAD_REQUEST, "Invalid request body"))
}

pub(crate) use repovault_core::non_empty;

/// The answer's message when the user has no saved repo with the ID in the path.
pub(crate) const NO_REPO: &str = "Repo not found";

pub(crate) fn error(status: StatusCode, message: &str) -> Response {
    let body = ErrorBody {
        error: message.to_owned(),
    };
    (status, Json(body)).into_response()
}

/// `401`, when nobody is signed in.
pub(crate) fn unauthorized() -> Response {
    let (status, message) = UNAUTHORIZED;
    error(status, message)
}

/// The status and message of [`unauthorized`].
pub(crate) const UNAUTHORIZED: (StatusCode, &str) = (StatusCode::UNAUTHORIZED, "Unauthorized");

/// `500`, after logging the failure.
pub(crate) fn server_error(failure: &repovault_core::Error) -> Response {
    let (status, message) = failed(failure);
    error(status, message)
}

/// Logs the failure, and gives the status and message of [`server_error`].
pub(crate) fn failed(failure: &repovault_core::Error) -> (StatusCode, &'static str) {
    tracing::error!(%failure, "A request failed");
    (StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
}

/// Marks a response as one that is never kept in a cache.
pub(crate) fn no_store(response: impl IntoResponse) -> Response {
    let mut response = response.into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

/// What a handler answers with `?` on a database call.
pub(crate) type Answer = Result<Response, Response>;

/// Turns a database failure into a `500`.
pub(crate) trait OrServerError<T> {
    fn or_500(self) -> Result<T, Response>;
}

impl<T> OrServerError<T> for Result<T, repovault_core::Error> {
    fn or_500(self) -> Result<T, Response> {
        self.map_err(|failure| server_error(&failure))
    }
}

/// `{"success":true}`, which the Next.js handlers answered a change with.
pub(crate) fn success() -> Response {
    Json(crate::api::Success { success: true }).into_response()
}
