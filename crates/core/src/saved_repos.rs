//! The user's saved repos: the list, the pages that show them, their notes, and saving
//! one that Scout suggested.
//!
//! Every query names the user, so another user's repo is treated as missing. A saved
//! repo is still unique by its GitHub ID across all users (#57 changes that), so saving
//! a repo that someone else saved first leaves their entry as it is.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::{
    Collection, Database, Error, TagSummary,
    collections::CollectionSummary,
    date::Timestamp,
    new_id,
    repos::{PublicRepo, SAVED_REPO_COLUMNS, SavedRepo},
    tags::{RepoTag, Tag},
};

/// The most repos one request shows: a page of the list, or the cards of a page. With
/// more saved repos than this, the pages show the most recently active ones.
pub const MOST_LISTED: u32 = 10_000;

/// What `GET /api/repos` filters and pages by. Empty text filters nothing.
#[derive(Clone, Debug, Default)]
pub struct RepoFilter {
    /// Text in the name, full name, description or owner, in any case.
    pub search: String,
    pub language: String,
    pub source: String,
    pub tag_id: String,
    pub collection_id: String,
    /// From 1.
    pub page: u32,
    /// From 1 to [`MOST_LISTED`].
    pub limit: u32,
}

/// A collection that holds a repo, from `GET /api/repos`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoCollectionLink {
    pub id: String,
    pub repo_id: String,
    pub collection_id: String,
    pub collection: Collection,
}

/// A repo in the list, with the user's tags and collections on it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ListedRepo {
    #[serde(flatten)]
    pub repo: SavedRepo,
    pub repo_tags: Vec<RepoTag>,
    pub repo_collections: Vec<RepoCollectionLink>,
}

/// One page of the user's repos, most stars first, from `GET /api/repos`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoList {
    pub repos: Vec<ListedRepo>,
    /// How many repos match, on every page.
    pub total: i32,
    pub page: i32,
    pub limit: i32,
    pub total_pages: i32,
}

/// A saved repo's card on the dashboard and the All Repos page.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoCard {
    pub id: String,
    pub name: String,
    pub owner: String,
    pub full_name: String,
    pub description: Option<String>,
    pub language: Option<String>,
    pub stargazers_count: i32,
    pub forks_count: i32,
    pub source: String,
    pub is_fork: bool,
    pub parent_full_name: Option<String>,
    pub behind_by: Option<i32>,
    pub ahead_by: Option<i32>,
    pub fork_checked_at: Option<Timestamp>,
    pub last_activity_at: Option<Timestamp>,
    pub latest_release: Option<String>,
    pub url: String,
    pub tags: Vec<TagSummary>,
}

/// The props of the dashboard, from `GET /api/pages/dashboard`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DashboardPage {
    /// The most recently active first.
    pub initial_repos: Vec<RepoCard>,
}

/// The props of the All Repos page, from `GET /api/pages/repos`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReposPage {
    /// The most recently active first.
    pub repos: Vec<RepoCard>,
}

/// The props of a saved repo's page, from `GET /api/pages/repos/{id}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoDetailPage {
    pub repo: RepoDetail,
    /// The user's tags by name, to put on the repo.
    pub available_tags: Vec<TagSummary>,
    /// The user's collections by name, to put the repo in.
    pub available_collections: Vec<CollectionSummary>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoDetail {
    pub id: String,
    pub name: String,
    pub owner: String,
    pub full_name: String,
    pub description: Option<String>,
    pub url: String,
    pub homepage: Option<String>,
    pub language: Option<String>,
    pub stargazers_count: i32,
    pub forks_count: i32,
    pub open_issues_count: i32,
    pub is_archived: bool,
    pub is_fork: bool,
    pub parent_full_name: Option<String>,
    pub behind_by: Option<i32>,
    pub source: String,
    pub last_activity_at: Option<Timestamp>,
    pub latest_release: Option<String>,
    pub latest_release_at: Option<Timestamp>,
    pub notes: Option<String>,
    pub tags: Vec<TagSummary>,
    pub collections: Vec<CollectionSummary>,
}

