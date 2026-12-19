//! Imports from GitHub: the user's starred, owned and forked repos, the latest release of
//! each saved repo, the people the user follows, and one repo by its name.

use axum::{
    Json,
    body::Bytes,
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use repovault_core::{
    github::GitHubError,
    imports::{
        self, DEFAULT_RELEASE_LIMIT, FollowingImported, FollowingRefused, ReleaseImport, RepoList,
        ReposImported, SingleImport, SingleImported,
    },
};
use serde_json::Value;

use crate::{
    github_handler::{CodeState, as_user, bad_request, failed, reauth_required, unexpected},
    vault::{Answer, OrServerError, User, error, parse_body, server_error},
};

/// The answer for a failure while reading one of the user's lists: `github_reauth_required`
/// when GitHub refused the token, and otherwise a `500` that names GitHub's status.
fn list_failed(failure: GitHubError) -> Response {
    match failure {
        GitHubError::TokenRefused => reauth_required(),
        GitHubError::Database(failure) => server_error(&failure),
        GitHubError::Refused(refusal) => {
            tracing::warn!(
                status = refusal.status,
                message = refusal.message,
                "GitHub refused a list to import"
            );
            error(
                StatusCode::INTERNAL_SERVER_ERROR,
                &format!("GitHub API error: {}", refusal.status),
            )
        }
        failure => unexpected(&failure),
    }
}

async fn import_list(state: &CodeState, user: &User, list: RepoList) -> Answer {
    let github = as_user(state, user).await?;
    let stats = imports::import_repos(&state.database, &github, &user.0, list)
        .await
        .map_err(list_failed)?;
    Ok(Json(ReposImported::from(stats)).into_response())
}

/// `POST /api/import/stars`: saves the user's starred repos.
pub(crate) async fn stars(State(state): State<CodeState>, user: User) -> Answer {
    import_list(&state, &user, RepoList::Starred).await
}

/// `POST /api/import/owned`: saves the repos the user owns.
pub(crate) async fn owned(State(state): State<CodeState>, user: User) -> Answer {
    import_list(&state, &user, RepoList::Owned).await
}

/// `POST /api/import/forks`: saves the user's forks, with how far each is from its parent.
pub(crate) async fn forks(State(state): State<CodeState>, user: User) -> Answer {
    import_list(&state, &user, RepoList::Forked).await
}

/// The number of repos a release import checks. A body that is missing or isn't JSON, and
/// a limit that isn't a number or is `0`, check the default, as the Next.js handler did.
/// Any other number must be whole and from 1.
fn release_limit(body: &[u8]) -> Result<u32, Response> {
    let limit = serde_json::from_slice::<ReleaseImport>(body)
        .ok()
        .and_then(|body| body.limit);
    match limit {
        Some(Value::Number(number)) if number.as_f64() != Some(0.0) => number
            .as_u64()
            .filter(|limit| *limit >= 1)
            .map(|limit| u32::try_from(limit).unwrap_or(u32::MAX))
            .ok_or_else(|| bad_request("limit must be a whole number from 1")),
        _ => Ok(DEFAULT_RELEASE_LIMIT),
    }
}

/// `POST /api/import/releases` with an optional `{ "limit": n }`: checks the latest
/// release of up to `limit` of the user's saved repos, those never checked first.
pub(crate) async fn releases(State(state): State<CodeState>, user: User, body: Bytes) -> Answer {
    let github = as_user(&state, &user).await?;
    let limit = release_limit(&body)?;
    let stats = imports::import_releases(&state.database, &github, &user.0, limit)
        .await
        .or_500()?;
    Ok(Json(imports::ReleasesImported::from(stats)).into_response())
}

/// `POST /api/import/following`: saves the people the user follows on GitHub.
pub(crate) async fn following(State(state): State<CodeState>, user: User) -> Answer {
    let github = as_user(&state, &user).await?;
    match imports::import_following(&state.database, &github, &user.0).await {
        Ok((imported, total)) => Ok(Json(FollowingImported {
            success: true,
            imported,
            total,
        })
        .into_response()),
        Err(GitHubError::Refused(refusal)) => {
            tracing::warn!(
                status = refusal.status,
                "GitHub refused the people the user follows"
            );
            Err((
                StatusCode::BAD_GATEWAY,
                Json(FollowingRefused::new(refusal.status)),
            )
                .into_response())
        }
        Err(failure) => Err(list_failed(failure)),
    }
}

/// Whether JavaScript counts a value as true.
fn truthy(value: Option<&Value>) -> bool {
    match value {
        None | Some(Value::Null) => false,
        Some(Value::Bool(value)) => *value,
        Some(Value::Number(number)) => number.as_f64().is_some_and(|number| number != 0.0),
        Some(Value::String(text)) => !text.is_empty(),
        Some(Value::Array(_) | Value::Object(_)) => true,
    }
}

/// `POST /api/repos/import-single` with `{ "fullName": "owner/name", "star"?: true }`:
/// saves a repo by its name, `201`, or answers the user's own entry for it, `200`.
///
/// The token is checked before the body is read.
pub(crate) async fn single(State(state): State<CodeState>, user: User, body: Bytes) -> Answer {
    let github = as_user(&state, &user).await?;
    let body: SingleImport = parse_body(&body)?;
    let Some(Value::String(full_name)) = body.full_name.filter(|name| name != "") else {
        return Err(bad_request("fullName is required"));
    };
    let parts: Vec<&str> = full_name.split('/').collect();
    let [owner, name] = parts[..] else {
        return Err(bad_request("Invalid fullName format (expected owner/name)"));
    };
    if owner.is_empty() || name.is_empty() {
        return Err(bad_request("Invalid fullName format (expected owner/name)"));
    }
    let imported = imports::import_single(
        &state.database,
        &github,
        &user.0,
        &full_name,
        (owner, name),
        truthy(body.star.as_ref()),
    )
    .await
    .map_err(failed)?;
    Ok(match imported {
        SingleImported::Saved(repo) => (StatusCode::CREATED, Json(repo)).into_response(),
        SingleImported::AlreadySaved(repo) => Json(repo).into_response(),
    })
}
