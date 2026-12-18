//! A repo's insights with the user's token: analytics, GitHub's security alerts and
//! GitHub's projects.

use axum::{
    Json,
    extract::{Query, State},
    response::IntoResponse,
};
use serde::Deserialize;

use crate::{
    code::{CodeState, as_user, bad_request, failed, is_name, number},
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
    fn repo(&self) -> Option<(&str, &str)> {
        Some((
            non_empty(self.owner.as_deref())?,
            non_empty(self.repo.as_deref())?,
        ))
    }
}

/// `GET /api/github/analytics?owner&repo[&days]`: the repo's delivery over the last
/// `days` days, 30 unless asked.
pub(crate) async fn analytics(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request("owner and repo required"));
    };
    if !is_name(owner) || !is_name(repo) {
        return Err(bad_request("Invalid repo identifier"));
    }
    let Some(days) = number(query.days.clone(), 30, 1, LONGEST_PERIOD) else {
        return Err(bad_request(&format!(
            "days must be a whole number from 1 to {LONGEST_PERIOD}"
        )));
    };
    match github.analytics(owner, repo, days).await {
        Ok(analytics) => Ok(Json(analytics).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/security?owner&repo`: the repo's open alerts and its packages.
pub(crate) async fn security(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request("owner and repo required"));
    };
    match github.security_overview(owner, repo).await {
        Ok(overview) => Ok(Json(overview).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/projects?owner&repo`: the repo's GitHub projects.
pub(crate) async fn projects(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request("owner and repo required"));
    };
    match github.projects(owner, repo).await {
        Ok(projects) => Ok(Json(projects).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}
