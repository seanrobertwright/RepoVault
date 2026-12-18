//! Browsing a repo's code on GitHub and searching GitHub, with the signed-in user's token.
//!
//! Each handler first checks that the user has a GitHub token, as the Next.js handlers
//! did, and then reads its parameters.

use std::sync::Arc;

use axum::{
    Json,
    extract::{FromRef, Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use repovault_core::{
    Database,
    code::{RepoFilePage, SearchEndpoint, WikiPageFound},
    github::{AsUser, GitHub, GitHubError},
};
use serde::Deserialize;
use serde_json::json;

use crate::vault::{Answer, User, error, non_empty, server_error};

#[derive(Clone)]
pub(crate) struct CodeState {
    pub database: Database,
    pub github: Arc<GitHub>,
}

impl FromRef<CodeState> for Database {
    fn from_ref(state: &CodeState) -> Self {
        state.database.clone()
    }
}

/// What the UI gets when the user must sign in with GitHub again. They stay signed in.
fn reauth_required() -> Response {
    error(StatusCode::UNAUTHORIZED, "github_reauth_required")
}

/// GitHub as the user sees it, or the answer for a user without a GitHub token.
async fn as_user<'a>(state: &'a CodeState, user: &'a User) -> Result<AsUser<'a>, Response> {
    match state.github.as_user(&state.database, &user.0).await {
        Ok(Some(github)) => Ok(github),
        Ok(None) => Err(reauth_required()),
        Err(failure) => Err(server_error(&failure)),
    }
}

/// The answer for a failure that the handler doesn't answer itself: GitHub's own status
/// and message for a `4xx`, and otherwise a `500`.
fn failed(failure: GitHubError) -> Response {
    match failure {
        GitHubError::TokenRefused => reauth_required(),
        GitHubError::Refused(refusal) if (400..500).contains(&refusal.status) => {
            let status = StatusCode::from_u16(refusal.status).unwrap_or(StatusCode::BAD_REQUEST);
            error(status, &refusal.message)
        }
        GitHubError::Database(failure) => server_error(&failure),
        failure => {
            tracing::error!(%failure, "A request to GitHub failed");
            error(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
        }
    }
}

fn bad_request(message: &str) -> Response {
    error(StatusCode::BAD_REQUEST, message)
}

/// A whole number from `least` to `most`, or `default` when the parameter is missing.
fn number(text: Option<String>, default: u32, least: u32, most: u32) -> Option<u32> {
    match non_empty(text) {
        None => Some(default),
        Some(text) => text
            .parse()
            .ok()
            .filter(|number| (least..=most).contains(number)),
    }
}

#[derive(Deserialize)]
pub(crate) struct RepoQuery {
    #[serde(rename = "fullName")]
    full_name: Option<String>,
}

/// `GET /api/github/repo?fullName=owner/name`
pub(crate) async fn repo(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some(full_name) = non_empty(query.full_name) else {
        return Err(bad_request("fullName parameter required"));
    };
    let mut parts = full_name.split('/');
    let (Some(owner), Some(name)) = (parts.next(), parts.next()) else {
        return Err(bad_request("fullName must be in owner/repo format"));
    };
    if owner.is_empty() || name.is_empty() {
        return Err(bad_request("fullName must be in owner/repo format"));
    }
    match github.repo_details(owner, name).await {
        Ok(details) => Ok(Json(details).into_response()),
        Err(failure) if failure.refusal(404).is_some() => {
            Err(error(StatusCode::NOT_FOUND, "Repository not found"))
        }
        Err(failure) if failure.refusal(403).is_some() => {
            Err(error(StatusCode::TOO_MANY_REQUESTS, "Rate limit exceeded"))
        }
        Err(failure) => Err(failed(failure)),
    }
}

#[derive(Deserialize)]
pub(crate) struct CodeQuery {
    owner: Option<String>,
    repo: Option<String>,
    sha: Option<String>,
    path: Option<String>,
    #[serde(rename = "ref")]
    git_ref: Option<String>,
    page: Option<String>,
    per_page: Option<String>,
}

impl CodeQuery {
    fn repo(&self) -> Option<(&str, &str)> {
        let owner = self.owner.as_deref().filter(|owner| !owner.is_empty())?;
        let repo = self.repo.as_deref().filter(|repo| !repo.is_empty())?;
        Some((owner, repo))
    }

    fn path(&self) -> Option<&str> {
        self.path.as_deref().filter(|path| !path.is_empty())
    }

    fn git_ref(&self) -> Option<&str> {
        self.git_ref
            .as_deref()
            .filter(|git_ref| !git_ref.is_empty())
    }
}

/// `GET /api/github/tree?owner&repo[&sha]`: every file of a branch or commit.
pub(crate) async fn tree(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<CodeQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request("owner and repo required"));
    };
    let sha = query
        .sha
        .as_deref()
        .filter(|sha| !sha.is_empty())
        .unwrap_or("HEAD");
    match github.tree(owner, repo, sha).await {
        Ok(tree) => Ok(Json(tree).into_response()),
        Err(failure) if failure.refusal(404).is_some() => {
            Err(error(StatusCode::NOT_FOUND, "Tree not found"))
        }
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/blob?owner&repo&path[&ref]`: a file with its text, or a folder.
pub(crate) async fn blob(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<CodeQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (Some((owner, repo)), Some(path)) = (query.repo(), query.path()) else {
        return Err(bad_request("owner, repo, and path required"));
    };
    match github.blob(owner, repo, path, query.git_ref()).await {
        Ok(blob) => Ok(Json(blob).into_response()),
        Err(failure) if failure.refusal(404).is_some() => {
            Err(error(StatusCode::NOT_FOUND, "File not found"))
        }
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/content?owner&repo&path[&ref]`: GitHub's own answer for a path.
pub(crate) async fn content(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<CodeQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (Some((owner, repo)), Some(path)) = (query.repo(), query.path()) else {
        return Err(bad_request("Missing parameters"));
    };
    match github.contents(owner, repo, path, query.git_ref()).await {
        Ok(data) => Ok(Json(data).into_response()),
        Err(GitHubError::TokenRefused) => Err(reauth_required()),
        Err(failure) => {
            tracing::warn!(%failure, "GitHub's content couldn't be fetched");
            Err(error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Failed to fetch content",
            ))
        }
    }
}

/// The answer of the two cached lists when GitHub doesn't give the list.
fn list_failed(failure: GitHubError) -> Response {
    match &failure {
        GitHubError::TokenRefused => reauth_required(),
        GitHubError::Refused(refusal) if refusal.status == 404 => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Repository not found", "items": [] })),
        )
            .into_response(),
        GitHubError::Refused(refusal) if refusal.is_rate_limit() => {
            error(StatusCode::TOO_MANY_REQUESTS, "Rate limit exceeded")
        }
        _ => {
            tracing::error!(%failure, "A list couldn't be fetched from GitHub");
            error(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
        }
    }
}

/// `GET /api/github/branches?owner&repo`: the first 100 branches, cached for the user.
pub(crate) async fn branches(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<CodeQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request("owner and repo parameters required"));
    };
    match github.branch_list(owner, repo).await {
        Ok(list) => Ok(Json(list).into_response()),
        Err(failure) => Err(list_failed(failure)),
    }
}

