//! A user's tags, and which of their repos have each one.
//!
//! Every query names the user, so another user's tag or repo is treated as missing.

use serde::Serialize;
use specta::Type;

use crate::{Database, Error, date::Timestamp, new_id};

/// The colour of a tag made without one.
const DEFAULT_COLOR: &str = "#ff00ff";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    pub color: String,
    pub user_id: String,
    pub created_at: Timestamp,
}

/// A tag in the list, with how many of the user's repos have it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TagWithCount {
    #[serde(flatten)]
    pub tag: Tag,
    /// The same number as `repoCount`, in the form the Next.js version sent it.
    #[serde(rename = "_count")]
    pub count: RepoTagCount,
    pub repo_count: i32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoTagCount {
    pub repo_tags: i32,
}

/// A tag on a repo.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoTag {
    pub id: String,
    pub repo_id: String,
    pub tag_id: String,
    pub tag: Tag,
}

/// What `POST /api/tags` takes.
#[derive(Clone, Debug, Default, serde::Deserialize, Type)]
pub struct NewTag {
    pub name: Option<String>,
    /// `#ff00ff` when it's left out or empty.
    pub color: Option<String>,
}

/// What `POST /api/repos/{id}/tags` takes.
#[derive(Clone, Debug, Default, serde::Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewRepoTag {
    pub tag_id: Option<String>,
}

/// The result of putting a tag on a repo.
#[derive(Debug, PartialEq, Eq)]
pub enum Tagging {
    /// The repo has the tag, now or already.
    Tagged(RepoTag),
    /// The user has no repo with this ID.
    NoRepo,
    /// The user has no tag with this ID.
    NoTag,
}

/// The result of taking a tag off a repo.
#[derive(Debug, PartialEq, Eq)]
pub enum Untagging {
    /// The repo doesn't have the tag, now or already.
    Done,
    /// The user has no repo with this ID.
    NoRepo,
}

impl Database {
    /// The user's tags by name, each with the number of the user's repos that have it.
    pub async fn tags(&self, user_id: &str) -> Result<Vec<TagWithCount>, Error> {
        let rows: Vec<(String, String, String, String, Timestamp, i32)> = sqlx::query_as(
            r#"SELECT t.id, t.name, t.color, t.userId, t.createdAt,
                      (SELECT count(*) FROM RepoTag rt JOIN Repo r ON r.id = rt.repoId
                       WHERE rt.tagId = t.id AND r.userId = ?1)
               FROM Tag t
               WHERE t.userId = ?1
               ORDER BY t.name, t.id"#,
        )
        .bind(user_id)
        .fetch_all(self.pool())
        .await?;
        Ok(rows
            .into_iter()
            .map(
                |(id, name, color, user_id, created_at, count)| TagWithCount {
                    tag: Tag {
                        id,
                        name,
                        color,
                        user_id,
                        created_at,
                    },
                    count: RepoTagCount { repo_tags: count },
                    repo_count: count,
                },
            )
            .collect())
    }

    /// Makes a tag. Returns `None` when the user already has a tag with this name, which
    /// the database's unique index decides, so that two requests at once can't both
    /// make one.
    pub async fn create_tag(
        &self,
        user_id: &str,
        name: &str,
        color: Option<&str>,
    ) -> Result<Option<Tag>, Error> {
        let tag = Tag {
            id: new_id(),
            name: name.to_owned(),
            color: color.unwrap_or(DEFAULT_COLOR).to_owned(),
            user_id: user_id.to_owned(),
            created_at: Timestamp::now(),
        };
        let inserted = sqlx::query(
            "INSERT INTO Tag (id, name, color, userId, createdAt) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(&tag.id)
        .bind(&tag.name)
        .bind(&tag.color)
        .bind(&tag.user_id)
        .bind(tag.created_at)
        .execute(self.pool())
        .await;
        match inserted {
            Ok(_) => Ok(Some(tag)),
            Err(error) if is_unique_violation(&error) => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    /// Deletes one of the user's tags, which takes it off every repo. Returns whether
    /// the user had it.
    pub async fn delete_tag(&self, user_id: &str, tag_id: &str) -> Result<bool, Error> {
        let deleted = sqlx::query("DELETE FROM Tag WHERE id = ? AND userId = ?")
            .bind(tag_id)
            .bind(user_id)
            .execute(self.pool())
            .await?;
        Ok(deleted.rows_affected() > 0)
    }

    /// Puts one of the user's tags on one of their repos, unless it's there already.
    pub async fn tag_repo(
        &self,
        user_id: &str,
        repo_id: &str,
        tag_id: &str,
    ) -> Result<Tagging, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        if !owns_repo(&mut transaction, user_id, repo_id).await? {
            return Ok(Tagging::NoRepo);
        }
        let tag: Option<Tag> = sqlx::query_as(
            "SELECT id, name, color, userId AS user_id, createdAt AS created_at
             FROM Tag WHERE id = ? AND userId = ?",
        )
        .bind(tag_id)
        .bind(user_id)
        .fetch_optional(&mut *transaction)
        .await?;
        let Some(tag) = tag else {
            return Ok(Tagging::NoTag);
        };
        sqlx::query(
            "INSERT INTO RepoTag (id, repoId, tagId)
             SELECT ?1, r.id, t.id
             FROM Repo r JOIN Tag t ON t.id = ?3 AND t.userId = ?4
             WHERE r.id = ?2 AND r.userId = ?4
             ON CONFLICT (repoId, tagId) DO NOTHING",
        )
        .bind(new_id())
        .bind(repo_id)
        .bind(tag_id)
        .bind(user_id)
        .execute(&mut *transaction)
        .await?;
        let id: String = sqlx::query_scalar(
            "SELECT rt.id FROM RepoTag rt JOIN Tag t ON t.id = rt.tagId
             WHERE rt.repoId = ? AND rt.tagId = ? AND t.userId = ?",
        )
        .bind(repo_id)
        .bind(tag_id)
        .bind(user_id)
        .fetch_one(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(Tagging::Tagged(RepoTag {
            id,
            repo_id: repo_id.to_owned(),
            tag_id: tag.id.clone(),
            tag,
        }))
    }

    /// Takes one of the user's tags off one of their repos. A tag of another user's on
    /// the repo stays.
    pub async fn untag_repo(
        &self,
        user_id: &str,
        repo_id: &str,
        tag_id: &str,
    ) -> Result<Untagging, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        if !owns_repo(&mut transaction, user_id, repo_id).await? {
            return Ok(Untagging::NoRepo);
        }
        sqlx::query(
            "DELETE FROM RepoTag
             WHERE repoId = ? AND tagId = ?
               AND tagId IN (SELECT id FROM Tag WHERE userId = ?)",
        )
        .bind(repo_id)
        .bind(tag_id)
        .bind(user_id)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(Untagging::Done)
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

/// Whether a write failed because a unique index already has the value.
pub(crate) fn is_unique_violation(error: &sqlx::Error) -> bool {
    error
        .as_database_error()
        .is_some_and(|error| error.is_unique_violation())
}
