//! Managing a repo on GitHub with the signed-in user's token: its settings, collaborators
//! and branch protection, creating a branch, saving and deleting a file, and forking,
//! syncing a fork and starring.
//!
//! Each handler first checks that the user has a GitHub token, as the Next.js handlers
//! did, and then reads its parameters. A refusal from GitHub, such as for a right the
//! token lacks, is passed on and keeps the token. Only a `401` forgets it.

use axum::{
    Json,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use repovault_core::{
    github::{GitHubError, Refusal},
    manage::{
        CollaboratorChange, FileChange, FileDelete, FileDeletion, FileWrite, ForkSync,
        GitHubRepoName, NewBranch, RepoSettingsChange, Starred,
    },
};
use serde::Deserialize;
use serde_json::{Map, Value};

use crate::{
    api::{PermissionNeeded, RateLimited},
    github_handler::{CodeState, as_user, bad_request, failed},
    vault::{Answer, Body, User, error, non_empty, success},
};

/// GitHub's status, and its own message or `GitHub API error: <status>`, as the Next.js
/// handlers that asked GitHub without Octokit answered a refusal.
fn passed_on(failure: GitHubError) -> Response {
    match failure {
        GitHubError::Refused(refusal) => {
            let message =
                non_empty(refusal.github_message.clone()).unwrap_or_else(|| api_error(&refusal));
            error(status(&refusal), &message)
        }
        failure => failed(failure),
    }
}

/// GitHub's status with only `GitHub API error: <status>`, dropping GitHub's own
/// message, as the Next.js handlers that answered a refusal that way did.
fn status_only(failure: GitHubError) -> Response {
    match failure {
        GitHubError::Refused(refusal) => error(status(&refusal), &api_error(&refusal)),
        failure => failed(failure),
    }
}

fn api_error(refusal: &Refusal) -> String {
    format!("GitHub API error: {}", refusal.status)
}

fn status(refusal: &Refusal) -> StatusCode {
    StatusCode::from_u16(refusal.status).unwrap_or(StatusCode::BAD_GATEWAY)
}

/// `429` with the reset, when GitHub refused because no requests are left.
fn rate_limited(failure: &GitHubError) -> Option<Response> {
    let refusal = failure
        .refusal(403)
        .filter(|refusal| refusal.is_used_up())?;
    let body = RateLimited {
        error: "Rate limit exceeded".to_owned(),
        rate_limit_reset: refusal.reset(),
    };
    Some((StatusCode::TOO_MANY_REQUESTS, Json(body)).into_response())
}

/// Each value, when none of them is missing or empty.
fn present<const N: usize>(values: [&Option<String>; N]) -> Option<[&str; N]> {
    let mut found = [""; N];
    for (slot, value) in found.iter_mut().zip(values) {
        *slot = non_empty(value.as_deref())?;
    }
    Some(found)
}

/// A repo given as `owner/name`, or the answer when it's missing or has another shape.
fn owner_and_name(full_name: Option<&str>) -> Result<(&str, &str), Response> {
    let Some(full_name) = non_empty(full_name) else {
        return Err(bad_request("fullName is required"));
    };
    match full_name.split_once('/') {
        Some((owner, name)) if !owner.is_empty() && !name.is_empty() => Ok((owner, name)),
        _ => Err(bad_request("fullName must be in owner/repo format")),
    }
}

#[derive(Deserialize)]
pub(crate) struct RepoQuery {
    owner: Option<String>,
    repo: Option<String>,
    branch: Option<String>,
    username: Option<String>,
}

/// `GET /api/github/repos/settings?owner&repo`: the repo as GitHub describes it.
pub(crate) async fn settings(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo]) = present([&query.owner, &query.repo]) else {
        return Err(bad_request("owner and repo parameters required"));
    };
    match github.repo_settings(owner, repo).await {
        Ok(settings) => Ok(Json(settings).into_response()),
        Err(failure) => Err(status_only(failure)),
    }
}

/// `PATCH /api/github/repos/settings`: changes the settings in the body.
pub(crate) async fn change_settings(
    State(state): State<CodeState>,
    user: User,
    Body(change): Body<RepoSettingsChange>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo]) = present([&change.owner, &change.repo]) else {
        return Err(bad_request("owner and repo parameters required"));
    };
    match github
        .change_repo_settings(owner, repo, &change.settings())
        .await
    {
        Ok(settings) => Ok(Json(settings).into_response()),
        Err(failure) => Err(passed_on(failure)),
    }
}

