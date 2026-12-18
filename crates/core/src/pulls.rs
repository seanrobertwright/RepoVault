//! A repo's pull requests on GitHub, as the user sees them with their own token: listing
//! and reading them, reviewing and commenting on them, and creating, merging, closing and
//! reopening them. Where an answer holds GitHub's own objects, they are passed on as
//! GitHub sent them.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::{
    code::GitHubJson,
    github::{Address, AsUser, ChangeMethod, GitHubError},
};

/// GitHub's numbers as the API sends them. The generated TypeScript has no 64-bit integers.
fn count(number: i64) -> i32 {
    i32::try_from(number).unwrap_or(if number < 0 { i32::MIN } else { i32::MAX })
}

fn pulls_address(owner: &str, repo: &str) -> Address {
    Address::new(&["repos", owner, repo, "pulls"])
}

fn pull_address(owner: &str, repo: &str, number: u32) -> Address {
    pulls_address(owner, repo).and(&number.to_string())
}

/// Which pull requests a list shows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PullState {
    Open,
    Closed,
    All,
}

impl PullState {
    /// The state as GitHub names it, or `None` for a name it doesn't have.
    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "open" => Some(Self::Open),
            "closed" => Some(Self::Closed),
            "all" => Some(Self::All),
            _ => None,
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::Closed => "closed",
            Self::All => "all",
        }
    }
}

/// One page of a repo's pull requests, from `GET /api/github/pulls`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PullList {
    /// GitHub's pull requests, the last updated first. Each one also has `mergedState`:
    /// `merged` once it is merged, and otherwise its `state`.
    #[specta(type = Vec<GitHubJson>)]
    pub items: Value,
    /// Whether there is another page after this one.
    pub has_more: bool,
    /// How many requests GitHub allows before its rate limit, or -1 if it didn't say.
    #[specta(type = i32)]
    pub rate_limit_remaining: i64,
    /// When the rate limit starts again, in seconds since 1970, or 0.
    #[specta(type = i32)]
    pub rate_limit_reset: i64,
}

/// Adds `mergedState` to each of GitHub's pull requests.
fn with_merged_state(mut items: Value) -> Value {
    if let Value::Array(pulls) = &mut items {
        for pull in pulls.iter_mut().filter_map(Value::as_object_mut) {
            let merged = pull
                .get("merged_at")
                .is_some_and(|merged_at| !merged_at.is_null() && merged_at != "");
            let state = if merged {
                Value::from("merged")
            } else {
                pull.get("state").cloned().unwrap_or(Value::Null)
            };
            pull.insert("mergedState".to_owned(), state);
        }
    }
    items
}

/// A person on GitHub, as the pull request pages show them.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Serialize, Type)]
pub struct Person {
    pub login: String,
    pub avatar_url: String,
}

/// A branch of a pull request, with its last commit.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Serialize, Type)]
pub struct HeadBranch {
    pub sha: String,
    #[serde(rename = "ref")]
    pub branch: String,
}

/// The branch a pull request merges into.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Serialize, Type)]
pub struct BaseBranch {
    #[serde(rename = "ref")]
    pub branch: String,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubPull {
    number: i64,
    title: String,
    body: Option<String>,
    state: String,
    draft: bool,
    merged: bool,
    mergeable: Option<bool>,
    mergeable_state: String,
    head: HeadBranch,
    base: BaseBranch,
    user: Value,
    labels: Value,
    assignees: Value,
    requested_reviewers: Value,
    created_at: String,
    updated_at: String,
    merged_at: Option<String>,
    additions: i64,
    deletions: i64,
    changed_files: i64,
    html_url: String,
}

/// One pull request, from `GET /api/github/pulls/{number}`. The names are GitHub's.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct PullDetail {
    pub title: String,
    pub body: Option<String>,
    /// `open` or `closed`. A merged one is closed, with `merged` set.
    pub state: String,
    pub draft: bool,
    pub merged: bool,
    /// Null while GitHub is still working it out.
    pub mergeable: Option<bool>,
    /// GitHub's word for why it can or can't be merged, such as `clean` or `dirty`.
    pub mergeable_state: String,
    pub head: HeadBranch,
    pub base: BaseBranch,
    /// GitHub's user who opened it, or null for a deleted account.
    #[specta(type = GitHubJson)]
    pub user: Value,
    #[specta(type = Vec<GitHubJson>)]
    pub labels: Value,
    #[specta(type = Vec<GitHubJson>)]
    pub assignees: Value,
    #[specta(type = Vec<GitHubJson>)]
    pub requested_reviewers: Value,
    pub created_at: String,
    pub updated_at: String,
    pub merged_at: Option<String>,
    pub additions: i32,
    pub deletions: i32,
    pub changed_files: i32,
    pub html_url: String,
}

