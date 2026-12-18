//! A repo's insights with the user's token: analytics, GitHub's security alerts and
//! GitHub's projects.

use axum::{
    extract::{Query, State},
    response::Response,
};
use serde::Deserialize;

use crate::{
    user_github::{GitHubState, as_user, bad_request, is_name, json_or_failed, number},
    vault::{Answer, User, non_empty},
};

/// The longest period the analytics look back over, in days: ten years.
const LONGEST_PERIOD: u32 = 3650;

#[derive(Deserialize)]
pub(crate) struct RepoQuery {
    owner: Option<String>,
    repo: Option<String>,
    days: Option<String>,
}

impl RepoQuery {
    /// The owner and repo, or a `400` when either is missing.
    fn repo(&self) -> Result<(&str, &str), Response> {
        non_empty(self.owner.as_deref())
            .zip(non_empty(self.repo.as_deref()))
            .ok_or_else(|| bad_request("owner and repo required"))
    }
}

/// `GET /api/github/analytics?owner&repo[&days]`: the repo's delivery over the last
/// `days` days, 30 unless asked.
pub(crate) async fn analytics(
    State(state): State<GitHubState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    if !is_name(owner) || !is_name(repo) {
        return Err(bad_request("Invalid repo identifier"));
    }
    let Some(days) = number(query.days.clone(), 30, 1, LONGEST_PERIOD) else {
        return Err(bad_request(&format!(
            "days must be a whole number from 1 to {LONGEST_PERIOD}"
        )));
    };
    json_or_failed(github.analytics(owner, repo, days).await)
}

/// `GET /api/github/security?owner&repo`: the repo's open alerts and its packages.
pub(crate) async fn security(
    State(state): State<GitHubState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    json_or_failed(github.security_overview(owner, repo).await)
}

/// `GET /api/github/projects?owner&repo`: the repo's GitHub projects.
pub(crate) async fn projects(
    State(state): State<GitHubState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    json_or_failed(github.projects(owner, repo).await)
}
