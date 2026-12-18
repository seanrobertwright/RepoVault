//! A repo's GitHub issues, their comments, labels and milestones, as the user sees them
//! with their own token. GitHub's own objects are passed on as GitHub sent them, and none
//! of these answers is cached.

use reqwest::Method;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use specta::Type;

use crate::{
    code::GitHubJson,
    github::{Address, AsUser, GitHubError},
};

/// Which issues a list holds, by their state.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum IssueState {
    #[default]
    Open,
    Closed,
    All,
}

impl IssueState {
    /// GitHub's name for it, or `None` for a name GitHub doesn't list.
    pub fn parse(text: &str) -> Option<Self> {
        match text {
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

/// What a list of issues is ordered by.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum IssueSort {
    Created,
    #[default]
    Updated,
    Comments,
}

impl IssueSort {
    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "created" => Some(Self::Created),
            "updated" => Some(Self::Updated),
            "comments" => Some(Self::Comments),
            _ => None,
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Created => "created",
            Self::Updated => "updated",
            Self::Comments => "comments",
        }
    }
}

/// Whether a list of issues starts with the first or the last.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Direction {
    Asc,
    #[default]
    Desc,
}

impl Direction {
    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "asc" => Some(Self::Asc),
            "desc" => Some(Self::Desc),
            _ => None,
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Asc => "asc",
            Self::Desc => "desc",
        }
    }
}

/// Which page of a repo's issues to list.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct IssueFilter<'a> {
    pub state: IssueState,
    /// GitHub's comma-separated label names, or `None` for every label.
    pub labels: Option<&'a str>,
    pub sort: IssueSort,
    pub direction: Direction,
    /// From 1.
    pub page: u32,
    /// From 1 to 100.
    pub per_page: u32,
}

/// One page of a repo's issues, from `GET /api/github/issues`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueList {
    /// GitHub's issues, without the pull requests that GitHub lists among them.
    #[specta(type = GitHubJson)]
    pub items: Value,
    /// Whether GitHub filled the page, pull requests included, so that there may be
    /// another one.
    pub has_more: bool,
}

/// Reads a field that may be `null`, as `Some(None)`, apart from one that is missing.
fn present<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::deserialize(deserializer).map(Some)
}

/// A new issue, the body of `POST /api/github/issues/create`. Only the fields given are
/// sent to GitHub.
#[derive(Clone, Debug, PartialEq, Deserialize, Serialize, Type)]
pub struct NewIssue {
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub body: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub labels: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub assignees: Option<Vec<String>>,
    /// The milestone's number.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub milestone: Option<i32>,
}

/// A change to an issue, the body of `PATCH /api/github/issues/{number}`. Only the fields
/// given are sent to GitHub, and `null` clears the body, the state reason or the milestone.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Serialize, Type)]
pub struct IssueUpdate {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub title: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    #[specta(type = Option<String>, optional)]
    pub body: Option<Option<String>>,
    /// `open` or `closed`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub state: Option<String>,
    /// Why it was closed or reopened: `completed`, `not_planned` or `reopened`.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    #[specta(type = Option<String>, optional)]
    pub state_reason: Option<Option<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub labels: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub assignees: Option<Vec<String>>,
    /// The milestone's number.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    #[specta(type = Option<i32>, optional)]
    pub milestone: Option<Option<i32>>,
}

/// A new comment, the body of `POST /api/github/issues/{number}/comments`.
#[derive(Clone, Debug, PartialEq, Deserialize, Serialize, Type)]
pub struct NewComment {
    pub body: String,
}

fn issues_address(owner: &str, repo: &str) -> Address {
    Address::new(&["repos", owner, repo, "issues"])
}

fn issue_address(owner: &str, repo: &str, number: u32) -> Address {
    issues_address(owner, repo).and(&number.to_string())
}

