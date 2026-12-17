//! `/api/tags` and `/api/repos/{id}/tags`: the user's tags, and the tags on their repos.

use axum::{
    Json,
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
};
use repovault_core::{Database, NewRepoTag, NewTag, Tagging, Untagging};
use serde::Deserialize;

use crate::vault::{Answer, Body, NO_REPO, OrServerError, User, error, non_empty, success};

const NO_TAG: &str = "Tag not found";

/// `GET /api/tags`: the user's tags by name, with how many of their repos have each.
pub(crate) async fn list(State(database): State<Database>, User(user): User) -> Answer {
    let tags = database.tags(&user).await.or_500()?;
    Ok(Json(tags).into_response())
}

/// `POST /api/tags`: makes a tag. Its name has no spaces at either end, and must be new
/// among the user's tags.
pub(crate) async fn create(
    State(database): State<Database>,
    User(user): User,
    Body(new): Body<NewTag>,
) -> Answer {
    let Some(name) = non_empty(new.name) else {
        return Err(error(StatusCode::BAD_REQUEST, "name is required"));
    };
    let color = non_empty(new.color);
    match database
        .create_tag(&user, name.trim(), color.as_deref())
        .await
        .or_500()?
    {
        Some(tag) => Ok((StatusCode::CREATED, Json(tag)).into_response()),
        None => Err(error(StatusCode::BAD_REQUEST, "Tag already exists")),
    }
}

#[derive(Deserialize)]
pub(crate) struct TagId {
    id: Option<String>,
}

/// `DELETE /api/tags?id=`: deletes a tag, which takes it off every repo.
pub(crate) async fn delete(
    State(database): State<Database>,
    User(user): User,
    Query(query): Query<TagId>,
) -> Answer {
    let Some(id) = non_empty(query.id) else {
        return Err(error(StatusCode::BAD_REQUEST, "id query param is required"));
    };
    if database.delete_tag(&user, &id).await.or_500()? {
        Ok(success())
    } else {
        Err(error(StatusCode::NOT_FOUND, NO_TAG))
    }
}

/// `POST /api/repos/{id}/tags`: puts a tag on a repo, unless it's there already.
pub(crate) async fn add_to_repo(
    State(database): State<Database>,
    User(user): User,
    Path(repo_id): Path<String>,
    Body(new): Body<NewRepoTag>,
) -> Answer {
    let Some(tag_id) = non_empty(new.tag_id) else {
        return Err(error(StatusCode::BAD_REQUEST, "tagId is required"));
    };
    match database.tag_repo(&user, &repo_id, &tag_id).await.or_500()? {
        Tagging::Tagged(repo_tag) => Ok((StatusCode::CREATED, Json(repo_tag)).into_response()),
        Tagging::NoRepo => Err(error(StatusCode::NOT_FOUND, NO_REPO)),
        Tagging::NoTag => Err(error(StatusCode::NOT_FOUND, NO_TAG)),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RepoTagQuery {
    tag_id: Option<String>,
}

/// `DELETE /api/repos/{id}/tags?tagId=`: takes a tag off a repo. A tag it doesn't have
/// is no error.
pub(crate) async fn remove_from_repo(
    State(database): State<Database>,
    User(user): User,
    Path(repo_id): Path<String>,
    Query(query): Query<RepoTagQuery>,
) -> Answer {
    let Some(tag_id) = non_empty(query.tag_id) else {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "tagId query param is required",
        ));
    };
    match database
        .untag_repo(&user, &repo_id, &tag_id)
        .await
        .or_500()?
    {
        Untagging::Done => Ok(success()),
        Untagging::NoRepo => Err(error(StatusCode::NOT_FOUND, NO_REPO)),
    }
}