/// A file that a pull request changes, from `GET /api/github/pulls/{number}/files`.
#[derive(Clone, Debug, PartialEq, Deserialize, Serialize, Type)]
pub struct PullFile {
    pub filename: String,
    /// GitHub's word for the change, such as `added`, `modified` or `renamed`.
    pub status: String,
    pub additions: i32,
    pub deletions: i32,
    pub changes: i32,
    /// The diff. GitHub leaves it out for a binary file or a large diff.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub patch: Option<String>,
    /// For a renamed file, its name before.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub previous_filename: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubComment {
    id: i64,
    path: String,
    line: Option<i64>,
    side: Option<String>,
    body: String,
    user: Option<Person>,
    created_at: String,
    updated_at: String,
    diff_hunk: String,
    in_reply_to_id: Option<i64>,
}

/// A comment on a line of a pull request's diff, from
/// `GET /api/github/pulls/{number}/comments`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct ReviewComment {
    /// GitHub's IDs are past 32 bits and below 2^53, so they are sent whole, as a
    /// JavaScript number holds them. Only the TypeScript type says `number`.
    #[specta(type = i32)]
    pub id: i64,
    pub path: String,
    /// Null when the line is no longer in the diff.
    pub line: Option<i32>,
    /// `LEFT` for a removed line, `RIGHT` for any other.
    pub side: Option<String>,
    pub body: String,
    /// Null for a deleted account.
    pub user: Option<Person>,
    pub created_at: String,
    pub updated_at: String,
    pub diff_hunk: String,
    /// The comment that starts the thread, for a reply.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional, type = i32)]
    pub in_reply_to_id: Option<i64>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubReview {
    id: i64,
    user: Option<Person>,
    state: String,
    body: String,
    submitted_at: Option<String>,
    html_url: String,
}

/// A review of a pull request, from `GET /api/github/pulls/{number}/reviews`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Review {
    #[specta(type = i32)]
    pub id: i64,
    pub user: Option<Person>,
    /// GitHub's word, such as `APPROVED`, `CHANGES_REQUESTED`, `COMMENTED` or `PENDING`.
    pub state: String,
    pub body: String,
    /// Missing until the review is submitted.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub submitted_at: Option<String>,
    pub html_url: String,
}

/// What the new-pull-request page shows, from `GET /api/pages/viewer/new-pull-request`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewPullRequestPage {
    /// The branch a new pull request merges into, unless the user picks another.
    pub default_branch: String,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct RepoBranch {
    default_branch: String,
}

