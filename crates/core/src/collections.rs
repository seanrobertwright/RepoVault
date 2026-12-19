//! A user's collections of repos, and the pages that show them.
//!
//! Every query names the user, so another user's collection or repo is treated as
//! missing. A collection can hold a repo of another user's, put there before each user
//! had their own entry for a GitHub repo. The user sees only its public details, and
//! none of the other user's tags on it.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{
    Database, Error,
    database::is_unique_violation,
    date::Timestamp,
    new_id,
    repos::{PublicRepo, SAVED_REPO_COLUMNS, SavedRepo, owns_repo},
    tags::{RepoTag, Tag},
};

/// The colour of a collection made without one.
const DEFAULT_COLOR: &str = "#00ffff";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub icon: Option<String>,
    pub color: String,
    /// Where it goes in the list, lowest first.
    #[sqlx(rename = "sortOrder")]
    pub sort_order: i32,
    #[sqlx(rename = "userId")]
    pub user_id: String,
    #[sqlx(rename = "createdAt")]
    pub created_at: Timestamp,
    #[sqlx(rename = "updatedAt")]
    pub updated_at: Timestamp,
}

const COLLECTION_COLUMNS: &str =
    "c.id, c.name, c.description, c.icon, c.color, c.sortOrder, c.userId, c.createdAt, c.updatedAt";

/// How many repos a collection holds, in the form the Next.js version sent it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoCollectionCount {
    pub repo_collections: i32,
}

/// A collection in the list, with how many repos it holds.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionWithCount {
    #[serde(flatten)]
    pub collection: Collection,
    /// The same number as `repoCount`.
    #[serde(rename = "_count")]
    pub count: RepoCollectionCount,
    pub repo_count: i32,
}

/// A repo in a collection. The user's own repo shows everything, another user's only
/// what GitHub shows.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(untagged)]
pub enum RepoInCollection {
    Own(SavedRepo),
    Other(PublicRepo),
}

/// A repo in a collection, with the user's tags on it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionRepo {
    #[serde(flatten)]
    pub repo: RepoInCollection,
    /// Empty for another user's repo.
    pub repo_tags: Vec<RepoTag>,
}

/// That a collection holds a repo.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionLink {
    pub id: String,
    pub repo_id: String,
    pub collection_id: String,
    pub repo: CollectionRepo,
}

/// `GET /api/collections/{id}`: a collection with its repos.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionDetail {
    #[serde(flatten)]
    pub collection: Collection,
    pub repo_collections: Vec<CollectionLink>,
    #[serde(rename = "_count")]
    pub count: RepoCollectionCount,
    pub repo_count: i32,
    /// The same repos as in `repoCollections`.
    pub repos: Vec<CollectionRepo>,
}

/// `POST /api/collections/{id}/repos`: the repo that the collection now holds.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AddedRepo {
    pub id: String,
    pub repo_id: String,
    pub collection_id: String,
    pub repo: SavedRepo,
    pub collection: Collection,
}

/// A collection that holds a repo, from `GET /api/repos/{id}/collections`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
pub struct CollectionSummary {
    pub id: String,
    pub name: String,
    pub color: String,
}

/// What `POST /api/collections` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
pub struct NewCollection {
    pub name: Option<String>,
    pub description: Option<String>,
    pub icon: Option<String>,
    /// `#00ffff` when it's left out or empty.
    pub color: Option<String>,
}

/// A collection to make, once the request is checked: the name is present and trimmed,
/// and empty fields are left out.
#[derive(Clone, Copy, Debug)]
pub struct CollectionDraft<'a> {
    pub name: &'a str,
    pub description: Option<&'a str>,
    pub icon: Option<&'a str>,
    /// `#00ffff` when it's left out.
    pub color: Option<&'a str>,
}