/// `PATCH /api/repos/{id}/notes`: the repo with its new notes.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SavedNotes {
    pub success: bool,
    pub repo: SavedRepo,
}

/// What `PATCH /api/repos/{id}/notes` takes. The handler checks that `notes` is text.
#[derive(Clone, Debug, Default, Deserialize, Type)]
pub struct NotesChange {
    #[specta(type = String)]
    pub notes: Option<Value>,
}

/// What `POST /api/chat/save-repo` takes: a repo that Scout suggested. The handler checks
/// each field, as the Next.js handler did.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SuggestedRepo {
    /// GitHub's ID of the repo, as a number or as text that holds one.
    #[specta(type = i32)]
    pub github_id: Option<Value>,
    #[specta(type = String)]
    pub full_name: Option<Value>,
    #[specta(type = String)]
    pub name: Option<Value>,
    #[specta(type = String)]
    pub owner: Option<Value>,
    #[specta(type = String)]
    pub url: Option<Value>,
    /// Left out, an entry the user saved before keeps its description.
    #[serde(default, deserialize_with = "present")]
    #[specta(type = Option<String>)]
    pub description: Option<Value>,
    /// Left out, an entry the user saved before keeps its language.
    #[serde(default, deserialize_with = "present")]
    #[specta(type = Option<String>)]
    pub language: Option<Value>,
    #[specta(type = Option<i32>)]
    pub stargazers_count: Option<Value>,
    #[specta(type = Option<i32>)]
    pub forks_count: Option<Value>,
    /// One of the user's collections to put the repo in. Another user's is left alone.
    #[specta(type = Option<String>)]
    pub collection_id: Option<Value>,
}

/// A field that is there, `null` included. A missing one is `None`.
fn present<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Option<Value>, D::Error> {
    Value::deserialize(deserializer).map(Some)
}

/// A repo that Scout suggested, as `POST /api/chat/save-repo` takes it, once checked.
#[derive(Clone, Debug, Default)]
pub struct Suggestion {
    pub github_id: i32,
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub url: String,
    /// `None` leaves a saved repo's description as it is. A new repo saves no
    /// description for `Some(None)` or empty text.
    pub description: Option<Option<String>>,
    /// As `description`.
    pub language: Option<Option<String>>,
    pub stargazers_count: i32,
    pub forks_count: i32,
}

/// What saving a suggested repo found.
#[derive(Debug, PartialEq, Eq)]
pub enum Saving {
    /// The user's own entry, new or refreshed.
    Own(SavedRepo),
    /// Another user saved this GitHub repo first. Their entry stays as it is.
    Other(PublicRepo),
}

/// What `POST /api/chat/save-repo` answers. Another user's repo shows only its public
/// details.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct SavedSuggestion {
    pub success: bool,
    pub repo: SavedOrPublicRepo,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(untagged)]
pub enum SavedOrPublicRepo {
    Own(SavedRepo),
    Other(PublicRepo),
}

/// A `LIKE` pattern that finds `text` anywhere, with its own `%`, `_` and `\` taken literally.
fn containing(text: &str) -> String {
    let mut pattern = String::from("%");
    for c in text.chars() {
        if matches!(c, '%' | '_' | '\\') {
            pattern.push('\\');
        }
        pattern.push(c);
    }
    pattern.push('%');
    pattern
}

/// The `WHERE` clause of the list. `?1` is the user, and `?2` to `?7` the filters.
const LIST_WHERE: &str = "r.userId = ?1
    AND (?2 = '' OR r.name LIKE ?3 ESCAPE '\\' OR r.fullName LIKE ?3 ESCAPE '\\'
         OR r.description LIKE ?3 ESCAPE '\\' OR r.owner LIKE ?3 ESCAPE '\\')
    AND (?4 = '' OR r.language = ?4)
    AND (?5 = '' OR r.source = ?5)
    AND (?6 = '' OR EXISTS (SELECT 1 FROM RepoTag rt JOIN Tag t ON t.id = rt.tagId
                            WHERE rt.repoId = r.id AND rt.tagId = ?6 AND t.userId = ?1))
    AND (?7 = '' OR EXISTS (SELECT 1 FROM RepoCollection rc JOIN Collection c ON c.id = rc.collectionId
                            WHERE rc.repoId = r.id AND rc.collectionId = ?7 AND c.userId = ?1))";

