//! The user's GitHub notifications: the most urgent first, each with a link into the app
//! where it has one, and marking them read.

use std::cmp::Ordering;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{
    date::Timestamp,
    github::{Address, AsUser, GitHubError, Method},
};

/// How soon a notification needs the user, from its reason.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum Priority {
    Urgent,
    High,
    Normal,
    Low,
}

impl Priority {
    pub fn of(reason: &str) -> Self {
        match reason {
            "review_requested" | "security_alert" => Self::Urgent,
            "mention" | "assign" | "author" => Self::High,
            "subscribed" | "comment" | "state_change" | "team_mention" => Self::Normal,
            _ => Self::Low,
        }
    }
}

/// One notification, from `GET /api/github/notifications`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Notification {
    /// GitHub's thread ID.
    pub id: String,
    pub reason: String,
    pub subject: Subject,
    pub repository: NotificationRepo,
    pub unread: bool,
    /// As GitHub wrote it.
    pub updated_at: String,
    pub priority: Priority,
    /// Where the notification leads: a page of the app, or GitHub.
    #[serde(rename = "internalUrl")]
    pub internal_url: String,
    /// Whether `internalUrl` is a page of the app.
    #[serde(rename = "isInternalLink")]
    pub is_internal_link: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Subject {
    pub title: String,
    /// GitHub's kind of subject, such as `PullRequest`.
    #[serde(rename = "type")]
    pub kind: String,
    /// GitHub's API address of the subject, if it has one.
    pub url: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct NotificationRepo {
    pub full_name: String,
    pub owner: String,
    pub name: String,
}

/// A page of notifications, from `GET /api/github/notifications`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NotificationList {
    /// The most urgent first, and the latest first among equals.
    pub items: Vec<Notification>,
    /// Whether the page was full, so that another may follow.
    pub has_more: bool,
    /// GitHub's `x-ratelimit-remaining`, or 0 if it didn't say.
    pub rate_limit_remaining: i32,
}

/// From `GET /api/github/notifications/unread-count`: up to 100.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct UnreadCount {
    pub count: i32,
}

/// From `PATCH /api/github/notifications/{threadId}/read`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ThreadRead {
    pub success: bool,
    /// GitHub's thread IDs pass 32 bits. TypeScript's `number` holds them.
    #[specta(type = i32)]
    pub thread_id: i64,
}

/// The body of `PUT /api/github/notifications/read-all`.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Type)]
pub struct ReadAll {
    /// `owner/name` to mark only that repo's notifications read.
    pub repo: Option<String>,
}