/// `GET /api/github/commits?owner&repo[&page][&per_page]`: a page of commits, cached for
/// the user.
pub(crate) async fn commits(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<CodeQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request("owner and repo parameters required"));
    };
    let Some(page) = number(query.page.clone(), 1, 1, u32::MAX) else {
        return Err(bad_request("page must be a whole number from 1"));
    };
    let Some(per_page) = number(query.per_page.clone(), 25, 1, 100) else {
        return Err(bad_request("per_page must be a whole number from 1 to 100"));
    };
    match github.commit_list(owner, repo, page, per_page).await {
        Ok(list) => Ok(Json(list).into_response()),
        Err(failure) => Err(list_failed(failure)),
    }
}

/// `GET /api/github/commits/{sha}?owner&repo`: one commit with its changes.
pub(crate) async fn commit(
    State(state): State<CodeState>,
    user: User,
    Path(sha): Path<String>,
    Query(query): Query<CodeQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request("owner and repo parameters required"));
    };
    match github.commit_detail(owner, repo, &sha).await {
        Ok(detail) => Ok(Json(detail).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/checks?owner&repo&ref`: the checks and statuses of a commit.
pub(crate) async fn checks(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<CodeQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (Some((owner, repo)), Some(git_ref)) = (query.repo(), query.git_ref()) else {
        return Err(bad_request("owner, repo, and ref parameters required"));
    };
    match github.checks(owner, repo, git_ref).await {
        Ok(checks) => Ok(Json(checks).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/stats?owner&repo`: a repo's statistics, once GitHub has them.
pub(crate) async fn stats(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<CodeQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request("owner and repo parameters required"));
    };
    match github.stats(owner, repo).await {
        Ok(stats) => Ok(Json(stats).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/wiki?owner&repo[&page]`: a wiki's pages, or one page.
pub(crate) async fn wiki(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<CodeQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request("owner and repo required"));
    };
    let Some(page) = query.page.as_deref().filter(|page| !page.is_empty()) else {
        return match github.wiki_pages(owner, repo).await {
            Ok(wiki) => Ok(Json(wiki).into_response()),
            Err(failure) => Err(failed(failure)),
        };
    };
    match github.wiki_page(owner, repo, page).await {
        Ok(WikiPageFound::Page(page)) => Ok(Json(page).into_response()),
        Ok(WikiPageFound::NotAFile) => Err(error(StatusCode::NOT_FOUND, "Not a file")),
        Ok(WikiPageFound::Missing) => Err(error(StatusCode::NOT_FOUND, "Page not found")),
        Err(failure) => Err(failed(failure)),
    }
}

#[derive(Deserialize)]
pub(crate) struct StatusQuery {
    repos: Option<String>,
}

/// GitHub's names: letters, digits, `_`, `.` and `-`.
fn is_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'.' | b'-'))
}

/// `GET /api/github/status?repos=owner/a,owner/b`: whether the user starred and forked
/// each repo.
pub(crate) async fn status(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<StatusQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some(repos) = query.repos.filter(|repos| !repos.trim().is_empty()) else {
        return Ok(Json(json!({})).into_response());
    };
    let repos: Vec<String> = repos
        .split(',')
        .map(|repo| repo.trim().to_owned())
        .collect();
    if repos.len() > 100 {
        return Err(bad_request("Too many repos (max 100)"));
    }
    let valid = |repo: &String| {
        repo.split_once('/')
            .is_some_and(|(owner, name)| is_name(owner) && is_name(name))
    };
    if !repos.iter().all(valid) {
        return Err(bad_request("Invalid repo identifier"));
    }
    match github.stars_and_forks(&repos).await {
        Ok(statuses) => Ok(Json(statuses).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

#[derive(Deserialize)]
pub(crate) struct SearchQuery {
    endpoint: Option<String>,
    q: Option<String>,
    page: Option<String>,
    per_page: Option<String>,
}

/// `GET /api/search?endpoint&q[&page][&per_page]`: searches GitHub.
pub(crate) async fn search(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<SearchQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let endpoint = SearchEndpoint::ALL
        .into_iter()
        .find(|endpoint| query.endpoint.as_deref() == Some(endpoint.name()));
    let Some(endpoint) = endpoint else {
        let names: Vec<_> = SearchEndpoint::ALL
            .iter()
            .map(|endpoint| endpoint.name())
            .collect();
        let message = format!("Invalid endpoint. Must be one of: {}", names.join(", "));
        return Err(bad_request(&message));
    };
    let Some(q) = non_empty(query.q) else {
        return Err(bad_request("q parameter required"));
    };
    let Some(page) = number(query.page, 1, 1, u32::MAX) else {
        return Err(bad_request("page must be a whole number from 1"));
    };
    let Some(per_page) = number(query.per_page, 20, 1, 100) else {
        return Err(bad_request("per_page must be a whole number from 1 to 100"));
    };
    match github.search(endpoint, &q, page, per_page).await {
        Ok(results) => Ok(Json(results).into_response()),
        Err(failure) if failure.refusal(422).is_some() => Err(error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Invalid search query",
        )),
        Err(failure) => Err(failed(failure)),
    }
}

#[derive(Deserialize)]
pub(crate) struct PageQuery {
    owner: Option<String>,
    repo: Option<String>,
    branch: Option<String>,
    path: Option<String>,
}

/// A name GitHub allows for an owner or a repo. `.` and `..` would change the URL's path.
fn is_repo_name(name: &str) -> bool {
    is_name(name) && name != "." && name != ".."
}

/// The owner and repo of a page's query, or the answer when they are missing or no repo
/// can have them. `required` names other parameters the page can't do without.
fn page_repo<'a>(
    query: &'a PageQuery,
    required: &[(&str, &Option<String>)],
) -> Result<(&'a str, &'a str), Response> {
    let given = [("owner", &query.owner), ("repo", &query.repo)];
    let missing: Vec<&str> = given
        .iter()
        .chain(required)
        .filter(|(_, value)| value.as_deref().is_none_or(str::is_empty))
        .map(|(name, _)| *name)
        .collect();
    if !missing.is_empty() {
        return Err(bad_request(&format!("Missing {}", missing.join(", "))));
    }
    let (owner, repo) = (
        query.owner.as_deref().unwrap_or_default(),
        query.repo.as_deref().unwrap_or_default(),
    );
    if !is_repo_name(owner) || !is_repo_name(repo) {
        return Err(not_found());
    }
    Ok((owner, repo))
}

fn not_found() -> Response {
    error(StatusCode::NOT_FOUND, "Not found")
}

/// The page's props, or `404` when GitHub doesn't have the repo or the user may not see it.
fn page_answer<T: serde::Serialize>(page: Result<Option<T>, GitHubError>) -> Answer {
    match page {
        Ok(Some(page)) => Ok(Json(page).into_response()),
        Ok(None) => Err(not_found()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/pages/viewer/overview?owner&repo`: the props of a repo's home page.
pub(crate) async fn overview_page(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<PageQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = page_repo(&query, &[])?;
    page_answer(github.repo_overview_page(owner, repo).await)
}

/// `GET /api/pages/viewer/file?owner&repo&branch[&path]`: the props of a file's page.
pub(crate) async fn file_page(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<PageQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = page_repo(&query, &[("branch", &query.branch)])?;
    let branch = query.branch.as_deref().unwrap_or_default();
    let path = query.path.as_deref().unwrap_or_default();
    let page: Result<Option<RepoFilePage>, _> =
        github.repo_file_page(owner, repo, branch, path).await;
    page_answer(page)
}

/// `GET /api/pages/viewer/branches?owner&repo`: the props of a repo's branch list.
pub(crate) async fn branches_page(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<PageQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = page_repo(&query, &[])?;
    page_answer(github.repo_branches_page(owner, repo).await)
}

/// `GET /api/pages/viewer/commits?owner&repo[&path]`: the props of a repo's commit list.
pub(crate) async fn commits_page(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<PageQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = page_repo(&query, &[])?;
    let path = query.path.as_deref().unwrap_or_default();
    page_answer(github.repo_commits_page(owner, repo, path).await)
}