/// The JSON text of a list of IDs, for `json_each`.
fn json_list<'a>(ids: impl IntoIterator<Item = &'a str>) -> String {
    serde_json::Value::from(ids.into_iter().collect::<Vec<_>>()).to_string()
}

/// The columns of [`SavedRepo`] without the table's alias, for `RETURNING`.
fn returned_columns() -> String {
    SAVED_REPO_COLUMNS.replace("r.", "")
}

impl Database {
    /// One page of the user's repos that pass `filter`, most stars first, with the
    /// user's own tags and collections on each.
    pub async fn repo_list(&self, user_id: &str, filter: &RepoFilter) -> Result<RepoList, Error> {
        let limit = filter.limit.clamp(1, MOST_LISTED);
        let page = filter.page.max(1);
        let offset = i64::from(page - 1) * i64::from(limit);
        let pattern = containing(&filter.search);
        let mut connection = self.pool().acquire().await?;
        let repos: Vec<SavedRepo> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {SAVED_REPO_COLUMNS} FROM Repo r WHERE {LIST_WHERE}
             ORDER BY r.stargazersCount DESC, r.rowid LIMIT ?8 OFFSET ?9"
        )))
        .bind(user_id)
        .bind(&filter.search)
        .bind(&pattern)
        .bind(&filter.language)
        .bind(&filter.source)
        .bind(&filter.tag_id)
        .bind(&filter.collection_id)
        .bind(i64::from(limit))
        .bind(offset)
        .fetch_all(&mut *connection)
        .await?;
        let total: i64 = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT count(*) FROM Repo r WHERE {LIST_WHERE}"
        )))
        .bind(user_id)
        .bind(&filter.search)
        .bind(&pattern)
        .bind(&filter.language)
        .bind(&filter.source)
        .bind(&filter.tag_id)
        .bind(&filter.collection_id)
        .fetch_one(&mut *connection)
        .await?;

        let ids = json_list(repos.iter().map(|repo| repo.public.id.as_str()));
        let mut tags = repo_tags(&mut connection, user_id, &ids).await?;
        let mut collections = repo_collections(&mut connection, user_id, &ids).await?;
        let total = i32::try_from(total).unwrap_or(i32::MAX);
        let limit = i32::try_from(limit).unwrap_or(i32::MAX);
        Ok(RepoList {
            repos: repos
                .into_iter()
                .map(|repo| ListedRepo {
                    repo_tags: tags.remove(&repo.public.id).unwrap_or_default(),
                    repo_collections: collections.remove(&repo.public.id).unwrap_or_default(),
                    repo,
                })
                .collect(),
            total,
            page: i32::try_from(page).unwrap_or(i32::MAX),
            limit,
            total_pages: (total + limit - 1) / limit,
        })
    }

    /// The cards of the user's repos, the most recently active first, at most
    /// [`MOST_LISTED`] of them.
    pub async fn repo_cards(&self, user_id: &str) -> Result<Vec<RepoCard>, Error> {
        let mut connection = self.pool().acquire().await?;
        let repos: Vec<SavedRepo> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {SAVED_REPO_COLUMNS} FROM Repo r WHERE r.userId = ?
             ORDER BY r.lastActivityAt DESC, r.rowid LIMIT ?"
        )))
        .bind(user_id)
        .bind(i64::from(MOST_LISTED))
        .fetch_all(&mut *connection)
        .await?;
        let mut tags = all_repo_tags(&mut connection, user_id).await?;
        Ok(repos
            .into_iter()
            .map(|repo| {
                let tags = tags.remove(&repo.public.id).unwrap_or_default();
                RepoCard {
                    id: repo.public.id,
                    name: repo.public.name,
                    owner: repo.public.owner,
                    full_name: repo.public.full_name,
                    description: repo.public.description,
                    language: repo.public.language,
                    stargazers_count: repo.public.stargazers_count,
                    forks_count: repo.public.forks_count,
                    source: repo.source,
                    is_fork: repo.public.is_fork,
                    parent_full_name: repo.public.parent_full_name,
                    behind_by: repo.behind_by,
                    ahead_by: repo.ahead_by,
                    fork_checked_at: repo.fork_checked_at,
                    last_activity_at: repo.public.last_activity_at,
                    latest_release: repo.public.latest_release,
                    url: repo.public.url,
                    tags: tags.into_iter().map(summary).collect(),
                }
            })
            .collect())
    }

    /// The page of one of the user's repos. `None` when the user has no repo with this ID.
    pub async fn repo_detail_page(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<RepoDetailPage>, Error> {
        let mut connection = self.pool().acquire().await?;
        let Some(repo) = find_repo(&mut connection, user_id, id).await? else {
            return Ok(None);
        };
        let ids = json_list([id]);
        let tags = repo_tags(&mut connection, user_id, &ids)
            .await?
            .remove(id)
            .unwrap_or_default();
        let collections = repo_collections(&mut connection, user_id, &ids)
            .await?
            .remove(id)
            .unwrap_or_default();
        let available_tags: Vec<(String, String, String)> =
            sqlx::query_as("SELECT id, name, color FROM Tag WHERE userId = ? ORDER BY name, id")
                .bind(user_id)
                .fetch_all(&mut *connection)
                .await?;
        let available_collections: Vec<CollectionSummary> = sqlx::query_as(
            "SELECT id, name, color FROM Collection WHERE userId = ? ORDER BY name, id",
        )
        .bind(user_id)
        .fetch_all(&mut *connection)
        .await?;
        Ok(Some(RepoDetailPage {
            repo: RepoDetail {
                id: repo.public.id,
                name: repo.public.name,
                owner: repo.public.owner,
                full_name: repo.public.full_name,
                description: repo.public.description,
                url: repo.public.url,
                homepage: repo.public.homepage,
                language: repo.public.language,
                stargazers_count: repo.public.stargazers_count,
                forks_count: repo.public.forks_count,
                open_issues_count: repo.public.open_issues_count,
                is_archived: repo.public.is_archived,
                is_fork: repo.public.is_fork,
                parent_full_name: repo.public.parent_full_name,
                behind_by: repo.behind_by,
                source: repo.source,
                last_activity_at: repo.public.last_activity_at,
                latest_release: repo.public.latest_release,
                latest_release_at: repo.public.latest_release_at,
                notes: repo.notes,
                tags: tags.into_iter().map(summary).collect(),
                collections: collections
                    .into_iter()
                    .map(|link| CollectionSummary {
                        id: link.collection.id,
                        name: link.collection.name,
                        color: link.collection.color,
                    })
                    .collect(),
            },
            available_tags: available_tags
                .into_iter()
                .map(|(id, name, color)| TagSummary { id, name, color })
                .collect(),
            available_collections,
        }))
    }

    /// One of the user's repos. `None` when the user has no repo with this ID.
    pub async fn saved_repo(&self, user_id: &str, id: &str) -> Result<Option<SavedRepo>, Error> {
        let mut connection = self.pool().acquire().await?;
        find_repo(&mut connection, user_id, id).await
    }

    /// Replaces the notes on one of the user's repos. `None` when the user has no repo
    /// with this ID.
    pub async fn set_notes(
        &self,
        user_id: &str,
        id: &str,
        notes: &str,
    ) -> Result<Option<SavedRepo>, Error> {
        Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "UPDATE Repo SET notes = ?, updatedAt = ? WHERE id = ? AND userId = ?
             RETURNING {}",
            returned_columns()
        )))
        .bind(notes)
        .bind(Timestamp::now())
        .bind(id)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?)
    }

    /// Keeps the address of the image that shows one of the user's repos, or `none` when
    /// its README has none, so that GitHub is asked only once. It is derived from GitHub,
    /// so the repo's `updatedAt` stays.
    pub async fn keep_thumbnail(&self, user_id: &str, id: &str, url: &str) -> Result<(), Error> {
        sqlx::query("UPDATE Repo SET thumbnailUrl = ? WHERE id = ? AND userId = ?")
            .bind(url)
            .bind(id)
            .bind(user_id)
            .execute(self.pool())
            .await?;
        Ok(())
    }

    /// Saves a repo that Scout suggested as the user's, or refreshes the user's entry for
    /// it, and puts it in one of the user's collections when `collection_id` is given.
    /// When another user saved this GitHub repo first, returns [`Saving::Other`] and
    /// changes nothing: the caller must check that GitHub shows the repo to the user, and
    /// then calls [`Self::collect_other_users_repo`].
    pub async fn save_suggestion(
        &self,
        user_id: &str,
        suggestion: &Suggestion,
        collection_id: Option<&str>,
    ) -> Result<Saving, Error> {
        let now = Timestamp::now();
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        // The unique index on githubId decides between a new entry and an existing one,
        // and an existing one is changed only when it is the user's.
        let saved: Option<SavedRepo> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "INSERT INTO Repo AS r (id, githubId, fullName, name, owner, description, url,
                                   language, stargazersCount, forksCount, source, userId,
                                   createdAt, updatedAt)
             VALUES (?1, ?2, ?3, ?4, ?5, nullif(?6, ''), ?7, nullif(?8, ''), ?9, ?10, 'manual',
                     ?11, ?12, ?12)
             ON CONFLICT (githubId) DO UPDATE SET
                 description = CASE WHEN ?13 THEN ?6 ELSE r.description END,
                 language = CASE WHEN ?14 THEN ?8 ELSE r.language END,
                 stargazersCount = ?9, forksCount = ?10, updatedAt = ?12
             WHERE r.userId = ?11
             RETURNING {}",
            returned_columns()
        )))
        .bind(new_id())
        .bind(suggestion.github_id)
        .bind(&suggestion.full_name)
        .bind(&suggestion.name)
        .bind(&suggestion.owner)
        .bind(suggestion.description.clone().flatten())
        .bind(&suggestion.url)
        .bind(suggestion.language.clone().flatten())
        .bind(suggestion.stargazers_count)
        .bind(suggestion.forks_count)
        .bind(user_id)
        .bind(now)
        .bind(suggestion.description.is_some())
        .bind(suggestion.language.is_some())
        .fetch_optional(&mut *transaction)
        .await?;
        let saving = match saved {
            Some(repo) => {
                if let Some(collection_id) = collection_id {
                    collect(&mut transaction, user_id, &repo.public.id, collection_id).await?;
                }
                Saving::Own(repo)
            }
            None => {
                let repo: PublicRepo = sqlx::query_as(sqlx::AssertSqlSafe(format!(
                    "SELECT {SAVED_REPO_COLUMNS} FROM Repo r WHERE r.githubId = ?"
                )))
                .bind(suggestion.github_id)
                .fetch_one(&mut *transaction)
                .await?;
                Saving::Other(repo)
            }
        };
        transaction.commit().await?;
        Ok(saving)
    }

    /// Puts a repo that another user saved first in one of the user's collections, once
    /// GitHub has shown it to the user. Nothing else of that repo changes.
    pub async fn collect_other_users_repo(
        &self,
        user_id: &str,
        repo_id: &str,
        collection_id: &str,
    ) -> Result<(), Error> {
        let mut connection = self.pool().acquire().await?;
        collect(&mut connection, user_id, repo_id, collection_id).await
    }
}

