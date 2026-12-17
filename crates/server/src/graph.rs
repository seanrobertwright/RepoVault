//! The commit graph of a saved repo: `GET /api/sync/repo/{owner}/{name}/graph`, which the
//! repo viewer loads, and `GET /api/pages/viewer/graph`, the props of the graph page.
//!
//! Opening a graph may store where its commits go, which is derived data.

use axum::{
    Json,
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
};
use repovault_core::Database;
use serde::Deserialize;

use crate::vault::{Answer, NO_REPO, OrServerError, User, error, non_empty};

/// `GET /api/sync/repo/{owner}/{name}/graph`. Another user's repo is missing.
pub(crate) async fn of_repo(
    State(database): State<Database>,
    User(user): User,
    Path((owner, name)): Path<(String, String)>,
) -> Answer {
    graph(&database, &user, &owner, &name, NO_REPO).await
}

#[derive(Deserialize)]
pub(crate) struct GraphPage {
    owner: Option<String>,
    repo: Option<String>,
}

/// `GET /api/pages/viewer/graph?owner=&repo=`. Another user's repo is missing.
pub(crate) async fn page(
    State(database): State<Database>,
    User(user): User,
    Query(query): Query<GraphPage>,
) -> Answer {
    let (owner, repo) = (non_empty(query.owner), non_empty(query.repo));
    let (Some(owner), Some(repo)) = (&owner, &repo) else {
        let missing: Vec<&str> = [("owner", &owner), ("repo", &repo)]
            .into_iter()
            .filter(|(_, value)| value.is_none())
            .map(|(name, _)| name)
            .collect();
        return Err(error(
            StatusCode::BAD_REQUEST,
            &format!("Missing {}", missing.join(", ")),
        ));
    };
    graph(&database, &user, owner, repo, "Not found").await
}

/// The user's graph of `owner/name`, or a 404 that says `missing`. Each endpoint words
/// its 404 as Next.js did.
async fn graph(database: &Database, user: &str, owner: &str, name: &str, missing: &str) -> Answer {
    match database.graph(user, owner, name).await.or_500()? {
        Some(graph) => Ok(Json(graph).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, missing)),
    }
}
