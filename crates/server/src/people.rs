//! People: the user's saved list of people, and what GitHub shows of people with the
//! user's token.

use axum::{
    Json,
    body::Bytes,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use repovault_core::github::GitHubError;
use serde::Deserialize;
use serde_json::Value;

use crate::{
    code::{CodeState, as_user, bad_request, failed, reauth_required},
    vault::{Answer, OrServerError, User, error, non_empty, success},
};

/// A `500` with `message`, unless GitHub refused the token.
fn failed_as(failure: &GitHubError, message: &str) -> Response {
    if matches!(failure, GitHubError::TokenRefused) {
        return reauth_required();
    }
    tracing::warn!(%failure, "{message}");
    error(StatusCode::INTERNAL_SERVER_ERROR, message)
}

/// `GET /api/user-vault`: the user's saved people, the latest first.
pub(crate) async fn saved(State(state): State<CodeState>, user: User) -> Answer {
    let users = state.database.followed_users(&user.0).await.or_500()?;
    Ok(Json(users).into_response())
}

/// `POST /api/user-vault` with `{ "login": "..." }`: follows someone on GitHub and saves
/// them. They are saved even when GitHub doesn't follow them, as the Next.js handler did.
pub(crate) async fn save(State(state): State<CodeState>, user: User, body: Bytes) -> Answer {
    let github = as_user(&state, &user).await?;
    let Ok(body) = serde_json::from_slice::<Value>(&body) else {
        return Err(bad_request("Invalid request body"));
    };
    let Some(login) = body
        .get("login")
        .and_then(Value::as_str)
        .filter(|login| !login.is_empty())
    else {
        return Err(bad_request("login is required"));
    };
    if let Err(failure) = github.follow(login).await {
        tracing::warn!(%failure, login, "GitHub didn't follow the user");
    }
    let saved = state
        .database
        .save_followed_user(&user.0, login)
        .await
        .or_500()?;
    Ok((StatusCode::CREATED, Json(saved)).into_response())
}

#[derive(Deserialize)]
pub(crate) struct LoginQuery {
    login: Option<String>,
}

/// `DELETE /api/user-vault?login=...`: stops following someone on GitHub and takes them
/// off the saved list.
pub(crate) async fn forget(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<LoginQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some(login) = non_empty(query.login) else {
        return Err(bad_request("login query parameter is required"));
    };
    if let Err(failure) = github.unfollow(&login).await {
        tracing::warn!(%failure, login, "GitHub didn't unfollow the user");
    }
    state
        .database
        .forget_followed_user(&user.0, &login)
        .await
        .or_500()?;
    Ok(success())
}

#[derive(Deserialize)]
pub(crate) struct UsersQuery {
    search: Option<String>,
    login: Option<String>,
    suggest: Option<String>,
}

/// `GET /api/github/users?search=...`, `?login=...` or `?suggest=true`: searches GitHub's
/// users, shows someone's profile, or suggests the owners of the user's saved repos.
pub(crate) async fn users(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<UsersQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    if let Some(search) = non_empty(query.search) {
        // As JavaScript counts a string's length.
        if search.encode_utf16().count() < 2 {
            return Ok(Json(repovault_core::people::UserList { users: Vec::new() }).into_response());
        }
        return match github.search_users(&search).await {
            Ok(users) => Ok(Json(users).into_response()),
            Err(failure) => Err(failed_as(&failure, "Failed to search users")),
        };
    }
    if let Some(login) = non_empty(query.login) {
        return match github.user_profile(&login).await {
            Ok(profile) => Ok(Json(profile).into_response()),
            Err(failure) => Err(failed_as(&failure, "Failed to fetch user profile")),
        };
    }
    if query.suggest.as_deref() == Some("true") {
        let owners = match state.database.unsaved_repo_owners(&user.0).await {
            Ok(owners) => owners,
            Err(failure) => {
                tracing::error!(%failure, "The owners of the saved repos couldn't be read");
                return Err(error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Failed to get suggestions",
                ));
            }
        };
        return Ok(Json(github.suggest_users(&owners).await).into_response());
    }
    Err(bad_request("Missing search, login, or suggest parameter"))
}

/// `GET /api/github/users/followers`: everyone who follows the user, from every page.
pub(crate) async fn followers(State(state): State<CodeState>, user: User) -> Answer {
    let github = as_user(&state, &user).await?;
    match github.followers().await {
        Ok(followers) => Ok(Json(followers).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/users/{login}/contributions`: someone's contribution calendar.
pub(crate) async fn contributions(
    State(state): State<CodeState>,
    user: User,
    Path(login): Path<String>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    match github.contributions(&login).await {
        Ok(calendar) => Ok(Json(calendar).into_response()),
        Err(failure) => Err(failed_as(&failure, "Failed to fetch contributions")),
    }
}