/// Puts a repo in one of the user's collections, unless it is there already. A
/// collection of another user's is left alone.
async fn collect(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    repo_id: &str,
    collection_id: &str,
) -> Result<(), Error> {
    sqlx::query(
        "INSERT INTO RepoCollection (id, repoId, collectionId)
         SELECT ?1, ?2, c.id FROM Collection c WHERE c.id = ?3 AND c.userId = ?4
         ON CONFLICT (repoId, collectionId) DO NOTHING",
    )
    .bind(new_id())
    .bind(repo_id)
    .bind(collection_id)
    .bind(user_id)
    .execute(connection)
    .await?;
    Ok(())
}

async fn find_repo(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    id: &str,
) -> Result<Option<SavedRepo>, Error> {
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {SAVED_REPO_COLUMNS} FROM Repo r WHERE r.id = ? AND r.userId = ?"
    )))
    .bind(id)
    .bind(user_id)
    .fetch_optional(connection)
    .await?)
}

fn summary(RepoTag { tag, .. }: RepoTag) -> TagSummary {
    TagSummary {
        id: tag.id,
        name: tag.name,
        color: tag.color,
    }
}

#[derive(sqlx::FromRow)]
struct TagRow {
    link_id: String,
    repo_id: String,
    #[sqlx(flatten)]
    tag: Tag,
}

