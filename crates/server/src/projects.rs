//! `/api/projects`, `/api/compare` and the pages of projects and comparisons.

use axum::{
    Json,
    extract::{Path, Query, State},
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use repovault_core::{
    AddRefused, Added, AddedProjectRepos, Database, NewComparison, NewProject, NewProjectRepos,
    ProjectChange, ProjectChanges, ProjectRepoChanges, ProjectRepoOrder, ProjectRepoRemoval,
    STATUSES, SavedComparison, add_repos_to_project,
};
use serde::Deserialize;

use crate::{
    code::CodeState,
    vault::{Answer, Body, NO_REPO, OrServerError, User, error, non_empty, server_error, success},
};

const NO_PROJECT: &str = "Project not found";
const NAME_TAKEN: &str = "Project with this name already exists";
const ALREADY_IN_PROJECT: &str = "Repo is already in this project";

fn bad_status() -> Response {
    error(
        StatusCode::BAD_REQUEST,
        &format!("status must be one of: {}", STATUSES.join(", ")),
    )
}

/// The answer for a change that didn't happen.
fn refused<T>(change: ProjectChange<T>) -> Response {
    match change {
        ProjectChange::Done(_) => unreachable!("a change that happened isn't refused"),
        ProjectChange::NoProject => error(StatusCode::NOT_FOUND, NO_PROJECT),
        ProjectChange::NoRepo => error(StatusCode::NOT_FOUND, NO_REPO),
        ProjectChange::NameTaken => error(StatusCode::BAD_REQUEST, NAME_TAKEN),
        ProjectChange::AlreadyInProject => error(StatusCode::CONFLICT, ALREADY_IN_PROJECT),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ListQuery {
    include_archived: Option<String>,
}

/// `GET /api/projects?includeArchived=true`: the user's projects in display order, with
/// their first three repos. Archived ones only with `includeArchived=true`.
pub(crate) async fn list(
    State(database): State<Database>,
    User(user): User,
    Query(query): Query<ListQuery>,
) -> Answer {
    let include_archived = query.include_archived.as_deref() == Some("true");
    let projects = database.projects(&user, include_archived).await.or_500()?;
    Ok(Json(projects).into_response())
}

/// `POST /api/projects`: makes a project. Its name has no spaces at either end, and must
/// be new among the user's projects.
pub(crate) async fn create(
    State(database): State<Database>,
    User(user): User,
    Body(new): Body<NewProject>,
) -> Answer {
    let Some(name) = new
        .name
        .as_deref()
        .map(str::trim)
        .filter(|name| !name.is_empty())
    else {
        return Err(error(StatusCode::BAD_REQUEST, "name is required"));
    };
    let description = non_empty(new.description.as_deref());
    match database
        .create_project(&user, name, description)
        .await
        .or_500()?
    {
        ProjectChange::Done(project) => Ok((StatusCode::CREATED, Json(project)).into_response()),
        refusal => Err(refused(refusal)),
    }
}

/// `GET /api/projects/{id}`: a project with its repos in order.
pub(crate) async fn detail(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    match database.project_detail(&user, &id).await.or_500()? {
        Some(project) => Ok(Json(project).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_PROJECT)),
    }
}

/// `PATCH /api/projects/{id}`: changes the fields given, such as the name or whether
/// it's pinned.
pub(crate) async fn update(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
    Body(changes): Body<ProjectChanges>,
) -> Answer {
    match database
        .update_project(&user, &id, &changes)
        .await
        .or_500()?
    {
        ProjectChange::Done(project) => Ok(Json(project).into_response()),
        refusal => Err(refused(refusal)),
    }
}

/// `DELETE /api/projects/{id}`: deletes a project. The repos in it stay saved.
pub(crate) async fn delete(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    if database.delete_project(&user, &id).await.or_500()? {
        Ok(success())
    } else {
        Err(error(StatusCode::NOT_FOUND, NO_PROJECT))
    }
}

#[derive(Deserialize)]
pub(crate) struct ExportQuery {
    format: Option<String>,
}

/// `GET /api/projects/{id}/export?format=markdown`: the project as a Markdown file to
/// download, or as JSON with any other format.
pub(crate) async fn export(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
    Query(query): Query<ExportQuery>,
) -> Answer {
    let Some(project) = database.project_for_export(&user, &id).await.or_500()? else {
        return Err(error(StatusCode::NOT_FOUND, NO_PROJECT));
    };
    if query.format.as_deref() != Some("markdown") {
        return Ok(Json(project.json()).into_response());
    }
    let disposition = format!("attachment; filename=\"{}\"", project.file_name());
    let mut response = project.markdown().into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/markdown; charset=utf-8"),
    );
    // The name holds only letters and digits of ASCII, `-` and `_`.
    if let Ok(disposition) = HeaderValue::from_str(&disposition) {
        headers.insert(header::CONTENT_DISPOSITION, disposition);
    }
    Ok(response)
}

/// `POST /api/projects/{id}/repos`: puts one repo, or several in `repos`, in the
/// project. A repo can be given by the ID of one the user saved, or by its GitHub name,
/// which is looked up on GitHub and saved if the user hasn't saved it.
pub(crate) async fn add_repos(
    State(state): State<CodeState>,
    User(user): User,
    Path(id): Path<String>,
    Body(new): Body<NewProjectRepos>,
) -> Answer {
    let github = state
        .github
        .as_user(&state.database, &user)
        .await
        .or_500()?;
    match add_repos_to_project(&state.database, github.as_ref(), &user, &id, new.entries()).await {
        Ok(Added::One(link)) => Ok((StatusCode::CREATED, Json(link)).into_response()),
        Ok(Added::Several(added)) => Ok((
            StatusCode::CREATED,
            Json(AddedProjectRepos {
                success: true,
                added,
            }),
        )
            .into_response()),
        Err(AddRefused::NoProject) => Err(error(StatusCode::NOT_FOUND, NO_PROJECT)),
        Err(AddRefused::NoRepo) => Err(error(StatusCode::NOT_FOUND, NO_REPO)),
        Err(AddRefused::Unresolved) => Err(error(
            StatusCode::BAD_REQUEST,
            "repoId or repoFullName is required for each entry",
        )),
        Err(AddRefused::BadStatus) => Err(bad_status()),
        Err(AddRefused::AlreadyInProject) => Err(error(StatusCode::CONFLICT, ALREADY_IN_PROJECT)),
        Err(AddRefused::NoGitHub) => Err(error(StatusCode::UNAUTHORIZED, "github_reauth_required")),
        Err(AddRefused::Database(failure)) => Err(server_error(&failure)),
    }
}

/// `DELETE /api/projects/{id}/repos`: takes the repo in the body out of the project,
/// even one that another user saved.
pub(crate) async fn remove_repo(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
    Body(removal): Body<ProjectRepoRemoval>,
) -> Answer {
    let Some(repo_id) = non_empty(removal.repo_id) else {
        return Err(error(StatusCode::BAD_REQUEST, "repoId is required"));
    };
    match database
        .remove_repo_from_project(&user, &id, &repo_id)
        .await
        .or_500()?
    {
        ProjectChange::Done(()) => Ok(success()),
        refusal => Err(refused(refusal)),
    }
}

/// `PATCH /api/projects/{id}/repos/{repoId}`: changes what the repo is to the project,
/// or the user's notes on it there.
pub(crate) async fn update_repo(
    State(database): State<Database>,
    User(user): User,
    Path((id, repo_id)): Path<(String, String)>,
    Body(changes): Body<ProjectRepoChanges>,
) -> Answer {
    let status = match &changes.status {
        None => None,
        Some(Some(status)) if STATUSES.contains(&status.as_str()) => Some(status.as_str()),
        Some(_) => return Err(bad_status()),
    };
    let notes = changes.notes.as_ref().map(Option::as_deref);
    match database
        .update_project_repo(&user, &id, &repo_id, status, notes)
        .await
        .or_500()?
    {
        ProjectChange::Done(link) => Ok(Json(link).into_response()),
        refusal => Err(refused(refusal)),
    }
}

/// `PATCH /api/projects/{id}/repos/reorder`: puts the project's repos in the order of
/// `repoIds`.
pub(crate) async fn reorder(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
    Body(order): Body<ProjectRepoOrder>,
) -> Answer {
    let repo_ids: Option<Vec<String>> = order
        .repo_ids
        .and_then(|ids| serde_json::from_value(ids).ok())
        .filter(|ids: &Vec<String>| !ids.is_empty());
    let Some(repo_ids) = repo_ids else {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "repoIds must be a non-empty array",
        ));
    };
    match database
        .reorder_project_repos(&user, &id, &repo_ids)
        .await
        .or_500()?
    {
        ProjectChange::Done(()) => Ok(success()),
        refusal => Err(refused(refusal)),
    }
}