impl AsUser<'_> {
    /// One page of a repo's issues, without its pull requests.
    pub async fn issue_list(
        &self,
        owner: &str,
        repo: &str,
        filter: &IssueFilter<'_>,
    ) -> Result<IssueList, GitHubError> {
        let address = issues_address(owner, repo)
            .with("state", filter.state.name())
            .with_some("labels", filter.labels)
            .with("sort", filter.sort.name())
            .with("direction", filter.direction.name())
            .with("page", filter.page)
            .with("per_page", filter.per_page);
        let page: Vec<Value> = self.get_json(&address).await?;
        let has_more = page.len() >= filter.per_page as usize;
        let items = page
            .into_iter()
            .filter(|item| item.get("pull_request").is_none_or(is_falsy))
            .collect();
        Ok(IssueList {
            items: Value::Array(items),
            has_more,
        })
    }

    /// One issue, as GitHub describes it.
    pub async fn issue(&self, owner: &str, repo: &str, number: u32) -> Result<Value, GitHubError> {
        self.get_json(&issue_address(owner, repo, number)).await
    }

    /// Changes an issue, and returns it as GitHub now describes it.
    pub async fn update_issue(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
        update: &IssueUpdate,
    ) -> Result<Value, GitHubError> {
        self.send_json(Method::PATCH, &issue_address(owner, repo, number), update)
            .await
    }

    /// Opens an issue, and returns it as GitHub describes it.
    pub async fn create_issue(
        &self,
        owner: &str,
        repo: &str,
        issue: &NewIssue,
    ) -> Result<Value, GitHubError> {
        self.send_json(Method::POST, &issues_address(owner, repo), issue)
            .await
    }

    /// The first 50 comments of an issue or pull request, oldest first.
    pub async fn issue_comments(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
    ) -> Result<Value, GitHubError> {
        let address = issue_address(owner, repo, number)
            .and("comments")
            .with("per_page", 50);
        self.get_json(&address).await
    }

    /// Adds a comment to an issue or pull request, and returns it as GitHub describes it.
    pub async fn add_issue_comment(
        &self,
        owner: &str,
        repo: &str,
        number: u32,
        comment: &NewComment,
    ) -> Result<Value, GitHubError> {
        let address = issue_address(owner, repo, number).and("comments");
        self.send_json(Method::POST, &address, comment).await
    }

    /// The first 100 of a repo's labels.
    pub async fn labels(&self, owner: &str, repo: &str) -> Result<Value, GitHubError> {
        let address = Address::new(&["repos", owner, repo, "labels"]).with("per_page", 100);
        self.get_json(&address).await
    }

    /// The first 100 of a repo's open milestones.
    pub async fn milestones(&self, owner: &str, repo: &str) -> Result<Value, GitHubError> {
        let address = Address::new(&["repos", owner, repo, "milestones"])
            .with("state", "open")
            .with("per_page", 100);
        self.get_json(&address).await
    }
}

/// Whether JavaScript would read `value` as false, as the Next.js handler tested a list
/// item's `pull_request`.
fn is_falsy(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::Bool(flag) => !flag,
        Value::Number(number) => number.as_f64().is_none_or(|number| number == 0.0),
        Value::String(text) => text.is_empty(),
        Value::Array(_) | Value::Object(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn an_update_sends_only_the_fields_it_was_given() {
        let update: IssueUpdate =
            serde_json::from_value(json!({ "state": "closed", "milestone": null })).unwrap();
        assert_eq!(
            serde_json::to_value(&update).unwrap(),
            json!({ "state": "closed", "milestone": null })
        );
    }

    #[test]
    fn an_update_leaves_out_fields_that_github_does_not_take() {
        let update: IssueUpdate =
            serde_json::from_value(json!({ "title": "New", "owner": "else", "issue_number": 9 }))
                .unwrap();
        assert_eq!(
            serde_json::to_value(&update).unwrap(),
            json!({ "title": "New" })
        );
    }
}
