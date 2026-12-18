//! The user's saved repos: the list and its pages, notes, what GitHub says about a saved
//! repo, starring and forking, recommendation feedback, dismissed recommendations, and
//! saving a repo that Scout suggested.

use axum::{
    Json,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use repovault_core::{
    Database, MOST_LISTED, NewFeedback, NotesChange, RecommendedRepo, RepoFilter, SavedNotes,
    SavedOrPublicRepo, SavedSuggestion, Saving, SuggestedRepo, Suggestion,
    github::{AsUser, GitHubError},
    repo_github::{ChangeFailure, ChangeRefused, RepoByFullName, StarState, Thumbnail},
};
use serde::Deserialize;
use serde_json::Value;

use crate::{
    code::{CodeState, as_user, reauth_required},
    vault::{Answer, Body, NO_REPO, OrServerError, User, error, non_empty, server_error, success},
};

fn bad_request(message: &str) -> Response {
    error(StatusCode::BAD_REQUEST, message)
}

/// The answer for a failure of GitHub's that the handler doesn't answer itself.
fn failed(failure: GitHubError) -> Response {
    match failure {
        GitHubError::TokenRefused => reauth_required(),
        GitHubError::Database(failure) => server_error(&failure),
        failure => {
            tracing::error!(%failure, "A request to GitHub failed");
            error(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
        }
    }
}

/// GitHub's error status, passed on as the Next.js handlers did.
fn github_status(status: u16) -> Response {
    error(
        StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_GATEWAY),
        &format!("GitHub API error: {status}"),
    )
}

/// Text that isn't empty, from a value of a JSON body.
fn text(value: Option<&Value>) -> Option<&str> {
    value
        .and_then(Value::as_str)
        .filter(|text| !text.is_empty())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ListQuery {
    search: Option<String>,
    language: Option<String>,
    source: Option<String>,
    tag_id: Option<String>,
    collection_id: Option<String>,
    page: Option<String>,
    limit: Option<String>,
}

/// A whole number from 1, or `default` when the parameter is missing.
fn from_one(text: Option<String>, default: u32) -> Option<u32> {
    match non_empty(text) {
        None => Some(default),
        Some(text) => text.parse().ok().filter(|number| *number >= 1),
    }
}

/// `GET /api/repos`: a page of the user's repos, most stars first, with their tags and
/// collections. A limit above [`MOST_LISTED`] shows that many.
pub(crate) async fn list(
    State(database): State<Database>,
    User(user): User,
    Query(query): Query<ListQuery>,
) -> Answer {
    let Some(page) = from_one(query.page, 1) else {
        return Err(bad_request("page must be a whole number from 1"));
    };
    let Some(limit) = from_one(query.limit, 30) else {
        return Err(bad_request("limit must be a whole number from 1"));
    };
    let filter = RepoFilter {
        search: query.search.unwrap_or_default(),
        language: query.language.unwrap_or_default(),
        source: query.source.unwrap_or_default(),
        tag_id: query.tag_id.unwrap_or_default(),
        collection_id: query.collection_id.unwrap_or_default(),
        page,
        limit: limit.min(MOST_LISTED),
    };
    let list = database.repo_list(&user, &filter).await.or_500()?;
    Ok(Json(list).into_response())
}

/// `GET /api/pages/repos`: the All Repos page.
pub(crate) async fn list_page(State(database): State<Database>, User(user): User) -> Answer {
    let repos = database.repo_cards(&user).await.or_500()?;
    Ok(Json(repovault_core::ReposPage { repos }).into_response())
}

/// `GET /api/pages/dashboard`: the dashboard.
pub(crate) async fn dashboard_page(State(database): State<Database>, User(user): User) -> Answer {
    let initial_repos = database.repo_cards(&user).await.or_500()?;
    Ok(Json(repovault_core::DashboardPage { initial_repos }).into_response())
}

/// `GET /api/pages/repos/{id}`: a saved repo's page.
pub(crate) async fn detail_page(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    match database.repo_detail_page(&user, &id).await.or_500()? {
        Some(page) => Ok(Json(page).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, "Not found")),
    }
}

/// `PATCH /api/repos/{id}/notes`: replaces the notes on a repo.
pub(crate) async fn set_notes(
    State(database): State<Database>,
    User(user): User,
    Path(id): Path<String>,
    Body(body): Body<NotesChange>,
) -> Answer {
    let Some(Value::String(notes)) = body.notes else {
        return Err(bad_request("Invalid notes format"));
    };
    match database.set_notes(&user, &id, &notes).await.or_500()? {
        Some(repo) => Ok(Json(SavedNotes {
            success: true,
            repo,
        })
        .into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_REPO)),
    }
}

