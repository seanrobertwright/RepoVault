//! `/api/collections`, `/api/repos/{id}/collections` and the pages of collections.

use axum::{
    Json,
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
};
use repovault_core::{
    Change, CollectionChanges, CollectionDraft, Database, NewCollection, NewCollectionRepo,
    NewRepoCollection,
};
use serde::Deserialize;

use crate::vault::{Answer, Body, NO_REPO, OrServerError, User, error, non_empty, success};

const NO_COLLECTION: &str = "Collection not found";
const NAME_TAKEN: &str = "Collection already exists";

/// The answer for a change that didn't happen.
fn refused<T>(change: Change<T>) -> axum::response::Response {
    match change {
        Change::Done(_) => unreachable!("a change that happened isn't refused"),
        Change::NoCollection => error(StatusCode::NOT_FOUND, NO_COLLECTION),
        Change::NoRepo => error(StatusCode::NOT_FOUND, NO_REPO),
        Change::NameTaken => error(StatusCode::BAD_REQUEST, NAME_TAKEN),
    }
}

/// `GET /api/collections`: the user's collections in display order, with repo counts.
pub(crate) async fn list(State(database): State<Database>, User(user): User) -> Answer {
    let collections = database.collections(&user).await.or_500()?;
    Ok(Json(collections).into_response())
}

/// `POST /api/collections`: makes a collection. Its name has no spaces at either end,
/// and must be new among the user's collections.
pub(crate) async fn create(
    State(database): State<Database>,
    User(user): User,
    Body(new): Body<NewCollection>,
) -> Answer {
    let Some(name) = non_empty(new.name) else {
        return Err(error(StatusCode::BAD_REQUEST, "name is required"));
    };
    let description = non_empty(new.description);
    let icon = non_empty(new.icon);
    let color = non_empty(new.color);
    match database
        .create_collection(
            &user,
            CollectionDraft {
                name: name.trim(),
                description: description.as_deref(),
                icon: icon.as_deref(),
                color: color.as_deref(),
            },
        )
        .await
        .or_500()?
    {
        Change::Done(collection) => Ok((StatusCode::CREATED, Json(collection)).into_response()),
        refusal => Err(refused(refusal)),
    }
}

#[derive(Deserialize)]
pub(crate) struct CollectionId {
    id: Option<String>,
}

/// `DELETE /api/collections?id=`: deletes a collection. The repos in it stay.
pub(crate) async fn delete_by_query(
    State(database): State<Database>,
    User(user): User,
    Query(query): Query<CollectionId>,
) -> Answer {
    let Some(id) = non_empty(query.id) else {
        return Err(error(StatusCode::BAD_REQUEST, "id query param is required"));
    };
    delete_collection(&database, &user, &id).await
}

/// `DELETE /api/collections/{id}`: the same.
pub(crate) async fn delete(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    delete_collection(&database, &user, &id).await
}

async fn delete_collection(database: &Database, user: &str, id: &str) -> Answer {
    if database.delete_collection(user, id).await.or_500()? {
        Ok(success())
    } else {
        Err(error(StatusCode::NOT_FOUND, NO_COLLECTION))
    }
}

/// `GET /api/collections/{id}`: a collection with its repos.
pub(crate) async fn detail(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    match database.collection_detail(&user, &id).await.or_500()? {
        Some(detail) => Ok(Json(detail).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_COLLECTION)),
    }
}

/// `PATCH /api/collections/{id}`: changes the fields given, such as the name or the
/// place in the list.
pub(crate) async fn update(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
    Body(changes): Body<CollectionChanges>,
) -> Answer {
    if changes.is_empty() {
        return Err(error(StatusCode::BAD_REQUEST, "No valid fields to update"));
    }
    match database
        .update_collection(&user, &id, &changes)
        .await
        .or_500()?
    {
        Change::Done(collection) => Ok(Json(collection).into_response()),
        refusal => Err(refused(refusal)),
    }
}

/// `POST /api/collections/{id}/repos`: puts one of the user's repos in the collection,
/// unless it's there already.
pub(crate) async fn add_repo(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
    Body(new): Body<NewCollectionRepo>,
) -> Answer {
    let Some(repo_id) = non_empty(new.repo_id) else {
        return Err(error(StatusCode::BAD_REQUEST, "repoId is required"));
    };
    match database
        .add_repo_to_collection(&user, &id, &repo_id)
        .await
        .or_500()?
    {
        Change::Done(added) => Ok((StatusCode::CREATED, Json(added)).into_response()),
        refusal => Err(refused(refusal)),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RepoIdQuery {
    repo_id: Option<String>,
}

/// `DELETE /api/collections/{id}/repos?repoId=`: takes a repo out of the collection,
/// even one that another user saved.
pub(crate) async fn remove_repo(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
    Query(query): Query<RepoIdQuery>,
) -> Answer {
    let Some(repo_id) = non_empty(query.repo_id) else {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "repoId query param is required",
        ));
    };
    match database
        .remove_repo_from_collection(&user, &id, &repo_id)
        .await
        .or_500()?
    {
        Change::Done(()) => Ok(success()),
        refusal => Err(refused(refusal)),
    }
}

/// `GET /api/repos/{id}/collections`: the user's collections that hold one of their
/// repos.
pub(crate) async fn of_repo(
    State(database): State<Database>,
    User(user): User,
    Path(repo_id): Path<String>,
) -> Answer {
    match database.repo_collections(&user, &repo_id).await.or_500()? {
        Some(collections) => Ok(Json(collections).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_REPO)),
    }
}

/// `POST /api/repos/{id}/collections`: puts the repo in one of the user's collections,
/// unless it's there already.
pub(crate) async fn add_to_repo(
    State(database): State<Database>,
    User(user): User,
    Path(repo_id): Path<String>,
    Body(new): Body<NewRepoCollection>,
) -> Answer {
    let Some(collection_id) = non_empty(new.collection_id) else {
        return Err(error(StatusCode::BAD_REQUEST, "collectionId is required"));
    };
    match database
        .add_collection_to_repo(&user, &repo_id, &collection_id)
        .await
        .or_500()?
    {
        Change::Done(()) => Ok(success()),
        refusal => Err(refused(refusal)),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CollectionIdQuery {
    collection_id: Option<String>,
}

/// `DELETE /api/repos/{id}/collections?collectionId=`: takes the repo out of one of the
/// user's collections. A collection it isn't in is no error.
pub(crate) async fn remove_from_repo(
    State(database): State<Database>,
    User(user): User,
    Path(repo_id): Path<String>,
    Query(query): Query<CollectionIdQuery>,
) -> Answer {
    let Some(collection_id) = non_empty(query.collection_id) else {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "collectionId query parameter is required",
        ));
    };
    match database
        .remove_collection_from_repo(&user, &repo_id, &collection_id)
        .await
        .or_500()?
    {
        Change::Done(()) => Ok(success()),
        refusal => Err(refused(refusal)),
    }
}

/// `GET /api/pages/collections`: the props of the collection list.
pub(crate) async fn list_page(State(database): State<Database>, User(user): User) -> Answer {
    let page = database.collections_page(&user).await.or_500()?;
    Ok(Json(page).into_response())
}

/// `GET /api/pages/collections/{id}`: the props of a collection's page. Another user's
/// collection gets the same `404` as a missing one.
pub(crate) async fn detail_page(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    match database.collection_page(&user, &id).await.or_500()? {
        Some(page) => Ok(Json(page).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, "Not found")),
    }
}