/// `GET /api/pages/projects`: the props of the project list.
pub(crate) async fn list_page(State(database): State<Database>, User(user): User) -> Answer {
    let page = database.projects_page(&user).await.or_500()?;
    Ok(Json(page).into_response())
}

/// `GET /api/pages/projects/{id}`: the props of a project's page. Another user's
/// project gets the same `404` as a missing one.
pub(crate) async fn detail_page(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    match database.project_page(&user, &id).await.or_500()? {
        Some(page) => Ok(Json(page).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, "Not found")),
    }
}

const NO_COMPARISON: &str = "Not found";

/// `GET /api/compare`: the user's 20 newest comparisons.
pub(crate) async fn comparisons(State(database): State<Database>, User(user): User) -> Answer {
    let list = database.comparisons(&user).await.or_500()?;
    Ok(Json(list).into_response())
}

/// `POST /api/compare`: saves a comparison of two to four repos, each one the user saved
/// or `github:owner/name`.
pub(crate) async fn create_comparison(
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
pub(crate) async fn comparison(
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
pub(crate) async fn delete_comparison(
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
pub(crate) async fn compare_page(State(database): State<Database>, User(user): User) -> Answer {
    let page = database.compare_page(&user).await.or_500()?;
    Ok(Json(page).into_response())
}