/// The owner and name of the repo with this ID: a saved repo of the user's, or any
/// repo as `github:owner/name`. `None` when the user has no such saved repo.
async fn repo_name(
    database: &Database,
    user: &str,
    id: &str,
    is_github_name: fn(&str, &str) -> bool,
) -> Result<Option<(String, String)>, Response> {
    if let Some(full_name) = id.strip_prefix("github:") {
        return match full_name.split_once('/') {
            Some((owner, name)) if is_github_name(owner, name) => {
                Ok(Some((owner.to_owned(), name.to_owned())))
            }
            _ => Err(bad_request("Invalid repository identifier")),
        };
    }
    let repo = database.saved_repo(user, id).await.or_500()?;
    Ok(repo.map(|repo| (repo.public.owner, repo.public.name)))
}

/// Parts without a slash or white space, as the README and contents handlers took them.
fn plain_parts(owner: &str, name: &str) -> bool {
    let plain =
        |part: &str| !part.is_empty() && !part.contains(|c: char| c == '/' || c.is_whitespace());
    plain(owner) && plain(name)
}

/// Parts that aren't empty and have no slash, as the GitHub info handler took them.
fn two_parts(owner: &str, name: &str) -> bool {
    !owner.is_empty() && !name.is_empty() && !name.contains('/')
}

/// GitHub as the user sees it, or the answer of the handlers that called a missing token
/// a GitHub account that isn't connected.
async fn as_user_or_403<'a>(state: &'a CodeState, user: &'a User) -> Result<AsUser<'a>, Response> {
    match state.github.as_user(&state.database, &user.0).await {
        Ok(Some(github)) => Ok(github),
        Ok(None) => Err(error(StatusCode::FORBIDDEN, "GitHub account not connected")),
        Err(failure) => Err(server_error(&failure)),
    }
}

/// `GET /api/repos/{id}/readme`
pub(crate) async fn readme(
    State(state): State<CodeState>,
    user: User,
    Path(id): Path<String>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, name)) = repo_name(&state.database, &user.0, &id, plain_parts).await? else {
        return Err(error(StatusCode::NOT_FOUND, NO_REPO));
    };
    match github.readme(&owner, &name).await.map_err(failed)? {
        Ok(readme) => Ok(Json(readme).into_response()),
        Err(status) => Err(github_status(status)),
    }
}

#[derive(Deserialize)]
pub(crate) struct ContentsQuery {
    path: Option<String>,
    #[serde(rename = "ref")]
    git_ref: Option<String>,
}

/// `GET /api/repos/{id}/contents?path=&ref=`
pub(crate) async fn contents(
    State(state): State<CodeState>,
    user: User,
    Path(id): Path<String>,
    Query(query): Query<ContentsQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, name)) = repo_name(&state.database, &user.0, &id, plain_parts).await? else {
        return Err(error(StatusCode::NOT_FOUND, NO_REPO));
    };
    let path = query.path.unwrap_or_default();
    let parts: Vec<&str> = path.split('/').filter(|part| !part.is_empty()).collect();
    if parts.contains(&"..") {
        return Err(bad_request("Invalid path"));
    }
    let git_ref = non_empty(query.git_ref);
    match github
        .saved_repo_contents(&owner, &name, &parts, git_ref.as_deref())
        .await
        .map_err(failed)?
    {
        Ok(contents) => Ok(Json(contents).into_response()),
        Err(status) => Err(github_status(status)),
    }
}

/// `GET /api/repos/{id}/github-info`
pub(crate) async fn github_info(
    State(state): State<CodeState>,
    user: User,
    Path(id): Path<String>,
) -> Answer {
    let github = as_user_or_403(&state, &user).await?;
    let Some((owner, name)) = repo_name(&state.database, &user.0, &id, two_parts).await? else {
        return Err(error(StatusCode::NOT_FOUND, "Repository not found"));
    };
    match github.github_info(&owner, &name).await.map_err(failed)? {
        Ok(info) => Ok(Json(info).into_response()),
        Err(status) => Err(github_status(status)),
    }
}

