//! A repo's GitHub issues, their comments, labels and milestones, with the signed-in
//! user's token.
//!
//! As in the Next.js handlers, each one first checks that the user has a GitHub token,
//! then reads the repo from the query, and only then reads the body. GitHub's refusals
//! are passed on with their status, as for code browsing.

use axum::{
    Json,
    body::Bytes,
    extract::{Path, Query, State},
    response::IntoResponse,
};
use repovault_core::issues::{
    Direction, IssueFilter, IssueSort, IssueState, IssueUpdate, NewComment, NewIssue,
};
use serde::Deserialize;

use crate::{
    code::{CodeState, as_user, bad_request, failed, number},
    vault::{Answer, User, non_empty, parse_body},
};

const NO_REPO: &str = "owner and repo parameters required";

#[derive(Deserialize)]
pub(crate) struct RepoQuery {
    owner: Option<String>,
    repo: Option<String>,
}

impl RepoQuery {
    fn repo(&self) -> Option<(&str, &str)> {
        Some((
            non_empty(self.owner.as_deref())?,
            non_empty(self.repo.as_deref())?,
        ))
    }
}

#[derive(Deserialize)]
pub(crate) struct ListQuery {
    owner: Option<String>,
    repo: Option<String>,
    state: Option<String>,
    labels: Option<String>,
    sort: Option<String>,
    direction: Option<String>,
    page: Option<String>,
    per_page: Option<String>,
}

/// A parameter that is one of GitHub's names, or its default when it is missing.
fn named<T: Default>(text: Option<&str>, parse: fn(&str) -> Option<T>) -> Option<T> {
    match non_empty(text) {
        None => Some(T::default()),
        Some(text) => parse(text),
    }
}

/// An issue's number from the path: a whole number from 1.
fn issue_number(text: &str) -> Result<u32, axum::response::Response> {
    text.parse()
        .ok()
        .filter(|number| *number >= 1)
        .ok_or_else(|| bad_request("the issue number must be a whole number from 1"))
}

/// `GET /api/github/issues?owner&repo[&state][&labels][&sort][&direction][&page][&per_page]`:
/// one page of a repo's issues, without its pull requests.
pub(crate) async fn list(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<ListQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (Some(owner), Some(repo)) = (
        non_empty(query.owner.as_deref()),
        non_empty(query.repo.as_deref()),
    ) else {
        return Err(bad_request(NO_REPO));
    };
    let Some(issue_state) = named(query.state.as_deref(), IssueState::parse) else {
        return Err(bad_request("state must be open, closed or all"));
    };
    let Some(sort) = named(query.sort.as_deref(), IssueSort::parse) else {
        return Err(bad_request("sort must be created, updated or comments"));
    };
    let Some(direction) = named(query.direction.as_deref(), Direction::parse) else {
        return Err(bad_request("direction must be asc or desc"));
    };
    let Some(page) = number(query.page.clone(), 1, 1, u32::MAX) else {
        return Err(bad_request("page must be a whole number from 1"));
    };
    let Some(per_page) = number(query.per_page.clone(), 25, 1, 100) else {
        return Err(bad_request("per_page must be a whole number from 1 to 100"));
    };
    let filter = IssueFilter {
        state: issue_state,
        labels: non_empty(query.labels.as_deref()),
        sort,
        direction,
        page,
        per_page,
    };
    match github.issue_list(owner, repo, &filter).await {
        Ok(list) => Ok(Json(list).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/issues/{number}?owner&repo`: one issue.
pub(crate) async fn detail(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request(NO_REPO));
    };
    let number = issue_number(&number)?;
    match github.issue(owner, repo, number).await {
        Ok(issue) => Ok(Json(issue).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `PATCH /api/github/issues/{number}?owner&repo`: changes an issue.
pub(crate) async fn update(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<RepoQuery>,
    body: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request(NO_REPO));
    };
    let number = issue_number(&number)?;
    let update: IssueUpdate = parse_body(&body)?;
    match github.update_issue(owner, repo, number, &update).await {
        Ok(issue) => Ok(Json(issue).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `POST /api/github/issues/create?owner&repo`: opens an issue.
pub(crate) async fn create(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
    body: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request(NO_REPO));
    };
    let issue: NewIssue = parse_body(&body)?;
    match github.create_issue(owner, repo, &issue).await {
        Ok(issue) => Ok(Json(issue).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/issues/{number}/comments?owner&repo`: the first 50 comments.
pub(crate) async fn comments(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request(NO_REPO));
    };
    let number = issue_number(&number)?;
    match github.issue_comments(owner, repo, number).await {
        Ok(comments) => Ok(Json(comments).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `POST /api/github/issues/{number}/comments?owner&repo`: adds a comment.
pub(crate) async fn add_comment(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<RepoQuery>,
    body: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request(NO_REPO));
    };
    let number = issue_number(&number)?;
    let comment: NewComment = parse_body(&body)?;
    match github
        .add_issue_comment(owner, repo, number, &comment)
        .await
    {
        Ok(comment) => Ok(Json(comment).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/labels?owner&repo`: the first 100 of a repo's labels.
pub(crate) async fn labels(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request(NO_REPO));
    };
    match github.labels(owner, repo).await {
        Ok(labels) => Ok(Json(labels).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/milestones?owner&repo`: the first 100 of a repo's open milestones.
pub(crate) async fn milestones(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let Some((owner, repo)) = query.repo() else {
        return Err(bad_request(NO_REPO));
    };
    match github.milestones(owner, repo).await {
        Ok(milestones) => Ok(Json(milestones).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}