/// `DELETE /api/github/repos/settings?owner&repo`: deletes the repo on GitHub.
pub(crate) async fn delete_repo(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo]) = present([&query.owner, &query.repo]) else {
        return Err(bad_request("owner and repo parameters required"));
    };
    match github.delete_repo(owner, repo).await {
        Ok(()) => Ok(success()),
        Err(failure) => Err(passed_on(failure)),
    }
}

/// `GET /api/github/repos/collaborators?owner&repo`
pub(crate) async fn collaborators(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo]) = present([&query.owner, &query.repo]) else {
        return Err(bad_request("owner and repo parameters required"));
    };
    match github.collaborators(owner, repo).await {
        Ok(list) => Ok(Json(list).into_response()),
        Err(failure) => Err(passed_on(failure)),
    }
}

/// `PUT /api/github/repos/collaborators`: adds or invites a collaborator.
pub(crate) async fn add_collaborator(
    State(state): State<CodeState>,
    user: User,
    Body(change): Body<CollaboratorChange>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo, username]) = present([&change.owner, &change.repo, &change.username])
    else {
        return Err(bad_request("owner, repo, and username required"));
    };
    let permission = non_empty(change.permission.as_deref()).unwrap_or("push");
    match github
        .add_collaborator(owner, repo, username, permission)
        .await
    {
        Ok(added) => Ok(Json(added).into_response()),
        Err(failure) => Err(passed_on(failure)),
    }
}

/// `DELETE /api/github/repos/collaborators?owner&repo&username`
pub(crate) async fn remove_collaborator(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo, username]) = present([&query.owner, &query.repo, &query.username])
    else {
        return Err(bad_request("owner, repo, and username required"));
    };
    match github.remove_collaborator(owner, repo, username).await {
        Ok(()) => Ok(success()),
        Err(failure) => Err(passed_on(failure)),
    }
}

/// `GET /api/github/repos/branch-protection?owner&repo&branch`
pub(crate) async fn branch_protection(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo, branch]) = present([&query.owner, &query.repo, &query.branch]) else {
        return Err(bad_request("owner, repo, and branch parameters required"));
    };
    match github.branch_protection(owner, repo, branch).await {
        Ok(protection) => Ok(Json(protection).into_response()),
        Err(failure) => Err(passed_on(failure)),
    }
}

/// `PUT /api/github/repos/branch-protection`: sets a branch's rules. The body is the owner,
/// the repo and the branch, and the rules as GitHub's "Update branch protection" takes
/// them, which are passed on as they came.
pub(crate) async fn protect_branch(
    State(state): State<CodeState>,
    user: User,
    Body(mut body): Body<Map<String, Value>>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let mut take = |name: &str| match body.remove(name) {
        Some(Value::String(text)) => Some(text),
        _ => None,
    };
    let (owner, repo, branch) = (take("owner"), take("repo"), take("branch"));
    let Some([owner, repo, branch]) = present([&owner, &repo, &branch]) else {
        return Err(bad_request("owner, repo, and branch required"));
    };
    match github
        .protect_branch(owner, repo, branch, &Value::Object(body))
        .await
    {
        Ok(rules) => Ok(Json(rules).into_response()),
        Err(failure) => Err(passed_on(failure)),
    }
}

/// `DELETE /api/github/repos/branch-protection?owner&repo&branch`
pub(crate) async fn unprotect_branch(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo, branch]) = present([&query.owner, &query.repo, &query.branch]) else {
        return Err(bad_request("owner, repo, and branch required"));
    };
    match github.unprotect_branch(owner, repo, branch).await {
        Ok(()) => Ok(success()),
        Err(failure) => Err(passed_on(failure)),
    }
}