/// `GET /api/repos/{id}/thumbnail`: the first image in a saved repo's README, or `null`.
/// It is looked for once and kept.
pub(crate) async fn thumbnail(
    State(state): State<CodeState>,
    user: User,
    Path(id): Path<String>,
) -> Answer {
    let github = as_user_or_403(&state, &user).await?;
    let Some(repo) = state.database.saved_repo(&user.0, &id).await.or_500()? else {
        return Err(error(StatusCode::NOT_FOUND, "Repository not found"));
    };
    if let Some(kept) = repo.thumbnail_url {
        let url = (kept != "none").then_some(kept);
        return Ok(Json(Thumbnail { url }).into_response());
    }
    let url = github
        .readme_image(&repo.public.owner, &repo.public.name)
        .await
        .map_err(failed)?;
    state
        .database
        .keep_thumbnail(&user.0, &id, url.as_deref().unwrap_or("none"))
        .await
        .or_500()?;
    Ok(Json(Thumbnail { url }).into_response())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StarQuery {
    full_name: Option<String>,
}

/// `GET /api/github/star?fullName=owner/name`: whether the user starred the repo.
pub(crate) async fn starred(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<StarQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some(full_name) = non_empty(query.full_name) else {
        return Err(bad_request("fullName is required"));
    };
    let starred = github.starred(&full_name).await.map_err(failed)?;
    Ok(Json(StarState { starred }).into_response())
}

/// The answer for a change that GitHub refused.
fn change_refused(refused: ChangeRefused) -> Response {
    match refused {
        ChangeRefused::RateLimited(reset) => (
            StatusCode::TOO_MANY_REQUESTS,
            Json(ChangeFailure {
                error: "Rate limit exceeded".to_owned(),
                rate_limit_reset: reset,
                reauth: None,
            }),
        )
            .into_response(),
        ChangeRefused::Status(status) => github_status(status),
    }
}

async fn set_star(state: &CodeState, user: &User, body: &RepoByFullName, starred: bool) -> Answer {
    let github = as_user(state, user).await?;
    let Some(full_name) = text(body.full_name.as_ref()) else {
        return Err(bad_request("fullName is required"));
    };
    match github.set_star(full_name, starred).await.map_err(failed)? {
        Ok(()) => Ok(Json(StarState { starred }).into_response()),
        Err(refused) => Err(change_refused(refused)),
    }
}

/// `PUT /api/github/star`: stars a repo for the user.
pub(crate) async fn star(
    State(state): State<CodeState>,
    user: User,
    Body(body): Body<RepoByFullName>,
) -> Answer {
    set_star(&state, &user, &body, true).await
}

/// `DELETE /api/github/star`: unstars a repo for the user.
pub(crate) async fn unstar(
    State(state): State<CodeState>,
    user: User,
    Body(body): Body<RepoByFullName>,
) -> Answer {
    set_star(&state, &user, &body, false).await
}

/// `POST /api/github/fork`: forks a repo to the user's account.
pub(crate) async fn fork(
    State(state): State<CodeState>,
    user: User,
    Body(body): Body<RepoByFullName>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some(full_name) = text(body.full_name.as_ref()) else {
        return Err(bad_request("fullName is required"));
    };
    match github.fork(full_name).await.map_err(failed)? {
        Ok(fork) => Ok(Json(fork).into_response()),
        Err(ChangeRefused::Status(403)) => Err((
            StatusCode::FORBIDDEN,
            Json(ChangeFailure {
                error: "Insufficient permissions. Please re-authorize.".to_owned(),
                rate_limit_reset: None,
                reauth: Some(true),
            }),
        )
            .into_response()),
        Err(refused) => Err(change_refused(refused)),
    }
}

/// `POST /api/feedback`: thumbs up or down on a recommended repo, in place of earlier
/// feedback.
pub(crate) async fn give_feedback(
    State(database): State<Database>,
    User(user): User,
    Body(body): Body<NewFeedback>,
) -> Answer {
    let feedback =
        text(body.feedback.as_ref()).filter(|feedback| matches!(*feedback, "up" | "down"));
    let (Some(repo), Some(feedback)) = (text(body.repo_full_name.as_ref()), feedback) else {
        return Err(bad_request(
            "Invalid request. Need repoFullName and feedback ('up'|'down').",
        ));
    };
    let saved = database
        .give_feedback(&user, repo, feedback)
        .await
        .or_500()?;
    Ok(Json(saved).into_response())
}

/// The repo that the body names, or the answer for a body without one.
fn repo_named(body: &RecommendedRepo) -> Result<&str, Response> {
    text(body.repo_full_name.as_ref()).ok_or_else(|| bad_request("repoFullName required"))
}

/// `DELETE /api/feedback`: removes the user's feedback on a repo.
pub(crate) async fn remove_feedback(
    State(database): State<Database>,
    User(user): User,
    Body(body): Body<RecommendedRepo>,
) -> Answer {
    database
        .remove_feedback(&user, repo_named(&body)?)
        .await
        .or_500()?;
    Ok(success())
}

/// `POST /api/dismissed`: dismisses a recommended repo.
pub(crate) async fn dismiss(
    State(database): State<Database>,
    User(user): User,
    Body(body): Body<RecommendedRepo>,
) -> Answer {
    let dismissal = database.dismiss(&user, repo_named(&body)?).await.or_500()?;
    Ok(Json(dismissal).into_response())
}

/// `DELETE /api/dismissed`: brings back a dismissed repo.
pub(crate) async fn undismiss(
    State(database): State<Database>,
    User(user): User,
    Body(body): Body<RecommendedRepo>,
) -> Answer {
    database
        .undismiss(&user, repo_named(&body)?)
        .await
        .or_500()?;
    Ok(success())
}

/// A GitHub ID as JavaScript's `Number` reads it: a number, or text that holds one.
fn github_id(value: Option<&Value>) -> Option<i32> {
    let number = match value? {
        Value::Number(number) => number.as_f64()?,
        Value::String(text) => text.trim().parse::<f64>().ok()?,
        _ => return None,
    };
    if number.fract() != 0.0 || number < 1.0 || number > f64::from(i32::MAX) {
        return None;
    }
    // In range and whole, so the conversion is exact.
    #[allow(clippy::cast_possible_truncation)]
    Some(number as i32)
}

/// A count that JavaScript's `|| 0` makes of the value.
fn count(value: Option<&Value>) -> i32 {
    value
        .and_then(Value::as_f64)
        .filter(|number| number.is_finite())
        .map_or(0, |number| {
            #[allow(clippy::cast_possible_truncation)]
            let whole = number
                .trunc()
                .clamp(f64::from(i32::MIN), f64::from(i32::MAX)) as i32;
            whole
        })
}

/// Text that may be left out, to keep what is saved, or `null`.
fn optional_text(value: Option<&Value>) -> Result<Option<Option<String>>, ()> {
    match value {
        None => Ok(None),
        Some(Value::Null) => Ok(Some(None)),
        Some(Value::String(text)) => Ok(Some(Some(text.clone()))),
        Some(_) => Err(()),
    }
}

/// `POST /api/chat/save-repo`: saves a repo that Scout suggested, and puts it in one of
/// the user's collections when the body names one.
pub(crate) async fn save_suggestion(
    State(state): State<CodeState>,
    user: User,
    Body(body): Body<SuggestedRepo>,
) -> Answer {
    let field = |value: &Option<Value>| text(value.as_ref()).map(str::to_owned);
    let (Some(github_id), Some(full_name), Some(name), Some(owner), Some(url)) = (
        github_id(body.github_id.as_ref()),
        field(&body.full_name),
        field(&body.name),
        field(&body.owner),
        field(&body.url),
    ) else {
        return Err(bad_request("Missing required repo fields"));
    };
    let (Ok(description), Ok(language)) = (
        optional_text(body.description.as_ref()),
        optional_text(body.language.as_ref()),
    ) else {
        return Err(bad_request("description and language must be text"));
    };
    let suggestion = Suggestion {
        github_id,
        full_name,
        name,
        owner,
        url,
        description,
        language,
        stargazers_count: count(body.stargazers_count.as_ref()),
        forks_count: count(body.forks_count.as_ref()),
    };
    let collection_id = field(&body.collection_id);
    let saving = state
        .database
        .save_suggestion(&user.0, &suggestion, collection_id.as_deref())
        .await
        .or_500()?;
    let repo = match saving {
        Saving::Own(repo) => SavedOrPublicRepo::Own(repo),
        Saving::Other(repo) => {
            // Another user saved it first. The user gets its public details only when
            // GitHub shows it to them, because it may be private.
            let not_found = || error(StatusCode::NOT_FOUND, NO_REPO);
            let github = as_user(&state, &user).await.map_err(|_| not_found())?;
            if !github.sees_repository(github_id).await.map_err(failed)? {
                return Err(not_found());
            }
            if let Some(collection_id) = &collection_id {
                state
                    .database
                    .collect_other_users_repo(&user.0, &repo.id, collection_id)
                    .await
                    .or_500()?;
            }
            SavedOrPublicRepo::Other(repo)
        }
    };
    Ok((
        StatusCode::CREATED,
        Json(SavedSuggestion {
            success: true,
            repo,
        }),
    )
        .into_response())
}
