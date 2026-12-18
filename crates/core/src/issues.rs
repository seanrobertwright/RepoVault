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

/// Gives a query enum `parse` and `name` from one table of GitHub's names.
macro_rules! github_names {
    ($kind:ident { $($variant:ident => $name:literal),+ $(,)? }) => {
        impl $kind {
            /// The value GitHub calls `text`, or `None` for a name GitHub doesn't list.
            pub fn parse(text: &str) -> Option<Self> {
                match text {
                    $($name => Some(Self::$variant),)+
                    _ => None,
                }
            }

            /// GitHub's name for it.
            fn name(self) -> &'static str {
                match self {
                    $(Self::$variant => $name,)+
                }
            }
        }
    };
}

/// Which issues a list holds, by their state.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum IssueState {
    #[default]
    Open,
    Closed,
    All,
}

github_names!(IssueState {
    Open => "open",
    Closed => "closed",
    All => "all",
});

/// What a list of issues is ordered by.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum IssueSort {
    Created,
    #[default]
    Updated,
    Comments,
}

github_names!(IssueSort {
    Created => "created",
    Updated => "updated",
    Comments => "comments",
});

/// Whether a list of issues starts with the first or the last.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Direction {
    Asc,
    #[default]
    Desc,
}

github_names!(Direction {
    Asc => "asc",
    Desc => "desc",
});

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

/// The state a change gives an issue.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum OpenOrClosed {
    Open,
    Closed,
}

/// Why an issue was closed or reopened, as GitHub names it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum StateReason {
    Completed,
    NotPlanned,
    Duplicate,
    Reopened,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub state: Option<OpenOrClosed>,
    /// Why it was closed or reopened.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    #[specta(type = Option<StateReason>, optional)]
    pub state_reason: Option<Option<StateReason>>,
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

    #[test]
    fn an_update_refuses_a_state_or_reason_that_github_does_not_list() {
        for body in [
            json!({ "state": "stale" }),
            json!({ "state": "all" }),
            json!({ "state": "closed", "state_reason": "bored" }),
        ] {
            assert!(
                serde_json::from_value::<IssueUpdate>(body.clone()).is_err(),
                "{body}"
            );
        }
    }

    #[test]
    fn an_update_sends_githubs_names_for_a_state_and_its_reason() {
        let update: IssueUpdate =
            serde_json::from_value(json!({ "state": "closed", "state_reason": "not_planned" }))
                .unwrap();
        assert_eq!(update.state, Some(OpenOrClosed::Closed));
        assert_eq!(
            serde_json::to_value(&update).unwrap(),
            json!({ "state": "closed", "state_reason": "not_planned" })
        );
    }

    #[test]
    fn a_list_parameter_reads_and_writes_the_same_name() {
        for state in [IssueState::Open, IssueState::Closed, IssueState::All] {
            assert_eq!(IssueState::parse(state.name()), Some(state));
        }
        for sort in [IssueSort::Created, IssueSort::Updated, IssueSort::Comments] {
            assert_eq!(IssueSort::parse(sort.name()), Some(sort));
        }
        for direction in [Direction::Asc, Direction::Desc] {
            assert_eq!(Direction::parse(direction.name()), Some(direction));
        }
        assert_eq!(IssueState::parse("stale"), None);
    }
}