fn by_repo(rows: Vec<TagRow>) -> HashMap<String, Vec<RepoTag>> {
    let mut tags: HashMap<String, Vec<RepoTag>> = HashMap::new();
    for row in rows {
        tags.entry(row.repo_id.clone()).or_default().push(RepoTag {
            id: row.link_id,
            repo_id: row.repo_id,
            tag_id: row.tag.id.clone(),
            tag: row.tag,
        });
    }
    tags
}

/// The user's tags on the user's repos whose IDs are in the JSON list `ids`, by repo.
async fn repo_tags(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    ids: &str,
) -> Result<HashMap<String, Vec<RepoTag>>, Error> {
    let rows: Vec<TagRow> = sqlx::query_as(
        "SELECT rt.id AS link_id, rt.repoId AS repo_id, t.id, t.name, t.color,
                t.userId AS user_id, t.createdAt AS created_at
         FROM RepoTag rt
         JOIN Repo r ON r.id = rt.repoId
         JOIN Tag t ON t.id = rt.tagId
         WHERE rt.repoId IN (SELECT value FROM json_each(?2)) AND r.userId = ?1 AND t.userId = ?1
         ORDER BY rt.rowid",
    )
    .bind(user_id)
    .bind(ids)
    .fetch_all(connection)
    .await?;
    Ok(by_repo(rows))
}

