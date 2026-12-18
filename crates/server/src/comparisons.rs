//! `/api/compare` and the compare page.

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
};
use repovault_core::{Database, NewComparison, SavedComparison};

use crate::vault::{Answer, Body, NO_REPO, OrServerError, User, error, non_empty, success};

const NO_COMPARISON: &str = "Not found";

/// `GET /api/compare`: the user's 20 newest comparisons.
pub(crate) async fn list(State(database): State<Database>, User(user): User) -> Answer {
    let list = database.comparisons(&user).await.or_500()?;
    Ok(Json(list).into_response())
}

/// `POST /api/compare`: saves a comparison of two to four repos, each one the user saved
/// or `github:owner/name`.
pub(crate) async fn create(
    State(database): State<Database>,
    User(user): User,
    Body(new): Body<NewComparison>,
) -> Answer {
    let Some(ids) = new
        .repo_ids
        .as_ref()
        .and_then(serde_json::Value::as_array)
        .filter(|ids| (2..=4).contains(&ids.len()))
    else {
        return Err(error(StatusCode::BAD_REQUEST, "Must provide 2-4 repo IDs"));
    };
    let Some(ids) = ids
        .iter()
        .map(|id| id.as_str().map(str::to_owned))
        .collect::<Option<Vec<_>>>()
    else {
        return Err(error(StatusCode::BAD_REQUEST, "Repo IDs must be text"));
    };
    let title = non_empty(new.title.as_deref());
    match database
        .create_comparison(&user, &ids, title)
        .await
        .or_500()?
    {
        Some(comparison) => {
            Ok((StatusCode::CREATED, Json(SavedComparison { comparison })).into_response())
        }
        None => Err(error(StatusCode::NOT_FOUND, NO_REPO)),
    }
}

/// `GET /api/compare/{id}`: a comparison with its saved repos.
pub(crate) async fn detail(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    match database.comparison(&user, &id).await.or_500()? {
        Some(comparison) => Ok(Json(comparison).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_COMPARISON)),
    }
}

/// `DELETE /api/compare/{id}`: deletes a comparison. The repos in it stay saved.
pub(crate) async fn delete(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    if database.delete_comparison(&user, &id).await.or_500()? {
        Ok(success())
    } else {
        Err(error(StatusCode::NOT_FOUND, NO_COMPARISON))
    }
}

/// `GET /api/pages/compare`: the props of the compare page.
pub(crate) async fn page(State(database): State<Database>, User(user): User) -> Answer {
    let page = database.compare_page(&user).await.or_500()?;
    Ok(Json(page).into_response())
}