impl AsUser<'_> {
    /// One page of pull requests, the last updated first, from the user's cache when it
    /// is fresh.
    pub async fn pull_list(
        &self,
        owner: &str,
        repo: &str,
        state: PullState,
        page: u32,
        per_page: u32,
    ) -> Result<PullList, GitHubError> {
        let address = pulls_address(owner, repo)
            .with("state", state.name())
            .with("per_page", per_page)
            .with("page", page)
            .with("sort", "updated")
            .with("direction", "desc");
        let cached = self.get_cached(&address).await?;
        Ok(PullList {
            items: with_merged_state(cached.data),
            has_more: cached.has_more,
            rate_limit_remaining: cached.rate_limit_remaining,
            rate_limit_reset: cached.rate_limit_reset,
        })
    }

    /// One pull request.
    pub async fn pull_detail(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
    ) -> Result<PullDetail, GitHubError> {
        let pull: GitHubPull = self.get_json(&pull_address(owner, repo, number)).await?;
        Ok(PullDetail {
            title: pull.title,
            body: pull.body,
            state: pull.state,
            draft: pull.draft,
            merged: pull.merged,
            mergeable: pull.mergeable,
            mergeable_state: pull.mergeable_state,
            head: pull.head,
            base: pull.base,
            user: pull.user,
            labels: pull.labels,
            assignees: pull.assignees,
            requested_reviewers: pull.requested_reviewers,
            created_at: pull.created_at,
            updated_at: pull.updated_at,
            merged_at: pull.merged_at,
            additions: count(pull.additions),
            deletions: count(pull.deletions),
            changed_files: count(pull.changed_files),
            html_url: pull.html_url,
        })
    }

    /// The first 100 files that a pull request changes.
    pub async fn pull_files(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
    ) -> Result<Vec<PullFile>, GitHubError> {
        let address = pull_address(owner, repo, number)
            .and("files")
            .with("per_page", 100);
        self.get_json(&address).await
    }

    /// The first 100 comments on lines of a pull request's diff, in GitHub's order.
    pub async fn review_comments(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
    ) -> Result<Vec<ReviewComment>, GitHubError> {
        let address = pull_address(owner, repo, number)
            .and("comments")
            .with("per_page", 100);
        let comments: Vec<GitHubComment> = self.get_json(&address).await?;
        Ok(comments
            .into_iter()
            .map(|comment| ReviewComment {
                id: comment.id,
                path: comment.path,
                line: comment.line.map(count),
                side: comment.side,
                body: comment.body,
                user: comment.user,
                created_at: comment.created_at,
                updated_at: comment.updated_at,
                diff_hunk: comment.diff_hunk,
                in_reply_to_id: comment.in_reply_to_id,
            })
            .collect())
    }

    /// The first 30 reviews of a pull request, in GitHub's order.
    pub async fn reviews(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
    ) -> Result<Vec<Review>, GitHubError> {
        let address = pull_address(owner, repo, number).and("reviews");
        let reviews: Vec<GitHubReview> = self.get_json(&address).await?;
        Ok(reviews
            .into_iter()
            .map(|review| Review {
                id: review.id,
                user: review.user,
                state: review.state,
                body: review.body,
                submitted_at: review.submitted_at,
                html_url: review.html_url,
            })
            .collect())
    }

    /// The props of the new-pull-request page, or `None` when GitHub doesn't have the
    /// repo or the user may not see it.
    pub async fn new_pull_request_page(
        &self,
        owner: &str,
        repo: &str,
    ) -> Result<Option<NewPullRequestPage>, GitHubError> {
        let address = Address::new(&["repos", owner, repo]);
        match self.get_json::<RepoBranch>(&address).await {
            Ok(repo) => Ok(Some(NewPullRequestPage {
                default_branch: repo.default_branch,
            })),
            Err(failure) if failure.refusal(404).is_some() => Ok(None),
            Err(failure) => Err(failure),
        }
    }
}

/// A new pull request, for `POST /api/github/pulls/create`. Every field but `body` and
/// `draft` is required, and the handler says so when one is missing or empty.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Type)]
#[serde(default)]
pub struct NewPullRequest {
    pub owner: Option<String>,
    pub repo: Option<String>,
    pub title: Option<String>,
    pub body: Option<String>,
    /// The branch with the changes.
    pub head: Option<String>,
    /// The branch to merge them into.
    pub base: Option<String>,
    pub draft: Option<bool>,
}

/// A pull request just created, from `POST /api/github/pulls/create`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct CreatedPullRequest {
    pub number: i32,
    pub title: String,
    pub state: String,
    pub html_url: String,
    pub head: HeadBranch,
    pub base: BaseBranch,
    pub draft: bool,
    pub created_at: String,
}

#[derive(Serialize)]
struct PullRequestToCreate<'a> {
    title: &'a str,
    body: &'a str,
    head: &'a str,
    base: &'a str,
    draft: bool,
}

/// A comment on a line of a pull request's diff, for
/// `POST /api/github/pulls/{number}/reviews/comments`. `body`, `path` and `commit_id`
/// are required.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Type)]
#[serde(default)]
pub struct NewReviewComment {
    pub body: Option<String>,
    pub path: Option<String>,
    pub line: Option<i32>,
    /// `LEFT` for a removed line. Defaults to `RIGHT`.
    pub side: Option<String>,
    /// The commit the diff shows.
    pub commit_id: Option<String>,
}

