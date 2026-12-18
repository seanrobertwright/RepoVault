//! The user's GitHub notifications, with their token.

use axum::{
    Json,
    body::Bytes,
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
};
use repovault_core::notifications::NotificationFilter;
use serde::Deserialize;
use serde_json::Value;

use crate::{
    code::{CodeState, as_user, bad_request, failed, number},
    vault::{Answer, User, error, success},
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
    State(state): State<CodeState>,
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
    match github.notifications(filter).await {
        Ok(list) => Ok(Json(list).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/notifications/unread-count`: how many are unread, up to 100.
pub(crate) async fn unread_count(State(state): State<CodeState>, user: User) -> Answer {
    let github = as_user(&state, &user).await?;
    match github.unread_count().await {
        Ok(count) => Ok(Json(count).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `PATCH /api/github/notifications/{threadId}/read`: marks one thread read.
pub(crate) async fn mark_read(
    State(state): State<CodeState>,
    user: User,
    Path(thread_id): Path<String>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some(thread_id) = thread_id.parse::<i64>().ok().filter(|id| *id >= 0) else {
        return Err(bad_request("Invalid thread ID"));
    };
    match github.mark_thread_read(thread_id).await {
        Ok(read) => Ok(Json(read).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `PUT /api/github/notifications/read-all`, with `{ "repo": "owner/name" }` for one repo's
/// notifications only. A body that isn't JSON marks every notification read, as the
/// Next.js handler did.
pub(crate) async fn mark_all_read(
    State(state): State<CodeState>,
    user: User,
    body: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let body: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let repo = match body.get("repo") {
        None | Some(Value::Null) => None,
        Some(Value::String(repo)) if repo.is_empty() => None,
        Some(Value::String(repo)) => {
            let mut parts = repo.split('/');
            match (parts.next(), parts.next()) {
                (Some(owner), Some(name)) if !owner.is_empty() && !name.is_empty() => {
                    Some((owner, name))
                }
                _ => return Err(bad_request("repo must be owner/name")),
            }
        }
        Some(_) => return Err(error(StatusCode::BAD_REQUEST, "repo must be owner/name")),
    };
    match github.mark_all_read(repo).await {
        Ok(()) => Ok(success()),
        Err(failure) => Err(failed(failure)),
    }
}