/// `POST /api/github/repos/branches`: creates a branch at a commit.
pub(crate) async fn create_branch(
    State(state): State<CodeState>,
    user: User,
    Body(new): Body<NewBranch>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo, branch, sha]) = present([&new.owner, &new.repo, &new.branch, &new.sha])
    else {
        return Err(bad_request("owner, repo, branch, and sha are required"));
    };
    match github.create_branch(owner, repo, branch, sha).await {
        Ok(created) => Ok(Json(created).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `PUT /api/github/repos/contents`: saves a file in one commit.
pub(crate) async fn save_file(
    State(state): State<CodeState>,
    user: User,
    Body(change): Body<FileChange>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let required = [
        &change.owner,
        &change.repo,
        &change.path,
        &change.content,
        &change.message,
    ];
    let Some([owner, repo, path, content, message]) = present(required) else {
        return Err(bad_request(
            "owner, repo, path, content, and message are required",
        ));
    };
    let write = FileWrite {
        content,
        message,
        sha: non_empty(change.sha.as_deref()),
        branch: non_empty(change.branch.as_deref()),
    };
    match github.save_file(owner, repo, path, write).await {
        Ok(saved) => Ok(Json(saved).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `DELETE /api/github/repos/contents`: deletes a file in one commit. The file is in the
/// body, as the Next.js handler read it.
pub(crate) async fn delete_file(
    State(state): State<CodeState>,
    user: User,
    Body(deletion): Body<FileDeletion>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let required = [
        &deletion.owner,
        &deletion.repo,
        &deletion.path,
        &deletion.sha,
        &deletion.message,
    ];
    let Some([owner, repo, path, sha, message]) = present(required) else {
        return Err(bad_request(
            "owner, repo, path, sha, and message are required",
        ));
    };
    let change = FileDelete {
        sha,
        message,
        branch: non_empty(deletion.branch.as_deref()),
    };
    match github.delete_file(owner, repo, path, change).await {
        Ok(deleted) => Ok(Json(deleted).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `POST /api/github/fork`: forks a repo to the user's account.
pub(crate) async fn fork(
    State(state): State<CodeState>,
    user: User,
    Body(name): Body<GitHubRepoName>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = owner_and_name(name.full_name.as_deref())?;
    match github.fork(owner, repo).await {
        Ok(fork) => Ok(Json(fork).into_response()),
        Err(failure) => {
            if let Some(answer) = rate_limited(&failure) {
                return Err(answer);
            }
            if failure.refusal(403).is_some() {
                // The token lacks a right that forking needs. It is kept: signing in with
                // GitHub again can grant the right.
                let body = PermissionNeeded {
                    error: "Insufficient permissions. Please re-authorize.".to_owned(),
                    reauth: true,
                };
                return Err((StatusCode::FORBIDDEN, Json(body)).into_response());
            }
            Err(status_only(failure))
        }
    }
}

/// `POST /api/github/sync-fork`: brings a fork's branch up to date with its parent.
pub(crate) async fn sync_fork(
    State(state): State<CodeState>,
    user: User,
    Body(sync): Body<ForkSync>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some([owner, repo]) = present([&sync.owner, &sync.repo]) else {
        return Err(bad_request("owner and repo are required"));
    };
    let branch = non_empty(sync.branch.as_deref());
    match github.sync_fork(owner, repo, branch).await {
        Ok(synced) => Ok(Json(synced).into_response()),
        Err(failure) if failure.refusal(409).is_some() => Err(error(
            StatusCode::CONFLICT,
            "Merge conflict — sync manually on GitHub",
        )),
        Err(failure) if failure.refusal(422).is_some() => Err(error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Already up to date",
        )),
        Err(failure) => Err(failed(failure)),
    }
}

#[derive(Deserialize)]
pub(crate) struct StarQuery {
    #[serde(rename = "fullName")]
    full_name: Option<String>,
}

/// `GET /api/github/star?fullName=owner/name`: whether the user starred the repo.
pub(crate) async fn is_starred(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<StarQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = owner_and_name(query.full_name.as_deref())?;
    match github.is_starred(owner, repo).await {
        Ok(starred) => Ok(Json(Starred { starred }).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `PUT /api/github/star`: stars a repo.
pub(crate) async fn star(
    State(state): State<CodeState>,
    user: User,
    Body(name): Body<GitHubRepoName>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = owner_and_name(name.full_name.as_deref())?;
    match github.star(owner, repo).await {
        Ok(()) => Ok(Json(Starred { starred: true }).into_response()),
        Err(failure) => Err(rate_limited(&failure).unwrap_or_else(|| status_only(failure))),
    }
}

/// `DELETE /api/github/star`: unstars a repo.
pub(crate) async fn unstar(
    State(state): State<CodeState>,
    user: User,
    Body(name): Body<GitHubRepoName>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = owner_and_name(name.full_name.as_deref())?;
    match github.unstar(owner, repo).await {
        Ok(()) => Ok(Json(Starred { starred: false }).into_response()),
        Err(failure) => Err(rate_limited(&failure).unwrap_or_else(|| status_only(failure))),
    }
}
