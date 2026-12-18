//! `/api/sync/repo/{owner}/{name}`: syncing a saved repo's history from GitHub, and its
//! progress. The commit graph that a sync fills is in `graph.rs`.

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
};
use repovault_core::{SyncAlreadyRunning, SyncStart, SyncStarted};

use crate::{
    github_handler::CodeState,
    vault::{Answer, NO_REPO, OrServerError, User, error},
};

/// `POST /api/sync/repo/{owner}/{name}`: starts syncing the repo in the background and
/// answers `202` at once, or `409` with the sync that is already running. Another user's
/// repo is missing.
pub(crate) async fn start(
    State(state): State<CodeState>,
    User(user): User,
    Path((owner, name)): Path<(String, String)>,
) -> Answer {
    let started = state
        .database
        .start_sync(state.github.clone(), &user, &owner, &name)
        .await
        .or_500()?;
    match started {
        SyncStart::Started(job_id) => {
            Ok((StatusCode::ACCEPTED, Json(SyncStarted { job_id })).into_response())
        }
        SyncStart::AlreadyRunning(existing_job_id) => {
            let body = SyncAlreadyRunning {
                error: "Sync already in flight".to_owned(),
                existing_job_id,
            };
            Err((StatusCode::CONFLICT, Json(body)).into_response())
        }
        SyncStart::NoRepo => Err(error(
            StatusCode::NOT_FOUND,
            &format!("Repo not found: {owner}/{name}"),
        )),
    }
}

/// `GET /api/sync/repo/{owner}/{name}/status`: the repo's latest sync, or `idle` if it
/// has none. Another user's repo is missing.
pub(crate) async fn status(
    State(state): State<CodeState>,
    User(user): User,
    Path((owner, name)): Path<(String, String)>,
) -> Answer {
    match state
        .database
        .sync_status(&user, &owner, &name)
        .await
        .or_500()?
    {
        Some(status) => Ok(Json(status).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_REPO)),
    }
}