/// What `PATCH /api/collections/{id}` takes. Fields left out don't change.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionChanges {
    pub name: Option<String>,
    /// `null` removes it.
    #[serde(default, deserialize_with = "present")]
    #[specta(type = Option<String>)]
    pub description: Option<Option<String>>,
    /// `null` removes it.
    #[serde(default, deserialize_with = "present")]
    #[specta(type = Option<String>)]
    pub icon: Option<Option<String>>,
    pub color: Option<String>,
    pub sort_order: Option<i32>,
}

impl CollectionChanges {
    pub fn is_empty(&self) -> bool {
        self.name.is_none()
            && self.description.is_none()
            && self.icon.is_none()
            && self.color.is_none()
            && self.sort_order.is_none()
    }
}

/// What `POST /api/collections/{id}/repos` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewCollectionRepo {
    pub repo_id: Option<String>,
}

/// What `POST /api/repos/{id}/collections` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewRepoCollection {
    pub collection_id: Option<String>,
}

/// For a field that can be left out, be `null`, or have a value: `None` when it was left
/// out, and `Some(None)` when it's `null`.
pub(crate) fn present<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    Deserialize::deserialize(deserializer).map(Some)
}

/// The props of the collection list, from `GET /api/pages/collections`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionsPage {
    /// The last updated first.
    pub initial_collections: Vec<CollectionCard>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionCard {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub icon: Option<String>,
    pub color: String,
    pub repo_count: i32,
}

/// The props of a collection's page, from `GET /api/pages/collections/{id}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionDetailPage {
    pub collection_id: String,
    pub collection: CollectionHeading,
    pub repos: Vec<CollectionPageRepo>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionHeading {
    pub name: String,
    pub description: Option<String>,
    pub color: String,
    pub icon: Option<String>,
    pub repo_count: i32,
    pub updated_at: Timestamp,
}

/// A repo on a collection's page. Of another user's repo, `source` is `manual`, it has
/// no tags, and `viewerId` opens it by its GitHub name.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CollectionPageRepo {
    pub id: String,
    pub viewer_id: String,
    pub name: String,
    pub owner: String,
    pub full_name: String,
    pub description: Option<String>,
    pub language: Option<String>,
    pub stargazers_count: i32,
    pub forks_count: i32,
    pub source: String,
    pub last_activity_at: Option<Timestamp>,
    pub latest_release: Option<String>,
    pub url: String,
    pub topics: Option<String>,
    pub tags: Vec<TagSummary>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct TagSummary {
    pub id: String,
    pub name: String,
    pub color: String,
}

/// The result of changing a collection.
#[derive(Debug, PartialEq, Eq)]
pub enum Change<T> {
    Done(T),
    /// The user has no collection with this ID.
    NoCollection,
    /// The user has no repo with this ID.
    NoRepo,
    /// The user has another collection with this name.
    NameTaken,
}

/// A link of a collection to a saved repo.
#[derive(sqlx::FromRow)]
struct LinkRow {
    link_id: String,
    #[sqlx(flatten)]
    repo: SavedRepo,
}

impl Database {
    /// The user's collections in display order: by `sortOrder`, then the last updated
    /// first. Each counts every repo it holds, another user's too.
    pub async fn collections(&self, user_id: &str) -> Result<Vec<CollectionWithCount>, Error> {
        Ok(self
            .collections_with_counts(user_id, "c.sortOrder, c.updatedAt DESC, c.id")
            .await?
            .into_iter()
            .map(|(collection, count)| CollectionWithCount {
                collection,
                count: RepoCollectionCount {
                    repo_collections: count,
                },
                repo_count: count,
            })
            .collect())
    }

    /// The collection list's page: the user's collections, the last updated first.
    pub async fn collections_page(&self, user_id: &str) -> Result<CollectionsPage, Error> {
        let collections = self
            .collections_with_counts(user_id, "c.updatedAt DESC, c.id")
            .await?;
        Ok(CollectionsPage {
            initial_collections: collections
                .into_iter()
                .map(|(collection, repo_count)| CollectionCard {
                    id: collection.id,
                    name: collection.name,
                    description: collection.description,
                    icon: collection.icon,
                    color: collection.color,
                    repo_count,
                })
                .collect(),
        })
    }

