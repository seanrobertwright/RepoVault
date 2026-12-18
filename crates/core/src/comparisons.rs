//! A user's saved comparisons of two to four repos, and the compare page.
//!
//! Every query names the user, so another user's comparison is treated as missing. A
//! comparison saved before the API checked IDs can name another user's repo. The user
//! sees only its public details.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{
    Database, Error,
    date::Timestamp,
    new_id,
    repos::{PublicRepo, SAVED_REPO_COLUMNS, SavedRepo, owns_repo},
};

/// How many comparisons `GET /api/compare` lists.
const LISTED: i32 = 20;
/// How many comparisons the compare page shows.
const ON_PAGE: i32 = 10;

/// What `POST /api/compare` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewComparison {
    /// Two to four IDs: of the user's saved repos, or `github:owner/name` for a repo
    /// that only GitHub has. Read as any JSON, so that a value of the wrong type gets
    /// the same answer as a missing one.
    #[specta(type = Vec<String>)]
    pub repo_ids: Option<serde_json::Value>,
    /// `Untitled Comparison` when it's left out or empty.
    pub title: Option<String>,
}

/// A saved comparison, as `POST /api/compare` answers it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Comparison {
    pub id: String,
    pub title: String,
    /// The IDs, as the JSON text of a list.
    #[sqlx(rename = "repoIds")]
    pub repo_ids: String,
    #[sqlx(rename = "userId")]
    pub user_id: String,
    #[sqlx(rename = "createdAt")]
    pub created_at: Timestamp,
}

/// `POST /api/compare`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct SavedComparison {
    pub comparison: Comparison,
}

/// The names of a repo in a comparison.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ComparedRepoName {
    pub id: String,
    pub name: String,
    pub owner: String,
    #[sqlx(rename = "fullName")]
    pub full_name: String,
}

/// A comparison in a list.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ComparisonSummary {
    pub id: String,
    pub title: String,
    pub repo_ids: Vec<String>,
    /// The saved repos among `repoIds`. A `github:owner/name` ID has none.
    pub repos: Vec<ComparedRepoName>,
    pub created_at: Timestamp,
}

/// `GET /api/compare`: the user's 20 newest comparisons.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct ComparisonList {
    pub comparisons: Vec<ComparisonSummary>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ComparisonHeading {
    pub id: String,
    pub title: String,
    pub created_at: Timestamp,
}

/// A repo in a comparison. The user's own repo shows everything, another user's only
/// what GitHub shows.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(untagged)]
pub enum ComparedRepo {
    Own(SavedRepo),
    Other(PublicRepo),
}

/// `GET /api/compare/{id}`: a comparison with its saved repos, the user's own first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct ComparisonDetail {
    pub comparison: ComparisonHeading,
    pub repos: Vec<ComparedRepo>,
}

/// The props of the compare page, from `GET /api/pages/compare`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ComparePage {
    /// The user's saved repos, most stars first.
    pub all_repos: Vec<ComparableRepo>,
    /// The ten newest. Their repos are sorted by stars, most first.
    pub saved_comparisons: Vec<ComparisonSummary>,
    /// When the newest of `allRepos` was last updated.
    pub data_as_of: Option<Timestamp>,
}

/// One of the user's saved repos, on the compare page.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ComparableRepo {
    pub id: String,
    pub name: String,
    pub owner: String,
    #[sqlx(rename = "fullName")]
    pub full_name: String,
    pub description: Option<String>,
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
    pub source: String,
    pub url: String,
    pub homepage: Option<String>,
    #[sqlx(rename = "lastActivityAt")]
    pub last_activity_at: Option<Timestamp>,
    #[sqlx(rename = "latestRelease")]
    pub latest_release: Option<String>,
    #[sqlx(rename = "latestReleaseAt")]
    pub latest_release_at: Option<Timestamp>,
    #[sqlx(rename = "createdAt")]
    pub created_at: Timestamp,
    #[serde(skip)]
    #[sqlx(rename = "updatedAt")]
    pub updated_at: Timestamp,
}

/// Whether an ID is `github:owner/name`, which stands for a repo that only GitHub has.
pub fn is_github_repo_id(id: &str) -> bool {
    let unusable = |part: &str| {
        part.is_empty()
            || part
                .chars()
                .any(|character| character == '/' || is_javascript_space(character))
    };
    id.strip_prefix("github:")
        .and_then(|rest| rest.split_once('/'))
        .is_some_and(|(owner, name)| !unusable(owner) && !unusable(name))
}

/// What `\s` matches in a JavaScript regular expression.
fn is_javascript_space(character: char) -> bool {
    character.is_whitespace() || character == '\u{feff}'
}

/// The IDs a comparison holds, from the JSON text of a list. Empty when it can't be read.
fn repo_ids(text: &str) -> Vec<String> {
    serde_json::from_str(text).unwrap_or_default()
}

impl Database {
    /// Saves a comparison. Every ID that isn't `github:owner/name` must be one of the
    /// user's saved repos. Returns `None` when one isn't.
    pub async fn create_comparison(
        &self,
        user_id: &str,
        repo_ids: &[String],
        title: Option<&str>,
    ) -> Result<Option<Comparison>, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let saved: BTreeSet<&str> = repo_ids
            .iter()
            .map(String::as_str)
            .filter(|id| !is_github_repo_id(id))
            .collect();
        for id in saved {
            if !owns_repo(&mut transaction, user_id, id).await? {
                return Ok(None);
            }
        }
        let comparison = Comparison {
            id: new_id(),
            title: title.unwrap_or("Untitled Comparison").to_owned(),
            repo_ids: serde_json::to_string(repo_ids).expect("a list of text is JSON"),
            user_id: user_id.to_owned(),
            created_at: Timestamp::now(),
        };
        sqlx::query(
            "INSERT INTO Comparison (id, title, repoIds, userId, createdAt)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(&comparison.id)
        .bind(&comparison.title)
        .bind(&comparison.repo_ids)
        .bind(&comparison.user_id)
        .bind(comparison.created_at)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(Some(comparison))
    }