/// Which notifications to list.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct NotificationFilter {
    /// Read ones too.
    pub all: bool,
    /// Only those the user takes part in.
    pub participating: bool,
    pub page: u32,
    pub per_page: u32,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubNotification {
    id: String,
    reason: String,
    unread: bool,
    updated_at: String,
    subject: GitHubSubject,
    repository: GitHubRepository,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubSubject {
    title: String,
    #[serde(rename = "type")]
    kind: String,
    url: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubRepository {
    full_name: String,
}

/// Where a notification leads, and whether that is a page of the app. A pull request
/// opens in the app, an issue on GitHub, and anything else at its repo's page.
pub fn link(subject_url: Option<&str>, repo_full_name: &str) -> (String, bool) {
    let repo_page = (format!("/{repo_full_name}"), true);
    let Some((owner, repo, kind, id)) = subject_url.and_then(api_subject) else {
        return repo_page;
    };
    match kind {
        "pulls" => (format!("/{owner}/{repo}/pulls/{id}"), true),
        "issues" => (
            format!("https://github.com/{owner}/{repo}/issues/{id}"),
            false,
        ),
        _ => (format!("/{owner}/{repo}"), true),
    }
}

/// The owner, repo, kind and ID in an API address such as
/// `https://api.github.com/repos/acme/gadget/pulls/7`, from the first `/repos/` that is
/// followed by all four.
fn api_subject(url: &str) -> Option<(&str, &str, &str, &str)> {
    url.match_indices("/repos/").find_map(|(at, found)| {
        let rest = &url[at + found.len()..];
        let (owner, rest) = rest.split_once('/')?;
        let (repo, rest) = rest.split_once('/')?;
        let (kind, id) = rest.split_once('/')?;
        let parts_are_named = !owner.is_empty() && !repo.is_empty() && !id.is_empty();
        let known = matches!(kind, "pulls" | "issues" | "commits");
        (parts_are_named && known && !id.contains(['\n', '\r'])).then_some((owner, repo, kind, id))
    })
}

impl Notification {
    fn from_github(notification: GitHubNotification) -> Self {
        let full_name = notification.repository.full_name;
        let (owner, name) = full_name.split_once('/').unwrap_or((&full_name, ""));
        let (owner, name) = (owner.to_owned(), name.to_owned());
        let (internal_url, is_internal_link) =
            link(notification.subject.url.as_deref(), &full_name);
        Self {
            id: notification.id,
            priority: Priority::of(&notification.reason),
            reason: notification.reason,
            subject: Subject {
                title: notification.subject.title,
                kind: notification.subject.kind,
                url: notification.subject.url,
            },
            repository: NotificationRepo {
                full_name,
                owner,
                name,
            },
            unread: notification.unread,
            updated_at: notification.updated_at,
            internal_url,
            is_internal_link,
        }
    }
}

/// The most urgent first, then the latest first. Equals keep GitHub's order.
pub fn sort_by_priority(items: &mut [Notification]) {
    let time = |item: &Notification| item.updated_at.parse::<Timestamp>().ok();
    items.sort_by(|a, b| {
        a.priority
            .cmp(&b.priority)
            .then_with(|| match (time(a), time(b)) {
                (Some(a), Some(b)) => b.cmp(&a),
                _ => Ordering::Equal,
            })
    });
}

impl AsUser<'_> {
    /// A page of the user's notifications, the most urgent first.
    pub async fn notifications(
        &self,
        filter: NotificationFilter,
    ) -> Result<NotificationList, GitHubError> {
        let address = Address::new(&["notifications"])
            .with("all", filter.all)
            .with("participating", filter.participating)
            .with("page", filter.page)
            .with("per_page", filter.per_page);
        let answer = self.get(&address).await?;
        let page: Vec<GitHubNotification> = answer.json()?;
        let has_more = page.len() == filter.per_page as usize;
        let mut items: Vec<Notification> =
            page.into_iter().map(Notification::from_github).collect();
        sort_by_priority(&mut items);
        let rate_limit_remaining = answer
            .header("x-ratelimit-remaining")
            .and_then(|remaining| remaining.trim().parse().ok())
            .unwrap_or(0);
        Ok(NotificationList {
            items,
            has_more,
            rate_limit_remaining,
        })
    }

    /// How many unread notifications the user has, up to 100.
    pub async fn unread_count(&self) -> Result<UnreadCount, GitHubError> {
        let address = Address::new(&["notifications"])
            .with("all", false)
            .with("per_page", 100);
        let page: Vec<serde_json::Value> = self.get_json(&address).await?;
        Ok(UnreadCount {
            count: i32::try_from(page.len()).unwrap_or(i32::MAX),
        })
    }

    /// Marks one thread read.
    pub async fn mark_thread_read(&self, thread_id: i64) -> Result<ThreadRead, GitHubError> {
        let address = Address::new(&["notifications", "threads", &thread_id.to_string()]);
        self.change(Method::PATCH, &address, None::<&serde_json::Value>)
            .await?;
        Ok(ThreadRead {
            success: true,
            thread_id,
        })
    }

    /// Marks every notification read, or only those of the repo `owner/name`.
    pub async fn mark_all_read(&self, repo: Option<(&str, &str)>) -> Result<(), GitHubError> {
        let address = match repo {
            Some((owner, name)) => Address::new(&["repos", owner, name, "notifications"]),
            None => Address::new(&["notifications"]),
        };
        self.change(Method::PUT, &address, None::<&serde_json::Value>)
            .await?;
        Ok(())
    }
}
