//! The user's GitHub notifications, with their token.

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
};
use repovault_core::notifications::{NotificationFilter, ReadAll};
use serde::Deserialize;
use serde_json::Value;

use crate::{
    user_github::{GitHubState, as_user, bad_request, failed, json_or_failed, number},
    vault::{Answer, User, success},
};

#[derive(Deserialize)]
pub(crate) struct ListQuery {
    all: Option<String>,
    participating: Option<String>,
    page: Option<String>,
    per_page: Option<String>,
}

/// `GET /api/github/notifications[?all][&participating][&page][&per_page]`: a page of the
/// user's notifications, the most urgent first.
pub(crate) async fn list(
    State(state): State<GitHubState>,
    user: User,
    Query(query): Query<ListQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some(page) = number(query.page, 1, 1, u32::MAX) else {
        return Err(bad_request("page must be a whole number from 1"));
    };
    let Some(per_page) = number(query.per_page, 30, 1, 100) else {
        return Err(bad_request("per_page must be a whole number from 1 to 100"));
    };
    let filter = NotificationFilter {
        all: query.all.as_deref() == Some("true"),
        participating: query.participating.as_deref() == Some("true"),
        page,
        per_page,
    };
    json_or_failed(github.notifications(filter).await)
}

/// `GET /api/github/notifications/unread-count`: how many are unread, up to 100.
pub(crate) async fn unread_count(State(state): State<GitHubState>, user: User) -> Answer {
    let github = as_user(&state, &user).await?;
    json_or_failed(github.unread_count().await)
}

/// `PATCH /api/github/notifications/{threadId}/read`: marks one thread read.
pub(crate) async fn mark_read(
    State(state): State<GitHubState>,
    user: User,
    Path(thread_id): Path<String>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some(thread_id) = thread_id.parse::<i64>().ok().filter(|id| *id >= 0) else {
        return Err(bad_request("Invalid thread ID"));
    };
    json_or_failed(github.mark_thread_read(thread_id).await)
}

/// `PUT /api/github/notifications/read-all`, with `{ "repo": "owner/name" }` for one repo's
/// notifications only. A body that isn't JSON marks every notification read, as the
/// Next.js handler did.
pub(crate) async fn mark_all_read(
    State(state): State<GitHubState>,
    user: User,
    body: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let not_owner_name = || bad_request("repo must be owner/name");
    let read_all = match serde_json::from_slice::<Value>(&body) {
        Ok(body) if body.is_object() => ReadAll::deserialize(body).map_err(|_| not_owner_name())?,
        _ => ReadAll::default(),
    };
    let repo = match read_all.repo.as_deref().filter(|repo| !repo.is_empty()) {
        None => None,
        Some(repo) => {
            let mut parts = repo.split('/');
            let owner = parts.next().filter(|owner| !owner.is_empty());
            let name = parts.next().filter(|name| !name.is_empty());
            Some(owner.zip(name).ok_or_else(not_owner_name)?)
        }
    };
    match github.mark_all_read(repo).await {
        Ok(()) => Ok(success()),
        Err(failure) => Err(failed(failure)),
    }
}