    /// The user's newest comparisons, with the names of their saved repos.
    pub async fn comparisons(&self, user_id: &str) -> Result<ComparisonList, Error> {
        let mut connection = self.pool().acquire().await?;
        Ok(ComparisonList {
            comparisons: summaries(&mut connection, user_id, LISTED, RepoOrder::ById).await?,
        })
    }

    /// One of the user's comparisons, with its saved repos.
    pub async fn comparison(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<ComparisonDetail>, Error> {
        let mut connection = self.pool().acquire().await?;
        let found: Option<Comparison> = sqlx::query_as(
            "SELECT id, title, repoIds, userId, createdAt
             FROM Comparison WHERE id = ? AND userId = ?",
        )
        .bind(id)
        .bind(user_id)
        .fetch_optional(&mut *connection)
        .await?;
        let Some(found) = found else {
            return Ok(None);
        };
        let ids = serde_json::to_string(&repo_ids(&found.repo_ids)).expect("text is JSON");
        let repos: Vec<SavedRepo> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {SAVED_REPO_COLUMNS}
             FROM Repo r
             WHERE r.id IN (SELECT value FROM json_each(?))
             ORDER BY r.userId = ? DESC, r.id"
        )))
        .bind(ids)
        .bind(user_id)
        .fetch_all(&mut *connection)
        .await?;
        Ok(Some(ComparisonDetail {
            comparison: ComparisonHeading {
                id: found.id,
                title: found.title,
                created_at: found.created_at,
            },
            repos: repos
                .into_iter()
                .map(|repo| {
                    if repo.user_id == user_id {
                        ComparedRepo::Own(repo)
                    } else {
                        ComparedRepo::Other(repo.public)
                    }
                })
                .collect(),
        }))
    }

    /// Deletes one of the user's comparisons. Returns whether the user had it.
    pub async fn delete_comparison(&self, user_id: &str, id: &str) -> Result<bool, Error> {
        let deleted = sqlx::query("DELETE FROM Comparison WHERE id = ? AND userId = ?")
            .bind(id)
            .bind(user_id)
            .execute(self.pool())
            .await?;
        Ok(deleted.rows_affected() > 0)
    }

    /// The compare page: the user's saved repos and their newest comparisons.
    pub async fn compare_page(&self, user_id: &str) -> Result<ComparePage, Error> {
        let mut connection = self.pool().acquire().await?;
        let all_repos: Vec<ComparableRepo> = sqlx::query_as(
            "SELECT id, name, owner, fullName, description, language, stargazersCount,
                    forksCount, openIssuesCount, isArchived, isFork, source, url, homepage,
                    lastActivityAt, latestRelease, latestReleaseAt, createdAt, updatedAt
             FROM Repo
             WHERE userId = ?
             ORDER BY stargazersCount DESC, id",
        )
        .bind(user_id)
        .fetch_all(&mut *connection)
        .await?;
        let saved_comparisons =
            summaries(&mut connection, user_id, ON_PAGE, RepoOrder::MostStarred).await?;
        Ok(ComparePage {
            data_as_of: all_repos.iter().map(|repo| repo.updated_at).max(),
            all_repos,
            saved_comparisons,
        })
    }
}

/// How [`summaries`] puts the repos of each comparison in order.
#[derive(Clone, Copy)]
enum RepoOrder {
    ById,
    /// Most stars first.
    MostStarred,
}

impl RepoOrder {
    fn sql(self) -> &'static str {
        match self {
            Self::ById => "r.id",
            Self::MostStarred => "r.stargazersCount DESC, r.id",
        }
    }
}

/// The user's newest comparisons, with the names of the saved repos in each, in
/// `repo_order`.
async fn summaries(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    limit: i32,
    repo_order: RepoOrder,
) -> Result<Vec<ComparisonSummary>, Error> {
    let repo_order = repo_order.sql();
    let comparisons: Vec<Comparison> = sqlx::query_as(
        "SELECT id, title, repoIds, userId, createdAt
         FROM Comparison WHERE userId = ?
         ORDER BY createdAt DESC, id
         LIMIT ?",
    )
    .bind(user_id)
    .bind(limit)
    .fetch_all(&mut *connection)
    .await?;
    let mut summaries = Vec::with_capacity(comparisons.len());
    for comparison in comparisons {
        let repo_ids = repo_ids(&comparison.repo_ids);
        // Only what GitHub shows of a repo, which may be another user's.
        let repos = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT r.id, r.name, r.owner, r.fullName
             FROM Repo r
             WHERE r.id IN (SELECT value FROM json_each(?))
             ORDER BY {repo_order}"
        )))
        .bind(serde_json::to_string(&repo_ids).expect("text is JSON"))
        .fetch_all(&mut *connection)
        .await?;
        summaries.push(ComparisonSummary {
            id: comparison.id,
            title: comparison.title,
            repo_ids,
            repos,
            created_at: comparison.created_at,
        });
    }
    Ok(summaries)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_an_id_that_stands_for_a_repo_only_github_has() {
        assert!(is_github_repo_id("github:acme/delta"));
        assert!(!is_github_repo_id("repo-alpha"));
        assert!(!is_github_repo_id("github:acme"));
        assert!(!is_github_repo_id("github:acme/delta/more"));
        assert!(!is_github_repo_id("github:acme/del ta"));
        assert!(!is_github_repo_id("github:/delta"));
    }
}
