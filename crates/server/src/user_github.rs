//! What the handlers that ask GitHub with the signed-in user's token share: their state,
//! the user's GitHub client, the answers for GitHub's failures, and parameter checks.

use std::sync::Arc;

use axum::{
    Json,
    extract::FromRef,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use repovault_core::{
    Database,
    github::{AsUser, GitHub, GitHubError},
};
use serde::Serialize;

use crate::vault::{Answer, User, error, non_empty, server_error};

#[derive(Clone)]
pub(crate) struct GitHubState {
    pub database: Database,
    pub github: Arc<GitHub>,
}

impl FromRef<GitHubState> for Database {
    fn from_ref(state: &GitHubState) -> Self {
        state.database.clone()
    }
}

/// What the UI gets when the user must sign in with GitHub again. They stay signed in.
pub(crate) fn reauth_required() -> Response {
    error(StatusCode::UNAUTHORIZED, "github_reauth_required")
}

/// GitHub as the user sees it, or the answer for a user without a GitHub token.
pub(crate) async fn as_user<'a>(
    state: &'a GitHubState,
    user: &'a User,
) -> Result<AsUser<'a>, Response> {
    match state.github.as_user(&state.database, &user.0).await {
        Ok(Some(github)) => Ok(github),
        Ok(None) => Err(reauth_required()),
        Err(failure) => Err(server_error(&failure)),
    }
}

/// The answer for a failure that the handler doesn't answer itself: GitHub's own status
/// and message for a `4xx`, and otherwise a `500`.
pub(crate) fn failed(failure: GitHubError) -> Response {
    match failure {
        GitHubError::TokenRefused => reauth_required(),
        GitHubError::Refused(refusal) if (400..500).contains(&refusal.status) => {
            let status = StatusCode::from_u16(refusal.status).unwrap_or(StatusCode::BAD_REQUEST);
            error(status, &refusal.message)
        }
        GitHubError::Database(failure) => server_error(&failure),
        failure => unexpected(&failure),
    }
}

/// A `500` for a failure the user can't do anything about.
pub(crate) fn unexpected(failure: &GitHubError) -> Response {
    tracing::error!(%failure, "A request to GitHub failed");
    error(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
}

pub(crate) fn bad_request(message: &str) -> Response {
    error(StatusCode::BAD_REQUEST, message)
}

/// A whole number from `least` to `most`, or `default` when the parameter is missing.
pub(crate) fn number(text: Option<String>, default: u32, least: u32, most: u32) -> Option<u32> {
    match non_empty(text) {
        None => Some(default),
        Some(text) => text
            .parse()
            .ok()
            .filter(|number| (least..=most).contains(number)),
    }
}

/// GitHub's names: letters, digits, `_`, `.` and `-`.
pub(crate) fn is_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'.' | b'-'))
}

/// GitHub's answer as JSON, or the answer for its failure from [`failed`].
pub(crate) fn json_or_failed<T: Serialize>(answer: Result<T, GitHubError>) -> Answer {
    answer
        .map(|value| Json(value).into_response())
        .map_err(failed)
}
