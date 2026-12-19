//! `/api/sync/repo/{owner}/{name}`: syncing a saved repo's history from GitHub, and its
//! progress, and `/api/classify/repo/{owner}/{name}`: classifying its commits by hand. A
//! sync that brings new commits classifies them too. The commit graph that a sync fills
//! is in `graph.rs`.

use axum::{
    Json,
    extract::{FromRef, Path, State},
    http::StatusCode,
    response::IntoResponse,
};
use repovault_core::{
    Ai, ClassifyAccepted, ClassifyStart, Database, SyncAlreadyRunning, SyncStart, SyncStarted,
};

use crate::{
    github_handler::CodeState,
    vault::{Answer, NO_REPO, OrServerError, User, error},
};

/// What syncing and classifying need: the database, GitHub, and Claude for the commits.
#[derive(Clone)]
pub(crate) struct RepoWorkState {
    pub code: CodeState,
    pub ai: Ai,
}

impl FromRef<RepoWorkState> for Database {
    fn from_ref(state: &RepoWorkState) -> Self {
        state.code.database.clone()
    }
}

/// `POST /api/classify/repo/{owner}/{name}`: starts classifying the repo's commits in
/// the background and answers `202` at once, also when they are being classified already.
/// Another user's repo is missing.
pub(crate) async fn classify(
    State(state): State<RepoWorkState>,
    User(user): User,
    Path((owner, name)): Path<(String, String)>,
) -> Answer {
    let started = state
        .code
        .database
        .start_classification(state.ai, state.code.github.clone(), &user, &owner, &name)
        .await
        .or_500()?;
    match started {
        ClassifyStart::Started(repo_id) | ClassifyStart::AlreadyRunning(repo_id) => Ok((
            StatusCode::ACCEPTED,
            Json(ClassifyAccepted {
                accepted: true,
                repo_id,
            }),
        )
            .into_response()),
        ClassifyStart::NoRepo => Err(error(
            StatusCode::NOT_FOUND,
            &format!("Repo not found: {owner}/{name}"),
        )),
    }
}

/// `POST /api/sync/repo/{owner}/{name}`: starts syncing the repo in the background and
/// answers `202` at once, or `409` with the sync that is already running. Another user's
/// repo is missing.
pub(crate) async fn start(
    State(state): State<RepoWorkState>,
    User(user): User,
    Path((owner, name)): Path<(String, String)>,
) -> Answer {
    let started = state
        .code
        .database
        .start_sync(state.code.github.clone(), state.ai, &user, &owner, &name)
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
    State(state): State<RepoWorkState>,
    User(user): User,
    Path((owner, name)): Path<(String, String)>,
) -> Answer {
    match state
        .code
        .database
        .sync_status(&user, &owner, &name)
        .await
        .or_500()?
    {
        Some(status) => Ok(Json(status).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_REPO)),
    }
}