#[derive(Serialize)]
struct ReviewCommentToCreate<'a> {
    body: &'a str,
    path: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    line: Option<i32>,
    side: &'a str,
    commit_id: &'a str,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubCreatedComment {
    id: i64,
    body: String,
    path: String,
    line: Option<i64>,
    side: Option<String>,
    user: Option<Person>,
    created_at: String,
    diff_hunk: String,
    in_reply_to_id: Option<i64>,
}

/// A comment just made on a line, from `POST /api/github/pulls/{number}/reviews/comments`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct CreatedReviewComment {
    #[specta(type = i32)]
    pub id: i64,
    pub body: String,
    pub path: String,
    pub line: Option<i32>,
    pub side: Option<String>,
    pub user: Option<Person>,
    pub created_at: String,
    pub diff_hunk: String,
}

/// A reply to a comment on a line, for `POST /api/github/pulls/{number}/comments/reply`.
/// Both are required.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Type)]
#[serde(default)]
pub struct NewReply {
    pub body: Option<String>,
    /// The comment that starts the thread.
    #[specta(type = Option<i32>)]
    pub in_reply_to: Option<i64>,
}

/// A reply just made, from `POST /api/github/pulls/{number}/comments/reply`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct CreatedReply {
    #[specta(type = i32)]
    pub id: i64,
    pub body: String,
    pub user: Option<Person>,
    pub created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional, type = i32)]
    pub in_reply_to_id: Option<i64>,
}

/// What a review says of a pull request.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ReviewEvent {
    Approve,
    RequestChanges,
    Comment,
}

/// A comment on a line, sent with a review.
#[derive(Clone, Debug, PartialEq, Deserialize, Serialize, Type)]
pub struct DraftComment {
    pub path: String,
    pub line: i32,
    pub body: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub side: Option<String>,
}

/// A review, for `POST /api/github/pulls/{number}/reviews/submit`. `event` is required;
/// the handler checks it, so that it can say which ones there are.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Type)]
#[serde(default)]
pub struct ReviewSubmission {
    #[specta(type = Option<ReviewEvent>)]
    pub event: Option<Value>,
    pub body: Option<String>,
    pub comments: Option<Vec<DraftComment>>,
}

#[derive(Serialize)]
struct ReviewToCreate<'a> {
    event: ReviewEvent,
    body: &'a str,
    comments: &'a [DraftComment],
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubSubmittedReview {
    id: i64,
    state: String,
    body: String,
    submitted_at: Option<String>,
    user: Option<Person>,
}

/// A review just submitted, from `POST /api/github/pulls/{number}/reviews/submit`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct SubmittedReview {
    #[specta(type = i32)]
    pub id: i64,
    pub state: String,
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub submitted_at: Option<String>,
    pub user: Option<Person>,
}

/// How a pull request is merged.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum MergeMethod {
    Merge,
    Squash,
    Rebase,
}

/// A merge, for `PUT /api/github/pulls/{number}/merge`. What is left out is GitHub's
/// choice.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Serialize, Type)]
#[serde(default)]
pub struct Merge {
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub merge_method: Option<MergeMethod>,
    /// The head commit the user saw. GitHub refuses the merge if the head has moved.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub sha: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub commit_title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub commit_message: Option<String>,
}

/// GitHub's answer to a merge, from `PUT /api/github/pulls/{number}/merge`.
#[derive(Clone, Debug, PartialEq, Deserialize, Serialize, Type)]
pub struct Merged {
    /// The commit the merge made.
    pub sha: String,
    pub merged: bool,
    pub message: String,
}

/// Closes or reopens a pull request, for `PATCH /api/github/pulls/{number}/state`. The
/// handler checks the state, so that it can say which ones there are.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Type)]
#[serde(default)]
pub struct StateChange {
    /// `open` or `closed`.
    #[specta(type = Option<String>)]
    pub state: Option<Value>,
}

#[derive(Serialize)]
struct StateToSet<'a> {
    state: &'a str,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubChangedPull {
    number: i64,
    state: String,
    merged: bool,
    updated_at: String,
}

/// A pull request just closed or reopened, from `PATCH /api/github/pulls/{number}/state`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct StateChanged {
    pub number: i32,
    pub state: String,
    pub merged: bool,
    pub updated_at: String,
}

/// A pull request to create, once the handler has checked that nothing is missing.
pub struct PullRequestDraft<'a> {
    pub owner: &'a str,
    pub repo: &'a str,
    pub title: &'a str,
    pub body: &'a str,
    pub head: &'a str,
    pub base: &'a str,
    pub draft: bool,
}