    async fn collections_with_counts(
        &self,
        user_id: &str,
        order: &str,
    ) -> Result<Vec<(Collection, i32)>, Error> {
        #[derive(sqlx::FromRow)]
        struct Row {
            #[sqlx(flatten)]
            collection: Collection,
            repo_count: i32,
        }
        let rows: Vec<Row> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {COLLECTION_COLUMNS},
                    (SELECT count(*) FROM RepoCollection rc WHERE rc.collectionId = c.id)
                        AS repo_count
             FROM Collection c
             WHERE c.userId = ?
             ORDER BY {order}"
        )))
        .bind(user_id)
        .fetch_all(self.pool())
        .await?;
        Ok(rows
            .into_iter()
            .map(|row| (row.collection, row.repo_count))
            .collect())
    }

    /// Makes a collection. A duplicate name is refused by the database's unique index,
    /// so that two requests at once can't both make one.
    pub async fn create_collection(
        &self,
        user_id: &str,
        draft: CollectionDraft<'_>,
    ) -> Result<Change<Collection>, Error> {
        let now = Timestamp::now();
        let collection = Collection {
            id: new_id(),
            name: draft.name.to_owned(),
            description: draft.description.map(str::to_owned),
            icon: draft.icon.map(str::to_owned),
            color: draft.color.unwrap_or(DEFAULT_COLOR).to_owned(),
            sort_order: 0,
            user_id: user_id.to_owned(),
            created_at: now,
            updated_at: now,
        };
        let inserted = sqlx::query(
            "INSERT INTO Collection
                 (id, name, description, icon, color, sortOrder, userId, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&collection.id)
        .bind(&collection.name)
        .bind(&collection.description)
        .bind(&collection.icon)
        .bind(&collection.color)
        .bind(collection.sort_order)
        .bind(&collection.user_id)
        .bind(collection.created_at)
        .bind(collection.updated_at)
        .execute(self.pool())
        .await;
        match inserted {
            Ok(_) => Ok(Change::Done(collection)),
            Err(error) if is_unique_violation(&error) => Ok(Change::NameTaken),
            Err(error) => Err(error.into()),
        }
    }

    /// Changes the given fields of one of the user's collections, and its update time.
    pub async fn update_collection(
        &self,
        user_id: &str,
        id: &str,
        changes: &CollectionChanges,
    ) -> Result<Change<Collection>, Error> {
        let mut query = sqlx::QueryBuilder::new("UPDATE Collection SET updatedAt = ");
        query.push_bind(Timestamp::now());
        if let Some(name) = &changes.name {
            query.push(", name = ").push_bind(name);
        }
        if let Some(description) = &changes.description {
            query.push(", description = ").push_bind(description);
        }
        if let Some(icon) = &changes.icon {
            query.push(", icon = ").push_bind(icon);
        }
        if let Some(color) = &changes.color {
            query.push(", color = ").push_bind(color);
        }
        if let Some(sort_order) = changes.sort_order {
            query.push(", sortOrder = ").push_bind(sort_order);
        }
        query
            .push(" WHERE id = ")
            .push_bind(id)
            .push(" AND userId = ")
            .push_bind(user_id)
            // SQLite's RETURNING doesn't take a table's alias.
            .push(" RETURNING ")
            .push(COLLECTION_COLUMNS.replace("c.", ""));
        match query
            .build_query_as::<Collection>()
            .fetch_optional(self.pool())
            .await
        {
            Ok(Some(collection)) => Ok(Change::Done(collection)),
            Ok(None) => Ok(Change::NoCollection),
            Err(error) if is_unique_violation(&error) => Ok(Change::NameTaken),
            Err(error) => Err(error.into()),
        }
    }

    /// Deletes one of the user's collections. The repos in it stay. Returns whether the
    /// user had it.
    pub async fn delete_collection(&self, user_id: &str, id: &str) -> Result<bool, Error> {
        let deleted = sqlx::query("DELETE FROM Collection WHERE id = ? AND userId = ?")
            .bind(id)
            .bind(user_id)
            .execute(self.pool())
            .await?;
        Ok(deleted.rows_affected() > 0)
    }

    /// One of the user's collections, with its repos and the user's tags on them.
    pub async fn collection_detail(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<CollectionDetail>, Error> {
        let mut connection = self.pool().acquire().await?;
        let Some(collection) = find_collection(&mut connection, user_id, id).await? else {
            return Ok(None);
        };
        let links = links(&mut connection, user_id, id).await?;
        let mut tags = tags_on(&mut connection, user_id, id).await?;
        let repo_collections: Vec<_> = links
            .into_iter()
            .map(|link| {
                let repo_tags = tags.remove(&link.repo.public.id).unwrap_or_default();
                let repo = if link.repo.user_id == user_id {
                    CollectionRepo {
                        repo: RepoInCollection::Own(link.repo),
                        repo_tags,
                    }
                } else {
                    CollectionRepo {
                        repo: RepoInCollection::Other(link.repo.public),
                        repo_tags: Vec::new(),
                    }
                };
                CollectionLink {
                    id: link.link_id,
                    repo_id: repo_id(&repo).to_owned(),
                    collection_id: collection.id.clone(),
                    repo,
                }
            })
            .collect();
        let count = i32::try_from(repo_collections.len()).unwrap_or(i32::MAX);
        Ok(Some(CollectionDetail {
            collection,
            repos: repo_collections
                .iter()
                .map(|link| link.repo.clone())
                .collect(),
            repo_collections,
            count: RepoCollectionCount {
                repo_collections: count,
            },
            repo_count: count,
        }))
    }

    /// The page of one of the user's collections.
    pub async fn collection_page(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<CollectionDetailPage>, Error> {
        let mut connection = self.pool().acquire().await?;
        let Some(collection) = find_collection(&mut connection, user_id, id).await? else {
            return Ok(None);
        };
        let links = links(&mut connection, user_id, id).await?;
        let mut tags = tags_on(&mut connection, user_id, id).await?;
        let repos: Vec<_> = links
            .into_iter()
            .map(|LinkRow { repo, .. }| {
                let own = repo.user_id == user_id;
                let tags = tags.remove(&repo.public.id).unwrap_or_default();
                CollectionPageRepo {
                    viewer_id: repo.viewer_id(user_id),
                    source: if own {
                        repo.source
                    } else {
                        "manual".to_owned()
                    },
                    tags: if own {
                        tags.into_iter()
                            .map(|RepoTag { tag, .. }| TagSummary {
                                id: tag.id,
                                name: tag.name,
                                color: tag.color,
                            })
                            .collect()
                    } else {
                        Vec::new()
                    },
                    id: repo.public.id,
                    name: repo.public.name,
                    owner: repo.public.owner,
                    full_name: repo.public.full_name,
                    description: repo.public.description,
                    language: repo.public.language,
                    stargazers_count: repo.public.stargazers_count,
                    forks_count: repo.public.forks_count,
                    last_activity_at: repo.public.last_activity_at,
                    latest_release: repo.public.latest_release,
                    url: repo.public.url,
                    topics: repo.public.topics,
                }
            })
            .collect();
        Ok(Some(CollectionDetailPage {
            collection_id: collection.id,
            collection: CollectionHeading {
                name: collection.name,
                description: collection.description,
                color: collection.color,
                icon: collection.icon,
                repo_count: i32::try_from(repos.len()).unwrap_or(i32::MAX),
                updated_at: collection.updated_at,
            },
            repos,
        }))
    }

    /// Puts one of the user's repos in one of their collections, unless it's there
    /// already.
    pub async fn add_repo_to_collection(
        &self,
        user_id: &str,
        collection_id: &str,
        repo_id: &str,
    ) -> Result<Change<AddedRepo>, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let Some(collection) = find_collection(&mut transaction, user_id, collection_id).await?
        else {
            return Ok(Change::NoCollection);
        };
        let repo: Option<SavedRepo> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {SAVED_REPO_COLUMNS} FROM Repo r WHERE r.id = ? AND r.userId = ?"
        )))
        .bind(repo_id)
        .bind(user_id)
        .fetch_optional(&mut *transaction)
        .await?;
        let Some(repo) = repo else {
            return Ok(Change::NoRepo);
        };
        let id = link(&mut transaction, user_id, collection_id, repo_id).await?;
        transaction.commit().await?;
        Ok(Change::Done(AddedRepo {
            id,
            repo_id: repo_id.to_owned(),
            collection_id: collection_id.to_owned(),
            repo,
            collection,
        }))
    }

    /// Takes a repo out of one of the user's collections. It may be another user's repo.
    /// Returns `NoRepo` when the collection doesn't hold it.
    pub async fn remove_repo_from_collection(
        &self,
        user_id: &str,
        collection_id: &str,
        repo_id: &str,
    ) -> Result<Change<()>, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        if find_collection(&mut transaction, user_id, collection_id)
            .await?
            .is_none()
        {
            return Ok(Change::NoCollection);
        }
        let deleted = sqlx::query(
            "DELETE FROM RepoCollection
             WHERE collectionId = ? AND repoId = ?
               AND collectionId IN (SELECT id FROM Collection WHERE userId = ?)",
        )
        .bind(collection_id)
        .bind(repo_id)
        .bind(user_id)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(if deleted.rows_affected() > 0 {
            Change::Done(())
        } else {
            Change::NoRepo
        })
    }

    /// The user's collections that hold one of their repos. `None` when the user has no
    /// repo with this ID.
    pub async fn repo_collections(
        &self,
        user_id: &str,
        repo_id: &str,
    ) -> Result<Option<Vec<CollectionSummary>>, Error> {
        let mut connection = self.pool().acquire().await?;
        if !owns_repo(&mut connection, user_id, repo_id).await? {
            return Ok(None);
        }
        let collections = sqlx::query_as(
            "SELECT c.id, c.name, c.color
             FROM RepoCollection rc JOIN Collection c ON c.id = rc.collectionId
             WHERE rc.repoId = ? AND c.userId = ?
             ORDER BY rc.id",
        )
        .bind(repo_id)
        .bind(user_id)
        .fetch_all(&mut *connection)
        .await?;
        Ok(Some(collections))
    }

    /// Puts one of the user's repos in one of their collections, unless it's there
    /// already. Checks the repo first.
    pub async fn add_collection_to_repo(
        &self,
        user_id: &str,
        repo_id: &str,
        collection_id: &str,
    ) -> Result<Change<()>, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        if !owns_repo(&mut transaction, user_id, repo_id).await? {
            return Ok(Change::NoRepo);
        }
        if find_collection(&mut transaction, user_id, collection_id)
            .await?
            .is_none()
        {
            return Ok(Change::NoCollection);
        }
        link(&mut transaction, user_id, collection_id, repo_id).await?;
        transaction.commit().await?;
        Ok(Change::Done(()))
    }

    /// Takes one of the user's repos out of one of their collections. Another user's
    /// collection that holds it stays as it is.
    pub async fn remove_collection_from_repo(
        &self,
        user_id: &str,
        repo_id: &str,
        collection_id: &str,
    ) -> Result<Change<()>, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        if !owns_repo(&mut transaction, user_id, repo_id).await? {
            return Ok(Change::NoRepo);
        }
        sqlx::query(
            "DELETE FROM RepoCollection
             WHERE repoId = ? AND collectionId = ?
               AND collectionId IN (SELECT id FROM Collection WHERE userId = ?)",
        )
        .bind(repo_id)
        .bind(collection_id)
        .bind(user_id)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(Change::Done(()))
    }
}

