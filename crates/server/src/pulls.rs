//! A repo's pull requests on GitHub, with the signed-in user's token.
//!
//! Each handler first checks that the user has a GitHub token, as the Next.js handlers
//! did, then the owner and repo, then the pull request's number, and only then reads
//! the body. A failure that the handler doesn't answer itself gets GitHub's own status
//! and message, so a merge conflict answers `405` with GitHub's words.

use axum::{
    Json,
    body::Bytes,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use repovault_core::pulls::{
    Merge, NewPullRequest, NewReply, NewReviewComment, PullRequestDraft, PullState,
    ReviewCommentDraft, ReviewEvent, ReviewSubmission, StateChange,
};
use serde::{Deserialize, de::DeserializeOwned};

use crate::{
    code::{
        CodeState, PageQuery, as_user, bad_request, failed, list_failed, number, page_answer,
        page_repo,
    },
    vault::{Answer, User, error, non_empty},
};

#[derive(Deserialize)]
pub(crate) struct PullQuery {
    owner: Option<String>,
    repo: Option<String>,
    state: Option<String>,
    page: Option<String>,
    per_page: Option<String>,
}

impl PullQuery {
    /// The owner and repo, or the answer when either is missing.
    fn repo(&self) -> Result<(&str, &str), Response> {
        match (
            non_empty(self.owner.as_deref()),
            non_empty(self.repo.as_deref()),
        ) {
            (Some(owner), Some(repo)) => Ok((owner, repo)),
            _ => Err(bad_request("owner and repo parameters required")),
        }
    }
}

/// The pull request's number from the path: a whole number from 1.
fn pull_number(text: &str) -> Result<u32, Response> {
    text.parse()
        .ok()
        .filter(|number| *number >= 1)
        .ok_or_else(|| bad_request("The pull request number must be a whole number from 1"))
}

/// The body as JSON of this shape, or a `400`.
fn body<T: DeserializeOwned>(bytes: &Bytes) -> Result<T, Response> {
    serde_json::from_slice(bytes)
        .map_err(|_| error(StatusCode::BAD_REQUEST, "Invalid request body"))
}

/// `GET /api/github/pulls?owner&repo[&state][&page][&per_page]`: a page of pull requests,
/// the last updated first, cached for the user.
pub(crate) async fn list(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<PullQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let Some(pull_state) = PullState::parse(non_empty(query.state.as_deref()).unwrap_or("all"))
    else {
        return Err(bad_request("state must be open, closed or all"));
    };
    let Some(page) = number(query.page.clone(), 1, 1, u32::MAX) else {
        return Err(bad_request("page must be a whole number from 1"));
    };
    let Some(per_page) = number(query.per_page.clone(), 25, 1, 100) else {
        return Err(bad_request("per_page must be a whole number from 1 to 100"));
    };
    match github
        .pull_list(owner, repo, pull_state, page, per_page)
        .await
    {
        Ok(list) => Ok(Json(list).into_response()),
        Err(failure) => Err(list_failed(failure)),
    }
}

/// `GET /api/github/pulls/{number}?owner&repo`: one pull request.
pub(crate) async fn detail(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<PullQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let number = pull_number(&number)?;
    match github.pull_detail(owner, repo, number).await {
        Ok(pull) => Ok(Json(pull).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/pulls/{number}/files?owner&repo`: the files it changes.
pub(crate) async fn files(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<PullQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let number = pull_number(&number)?;
    match github.pull_files(owner, repo, number).await {
        Ok(files) => Ok(Json(files).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/pulls/{number}/comments?owner&repo`: the comments on lines of its diff.
pub(crate) async fn comments(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<PullQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let number = pull_number(&number)?;
    match github.review_comments(owner, repo, number).await {
        Ok(comments) => Ok(Json(comments).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/pulls/{number}/reviews?owner&repo`: its reviews.
pub(crate) async fn reviews(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<PullQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let number = pull_number(&number)?;
    match github.reviews(owner, repo, number).await {
        Ok(reviews) => Ok(Json(reviews).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `POST /api/github/pulls/create`: opens a pull request. The owner and repo are in the
/// body.
pub(crate) async fn create(State(state): State<CodeState>, user: User, bytes: Bytes) -> Answer {
    let github = as_user(&state, &user).await?;
    let new: NewPullRequest = body(&bytes)?;
    let (Some(owner), Some(repo), Some(title), Some(head), Some(base)) = (
        non_empty(new.owner.as_deref()),
        non_empty(new.repo.as_deref()),
        non_empty(new.title.as_deref()),
        non_empty(new.head.as_deref()),
        non_empty(new.base.as_deref()),
    ) else {
        return Err(bad_request(
            "owner, repo, title, head, and base are required",
        ));
    };
    let draft = PullRequestDraft {
        owner,
        repo,
        title,
        body: new.body.as_deref().unwrap_or_default(),
        head,
        base,
        draft: new.draft.unwrap_or(false),
    };
    match github.create_pull_request(&draft).await {
        Ok(created) => Ok(Json(created).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `POST /api/github/pulls/{number}/reviews/comments?owner&repo`: comments on a line.
pub(crate) async fn create_review_comment(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<PullQuery>,
    bytes: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let number = pull_number(&number)?;
    let new: NewReviewComment = body(&bytes)?;
    let (Some(text), Some(path), Some(commit_id)) = (
        non_empty(new.body.as_deref()),
        non_empty(new.path.as_deref()),
        non_empty(new.commit_id.as_deref()),
    ) else {
        return Err(bad_request("body, path, and commit_id are required"));
    };
    let comment = ReviewCommentDraft {
        body: text,
        path,
        // Line 0 is no line, as the Next.js handler read it.
        line: new.line.filter(|line| *line != 0),
        side: non_empty(new.side.as_deref()).unwrap_or("RIGHT"),
        commit_id,
    };
    match github
        .create_review_comment(owner, repo, number, &comment)
        .await
    {
        Ok(created) => Ok(Json(created).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `POST /api/github/pulls/{number}/comments/reply?owner&repo`: replies to a thread.
pub(crate) async fn reply(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<PullQuery>,
    bytes: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let number = pull_number(&number)?;
    let new: NewReply = body(&bytes)?;
    let (Some(text), Some(in_reply_to)) = (
        non_empty(new.body.as_deref()),
        new.in_reply_to.filter(|id| *id != 0),
    ) else {
        return Err(bad_request("body and in_reply_to are required"));
    };
    match github
        .reply_to_comment(owner, repo, number, in_reply_to, text)
        .await
    {
        Ok(created) => Ok(Json(created).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `POST /api/github/pulls/{number}/reviews/submit?owner&repo`: submits a review.
pub(crate) async fn submit_review(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<PullQuery>,
    bytes: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let number = pull_number(&number)?;
    let submission: ReviewSubmission = body(&bytes)?;
    let Some(event) = submission
        .event
        .and_then(|event| serde_json::from_value::<ReviewEvent>(event).ok())
    else {
        return Err(bad_request(
            "event must be APPROVE, REQUEST_CHANGES, or COMMENT",
        ));
    };
    let text = submission.body.as_deref().unwrap_or_default();
    let comments = submission.comments.unwrap_or_default();
    match github
        .submit_review(owner, repo, number, event, text, &comments)
        .await
    {
        Ok(review) => Ok(Json(review).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `PUT /api/github/pulls/{number}/merge?owner&repo`: merges it.
pub(crate) async fn merge(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<PullQuery>,
    bytes: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let number = pull_number(&number)?;
    let merge: Merge = body(&bytes)?;
    match github.merge_pull_request(owner, repo, number, &merge).await {
        Ok(merged) => Ok(Json(merged).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `PATCH /api/github/pulls/{number}/state?owner&repo`: closes or reopens it.
pub(crate) async fn set_state(
    State(state): State<CodeState>,
    user: User,
    Path(number): Path<String>,
    Query(query): Query<PullQuery>,
    bytes: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = query.repo()?;
    let number = pull_number(&number)?;
    let change: StateChange = body(&bytes)?;
    let open = match change.state.as_ref().and_then(|state| state.as_str()) {
        Some("open") => true,
        Some("closed") => false,
        _ => return Err(bad_request("state must be 'open' or 'closed'")),
    };
    match github
        .set_pull_request_open(owner, repo, number, open)
        .await
    {
        Ok(changed) => Ok(Json(changed).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/pages/viewer/new-pull-request?owner&repo`: the props of the page that opens
/// a pull request.
pub(crate) async fn new_pull_request_page(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<PageQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = page_repo(&query, &[])?;
    page_answer(github.new_pull_request_page(owner, repo).await)
}