/// The user's tags on all of the user's repos, by repo.
async fn all_repo_tags(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
) -> Result<HashMap<String, Vec<RepoTag>>, Error> {
    let rows: Vec<TagRow> = sqlx::query_as(
        "SELECT rt.id AS link_id, rt.repoId AS repo_id, t.id, t.name, t.color,
                t.userId AS user_id, t.createdAt AS created_at
         FROM Tag t
         JOIN RepoTag rt ON rt.tagId = t.id
         JOIN Repo r ON r.id = rt.repoId
         WHERE t.userId = ?1 AND r.userId = ?1
         ORDER BY rt.rowid",
    )
    .bind(user_id)
    .fetch_all(connection)
    .await?;
    Ok(by_repo(rows))
}

/// The user's collections that hold the user's repos whose IDs are in the JSON list
/// `ids`, by repo.
async fn repo_collections(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    ids: &str,
) -> Result<HashMap<String, Vec<RepoCollectionLink>>, Error> {
    #[derive(sqlx::FromRow)]
    struct Row {
        link_id: String,
        repo_id: String,
        #[sqlx(flatten)]
        collection: Collection,
    }
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT rc.id AS link_id, rc.repoId AS repo_id, c.id, c.name, c.description, c.icon,
                c.color, c.sortOrder, c.userId, c.createdAt, c.updatedAt
         FROM RepoCollection rc
         JOIN Repo r ON r.id = rc.repoId
         JOIN Collection c ON c.id = rc.collectionId
         WHERE rc.repoId IN (SELECT value FROM json_each(?2)) AND r.userId = ?1 AND c.userId = ?1
         ORDER BY rc.rowid",
    )
    .bind(user_id)
    .bind(ids)
    .fetch_all(connection)
    .await?;
    let mut collections: HashMap<String, Vec<RepoCollectionLink>> = HashMap::new();
    for row in rows {
        collections
            .entry(row.repo_id.clone())
            .or_default()
            .push(RepoCollectionLink {
                id: row.link_id,
                collection_id: row.collection.id.clone(),
                repo_id: row.repo_id,
                collection: row.collection,
            });
    }
    Ok(collections)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn searches_for_wildcards_as_they_are() {
        assert_eq!(containing("a_b%c\\"), "%a\\_b\\%c\\\\%");
        assert_eq!(containing(""), "%%");
    }
}