fn repo_id(repo: &CollectionRepo) -> &str {
    match &repo.repo {
        RepoInCollection::Own(repo) => &repo.public.id,
        RepoInCollection::Other(repo) => &repo.id,
    }
}

async fn find_collection(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    id: &str,
) -> Result<Option<Collection>, Error> {
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {COLLECTION_COLUMNS} FROM Collection c WHERE c.id = ? AND c.userId = ?"
    )))
    .bind(id)
    .bind(user_id)
    .fetch_optional(connection)
    .await?)
}

/// The repos in one of the user's collections, in the order they were added.
async fn links(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    collection_id: &str,
) -> Result<Vec<LinkRow>, Error> {
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT rc.id AS link_id, {SAVED_REPO_COLUMNS}
         FROM RepoCollection rc JOIN Repo r ON r.id = rc.repoId
         WHERE rc.collectionId = ?
           AND rc.collectionId IN (SELECT id FROM Collection WHERE userId = ?)
         ORDER BY rc.rowid"
    )))
    .bind(collection_id)
    .bind(user_id)
    .fetch_all(connection)
    .await?)
}

/// The user's tags on the user's own repos in one of their collections, by repo.
async fn tags_on(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    collection_id: &str,
) -> Result<HashMap<String, Vec<RepoTag>>, Error> {
    #[derive(sqlx::FromRow)]
    struct Row {
        link_id: String,
        repo_id: String,
        #[sqlx(flatten)]
        tag: Tag,
    }
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT rt.id AS link_id, rt.repoId AS repo_id, t.id, t.name, t.color,
                t.userId AS user_id, t.createdAt AS created_at
         FROM RepoCollection rc
         JOIN Repo r ON r.id = rc.repoId
         JOIN RepoTag rt ON rt.repoId = r.id
         JOIN Tag t ON t.id = rt.tagId
         WHERE rc.collectionId = ?1 AND r.userId = ?2 AND t.userId = ?2
         ORDER BY rt.rowid",
    )
    .bind(collection_id)
    .bind(user_id)
    .fetch_all(connection)
    .await?;
    let mut tags: HashMap<String, Vec<RepoTag>> = HashMap::new();
    for row in rows {
        tags.entry(row.repo_id.clone()).or_default().push(RepoTag {
            id: row.link_id,
            repo_id: row.repo_id,
            tag_id: row.tag.id.clone(),
            tag: row.tag,
        });
    }
    Ok(tags)
}

/// Links one of the user's repos to one of their collections unless it is already, and
/// returns the link's ID.
async fn link(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    collection_id: &str,
    repo_id: &str,
) -> Result<String, Error> {
    sqlx::query(
        "INSERT INTO RepoCollection (id, repoId, collectionId)
         SELECT ?1, r.id, c.id
         FROM Repo r JOIN Collection c ON c.id = ?3 AND c.userId = ?4
         WHERE r.id = ?2 AND r.userId = ?4
         ON CONFLICT (repoId, collectionId) DO NOTHING",
    )
    .bind(new_id())
    .bind(repo_id)
    .bind(collection_id)
    .bind(user_id)
    .execute(&mut *connection)
    .await?;
    Ok(sqlx::query_scalar(
        "SELECT rc.id FROM RepoCollection rc JOIN Collection c ON c.id = rc.collectionId
         WHERE rc.repoId = ? AND rc.collectionId = ? AND c.userId = ?",
    )
    .bind(repo_id)
    .bind(collection_id)
    .bind(user_id)
    .fetch_one(connection)
    .await?)
}