/// A comment on a line to create, once the handler has checked that nothing is missing.
pub struct ReviewCommentDraft<'a> {
    pub body: &'a str,
    pub path: &'a str,
    pub line: Option<i32>,
    pub side: &'a str,
    pub commit_id: &'a str,
}

impl AsUser<'_> {
    /// Opens a pull request.
    pub async fn create_pull_request(
        &self,
        draft: &PullRequestDraft<'_>,
    ) -> Result<CreatedPullRequest, GitHubError> {
        let created: GitHubPull = self
            .change(
                ChangeMethod::Post,
                &pulls_address(draft.owner, draft.repo),
                &PullRequestToCreate {
                    title: draft.title,
                    body: draft.body,
                    head: draft.head,
                    base: draft.base,
                    draft: draft.draft,
                },
            )
            .await?;
        Ok(CreatedPullRequest {
            number: count(created.number),
            title: created.title,
            state: created.state,
            html_url: created.html_url,
            head: created.head,
            base: created.base,
            draft: created.draft,
            created_at: created.created_at,
        })
    }

    /// Comments on a line of a pull request's diff.
    pub async fn create_review_comment(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
        comment: &ReviewCommentDraft<'_>,
    ) -> Result<CreatedReviewComment, GitHubError> {
        let created: GitHubCreatedComment = self
            .change(
                ChangeMethod::Post,
                &pull_address(owner, repo, number).and("comments"),
                &ReviewCommentToCreate {
                    body: comment.body,
                    path: comment.path,
                    line: comment.line,
                    side: comment.side,
                    commit_id: comment.commit_id,
                },
            )
            .await?;
        Ok(CreatedReviewComment {
            id: created.id,
            body: created.body,
            path: created.path,
            line: created.line.map(count),
            side: created.side,
            user: created.user,
            created_at: created.created_at,
            diff_hunk: created.diff_hunk,
        })
    }

    /// Replies to the comment that starts a thread.
    pub async fn reply_to_comment(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
        comment_id: i64,
        body: &str,
    ) -> Result<CreatedReply, GitHubError> {
        #[derive(Serialize)]
        struct ReplyToCreate<'a> {
            body: &'a str,
        }
        let address = pull_address(owner, repo, number)
            .and("comments")
            .and(&comment_id.to_string())
            .and("replies");
        let created: GitHubCreatedComment = self
            .change(ChangeMethod::Post, &address, &ReplyToCreate { body })
            .await?;
        Ok(CreatedReply {
            id: created.id,
            body: created.body,
            user: created.user,
            created_at: created.created_at,
            in_reply_to_id: created.in_reply_to_id,
        })
    }

    /// Submits a review, with its comments on lines.
    pub async fn submit_review(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
        event: ReviewEvent,
        body: &str,
        comments: &[DraftComment],
    ) -> Result<SubmittedReview, GitHubError> {
        let submitted: GitHubSubmittedReview = self
            .change(
                ChangeMethod::Post,
                &pull_address(owner, repo, number).and("reviews"),
                &ReviewToCreate {
                    event,
                    body,
                    comments,
                },
            )
            .await?;
        Ok(SubmittedReview {
            id: submitted.id,
            state: submitted.state,
            body: submitted.body,
            submitted_at: submitted.submitted_at,
            user: submitted.user,
        })
    }

    /// Merges a pull request.
    pub async fn merge_pull_request(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
        merge: &Merge,
    ) -> Result<Merged, GitHubError> {
        let address = pull_address(owner, repo, number).and("merge");
        self.change(ChangeMethod::Put, &address, merge).await
    }

    /// Closes or reopens a pull request: `open` reopens it.
    pub async fn set_pull_request_open(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
        open: bool,
    ) -> Result<StateChanged, GitHubError> {
        let state = if open { "open" } else { "closed" };
        let changed: GitHubChangedPull = self
            .change(
                ChangeMethod::Patch,
                &pull_address(owner, repo, number),
                &StateToSet { state },
            )
            .await?;
        Ok(StateChanged {
            number: count(changed.number),
            state: changed.state,
            merged: changed.merged,
            updated_at: changed.updated_at,
        })
    }
}
