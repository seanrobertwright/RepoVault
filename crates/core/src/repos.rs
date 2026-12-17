//! Saved repos, as other parts of the vault show them.

use serde::Serialize;
use specta::Type;

use crate::{Error, date::Timestamp};

/// What GitHub itself shows of a repo. A repo saved by another user can be in the
/// user's collections, projects and comparisons, and they see only this of it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PublicRepo {
    pub id: String,
    #[sqlx(rename = "githubId")]
    pub github_id: i32,
    #[sqlx(rename = "fullName")]
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub description: Option<String>,
    pub url: String,
    pub homepage: Option<String>,
    pub language: Option<String>,
    #[sqlx(rename = "stargazersCount")]
    pub stargazers_count: i32,
    #[sqlx(rename = "forksCount")]
    pub forks_count: i32,
    #[sqlx(rename = "openIssuesCount")]
    pub open_issues_count: i32,
    #[sqlx(rename = "isArchived")]
    pub is_archived: bool,
    #[sqlx(rename = "isFork")]
    pub is_fork: bool,
    #[sqlx(rename = "parentFullName")]
    pub parent_full_name: Option<String>,
    #[sqlx(rename = "lastActivityAt")]
    pub last_activity_at: Option<Timestamp>,
    #[sqlx(rename = "latestRelease")]
    pub latest_release: Option<String>,
    #[sqlx(rename = "latestReleaseAt")]
    pub latest_release_at: Option<Timestamp>,
    /// The topics, as the JSON text of a list.
    pub topics: Option<String>,
}

/// A repo the user saved, with what only they may see.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SavedRepo {
    #[serde(flatten)]
    #[sqlx(flatten)]
    pub public: PublicRepo,
    /// How it was saved: `star`, `fork` or `manual`.
    pub source: String,
    pub notes: Option<String>,
    #[sqlx(rename = "thumbnailUrl")]
    pub thumbnail_url: Option<String>,
    #[sqlx(rename = "behindBy")]
    pub behind_by: Option<i32>,
    #[sqlx(rename = "aheadBy")]
    pub ahead_by: Option<i32>,
    #[sqlx(rename = "forkCheckedAt")]
    pub fork_checked_at: Option<Timestamp>,
    #[sqlx(rename = "userId")]
    pub user_id: String,
    #[sqlx(rename = "createdAt")]
    pub created_at: Timestamp,
    #[sqlx(rename = "updatedAt")]
    pub updated_at: Timestamp,
}

/// The columns of [`SavedRepo`], for a `SELECT` from `Repo r`.
pub(crate) const SAVED_REPO_COLUMNS: &str = "r.id, r.githubId, r.fullName, r.name, r.owner, \
     r.description, r.url, r.homepage, r.language, r.stargazersCount, r.forksCount, \
     r.openIssuesCount, r.isArchived, r.isFork, r.parentFullName, r.lastActivityAt, \
     r.latestRelease, r.latestReleaseAt, r.topics, r.source, r.notes, r.thumbnailUrl, \
     r.behindBy, r.aheadBy, r.forkCheckedAt, r.userId, r.createdAt, r.updatedAt";

impl SavedRepo {
    /// The ID that opens the repo in the viewer for this user. The repo endpoints take
    /// a saved repo's own ID only from its owner, and `github:owner/name` from anyone.
    pub fn viewer_id(&self, user_id: &str) -> String {
        if self.user_id == user_id {
            self.public.id.clone()
        } else {
            format!("github:{}", self.public.full_name)
        }
    }
}

/// Whether the user saved a repo with this ID.
pub(crate) async fn owns_repo(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    repo_id: &str,
) -> Result<bool, Error> {
    let found: Option<i64> = sqlx::query_scalar("SELECT 1 FROM Repo WHERE id = ? AND userId = ?")
        .bind(repo_id)
        .bind(user_id)
        .fetch_optional(connection)
        .await?;
    Ok(found.is_some())
}
