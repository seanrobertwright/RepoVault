//! A saved repo's commit graph, as the repo viewer and the graph page show it.
//!
//! Every query names the user, through the repo, so another user's repo is treated as
//! missing. Loading a graph lays out the commits that have no stored position of the
//! current [`LAYOUT_VERSION`], and stores where they go. That is derived data: it changes
//! nothing the user would notice as their own. A graph whose layout is stored and current
//! is read without computing it again.

use std::collections::HashMap;

use serde::Serialize;
use specta::Type;
use sqlx::{Sqlite, Transaction};

use crate::{
    Database, Error,
    date::Timestamp,
    layout::{Edge, FrozenPosition, LAYOUT_VERSION, LayoutCommit, Position, layout},
};

/// A branch, for its chip in the graph.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphBranch {
    pub name: String,
    pub head_sha: String,
    pub is_default: bool,
}

/// A tag, for its chip in the graph.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphTag {
    pub name: String,
    pub target_sha: String,
}

/// What the graph shows of a commit besides its place.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphCommitMeta {
    pub sha: String,
    pub author_login: Option<String>,
    pub author_name: String,
    /// The classification's types, as the JSON text of a list, or `null` when the commit
    /// isn't classified.
    pub types: Option<String>,
    /// The classification's domains, as the JSON text of a list, or `null`.
    pub domains: Option<String>,
    pub explanation: Option<String>,
    /// The first line of the message.
    pub subject: String,
    /// The first line after it that isn't blank, without spaces at either end, or `""`.
    pub description: String,
    /// Milliseconds since 1970. The TypeScript type is `number`, which holds it exactly,
    /// and is what specta writes for an `i32`. An `f64` would also allow `null`.
    #[specta(type = i32)]
    pub committed_at: i64,
}

/// What `GET /api/sync/repo/{owner}/{name}/graph` and `GET /api/pages/viewer/graph` send.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphData {
    /// By commit SHA.
    pub positions: Vec<Position>,
    /// By child SHA, then parent SHA. Only those whose commits both have a position.
    pub edges: Vec<Edge>,
    pub lane_count: i32,
    /// The head of the default branch, which the graph shows in the leftmost lane.
    pub default_branch_head_sha: Option<String>,
    pub branches: Vec<GraphBranch>,
    pub tags: Vec<GraphTag>,
    /// By commit SHA.
    pub commit_meta: Vec<GraphCommitMeta>,
    /// When the repo was last synced, in milliseconds since 1970, or `null` if never.
    #[specta(type = Option<i32>)]
    pub last_synced_at: Option<i64>,
    /// Whether the user chose to see AI explanations of commits.
    pub ai_explanations_enabled: bool,
}

/// The repo's ID, if the user saved a repo with this full name.
const OWN_REPO: &str =
    "SELECT id FROM Repo WHERE fullName = ? AND userId = ? ORDER BY rowid LIMIT 1";

/// Stores a commit's position in the user's repo. `x` is the lane, as TypeScript stores it.
const STORE_POSITION: &str = "INSERT INTO CommitLayout (repoId, commitSha, x, y, laneIdx, layoutVersion) \
     SELECT t.id, ?, ?, ?, ?, ? FROM Repo t WHERE t.id = ? AND t.userId = ? \
     ON CONFLICT (repoId, commitSha) DO UPDATE SET x = excluded.x, y = excluded.y, \
     laneIdx = excluded.laneIdx, layoutVersion = excluded.layoutVersion";

/// Joins a table with a `repoId` column, named `t`, to the user's repo.
macro_rules! owned_by_user {
    () => {
        "JOIN Repo r ON r.id = t.repoId AND r.userId = ?"
    };
}

impl Database {
    /// The graph of the user's repo `owner/name`, or `None` when they have no such repo.
    pub async fn graph(
        &self,
        user_id: &str,
        owner: &str,
        name: &str,
    ) -> Result<Option<GraphData>, Error> {
        let full_name = format!("{owner}/{name}");
        let Some(repo_id): Option<String> = sqlx::query_scalar(OWN_REPO)
            .bind(&full_name)
            .bind(user_id)
            .fetch_optional(self.pool())
            .await?
        else {
            return Ok(None);
        };
        self.store_missing_layout(user_id, &repo_id).await?;

        // One snapshot, so the parts agree with each other.
        let mut transaction = self.pool().begin().await?;
        let data = read_graph(&mut transaction, user_id, &repo_id).await?;
        transaction.commit().await?;
        Ok(Some(data))
    }

    /// Lays out the repo's commits again when some have no stored position of the current
    /// version, keeping the positions that are current and whose commits are reachable.
    /// Does nothing when every commit has one, which keeps a large graph quick to open.
    async fn store_missing_layout(&self, user_id: &str, repo_id: &str) -> Result<(), Error> {
        let (commits, current): (i64, i64) = sqlx::query_as(concat!(
            "SELECT (SELECT count(*) FROM \"Commit\" t ",
            owned_by_user!(),
            " WHERE t.repoId = ?), \
                    (SELECT count(*) FROM CommitLayout t ",
            owned_by_user!(),
            " \
                     WHERE t.repoId = ? AND t.layoutVersion = ?)"
        ))
        .bind(user_id)
        .bind(repo_id)
        .bind(user_id)
        .bind(repo_id)
        .bind(LAYOUT_VERSION)
        .fetch_one(self.pool())
        .await?;
        if commits == 0 || current >= commits {
            return Ok(());
        }
        self.store_layout(user_id, repo_id).await
    }

    /// Lays out the repo's commits again, keeping the positions that are current and
    /// whose commits are reachable, and stores where they all go. A sync that changed the
    /// history does this after it ends.
    pub(crate) async fn store_layout(&self, user_id: &str, repo_id: &str) -> Result<(), Error> {
        let mut transaction = self.pool().begin().await?;
        let commits = layout_input(&mut transaction, user_id, repo_id).await?;
        let frozen = stored_positions(&mut transaction, user_id, repo_id).await?;
        // A history with a cycle can't be laid out. Git makes none, and the graph then
        // shows what is stored.
        let Ok(result) = layout(&commits, &frozen) else {
            return Ok(());
        };
        for position in result.positions {
            sqlx::query(STORE_POSITION)
                .bind(&position.sha)
                .bind(position.lane_idx)
                .bind(position.row)
                .bind(position.lane_idx)
                .bind(LAYOUT_VERSION)
                .bind(repo_id)
                .bind(user_id)
                .execute(&mut *transaction)
                .await?;
        }
        transaction.commit().await?;
        Ok(())
    }
}

/// The repo's commits, each with its parents in order.
async fn layout_input(
    transaction: &mut Transaction<'_, Sqlite>,
    user_id: &str,
    repo_id: &str,
) -> Result<Vec<LayoutCommit>, Error> {
    let rows: Vec<(String, Timestamp, bool)> = sqlx::query_as(concat!(
        "SELECT t.sha, t.committedAt, t.unreachable FROM \"Commit\" t ",
        owned_by_user!(),
        " \
         WHERE t.repoId = ? ORDER BY t.sha"
    ))
    .bind(user_id)
    .bind(repo_id)
    .fetch_all(&mut **transaction)
    .await?;
    let parents: Vec<(String, String)> = sqlx::query_as(concat!(
        "SELECT t.childSha, t.parentSha FROM CommitParent t ",
        owned_by_user!(),
        " \
         WHERE t.repoId = ? ORDER BY t.childSha, t.parentIndex"
    ))
    .bind(user_id)
    .bind(repo_id)
    .fetch_all(&mut **transaction)
    .await?;
    let mut parents_of: HashMap<String, Vec<String>> = HashMap::new();
    for (child, parent) in parents {
        parents_of.entry(child).or_default().push(parent);
    }
    Ok(rows
        .into_iter()
        .map(|(sha, committed_at, unreachable)| LayoutCommit {
            parent_shas: parents_of.remove(&sha).unwrap_or_default(),
            sha,
            committer_date: committed_at.unix_millis(),
            unreachable,
        })
        .collect())
}

/// The stored positions a new layout keeps: those of the current version whose commits
/// are still reachable. A lane that an unreachable commit held can be used again.
async fn stored_positions(
    transaction: &mut Transaction<'_, Sqlite>,
    user_id: &str,
    repo_id: &str,
) -> Result<HashMap<String, FrozenPosition>, Error> {
    let rows: Vec<(String, i32, i32)> = sqlx::query_as(concat!(
        "SELECT t.commitSha, t.laneIdx, t.y FROM CommitLayout t ",
        owned_by_user!(),
        " \
         JOIN \"Commit\" c ON c.repoId = t.repoId AND c.sha = t.commitSha \
         WHERE t.repoId = ? AND t.layoutVersion = ? AND c.unreachable = 0"
    ))
    .bind(user_id)
    .bind(repo_id)
    .bind(LAYOUT_VERSION)
    .fetch_all(&mut **transaction)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(sha, lane_idx, row)| (sha, FrozenPosition { lane_idx, row }))
        .collect())
}

#[derive(sqlx::FromRow)]
struct PlacedCommit {
    sha: String,
    lane: i32,
    grid_row: i32,
    unreachable: bool,
    author_login: Option<String>,
    author_name: String,
    message: String,
    committed_at: Timestamp,
}

#[derive(sqlx::FromRow)]
struct Classification {
    sha: String,
    types: String,
    domains: String,
    explanation: Option<String>,
}

async fn read_graph(
    transaction: &mut Transaction<'_, Sqlite>,
    user_id: &str,
    repo_id: &str,
) -> Result<GraphData, Error> {
    let placed: Vec<PlacedCommit> = sqlx::query_as(concat!(
        "SELECT t.commitSha AS sha, t.laneIdx AS lane, t.y AS grid_row, c.unreachable, \
                c.authorLogin AS author_login, c.authorName AS author_name, c.message, \
                c.committedAt AS committed_at \
         FROM CommitLayout t ",
        owned_by_user!(),
        " \
         JOIN \"Commit\" c ON c.repoId = t.repoId AND c.sha = t.commitSha \
         WHERE t.repoId = ? ORDER BY t.commitSha"
    ))
    .bind(user_id)
    .bind(repo_id)
    .fetch_all(&mut **transaction)
    .await?;
    let parents: Vec<(String, String, i32)> = sqlx::query_as(concat!(
        "SELECT t.childSha, t.parentSha, t.parentIndex FROM CommitParent t ",
        owned_by_user!(),
        " \
         WHERE t.repoId = ? ORDER BY t.childSha, t.parentSha"
    ))
    .bind(user_id)
    .bind(repo_id)
    .fetch_all(&mut **transaction)
    .await?;
    let branches: Vec<(String, String, bool)> = sqlx::query_as(concat!(
        "SELECT t.name, t.headSha, t.isDefault FROM Branch t ",
        owned_by_user!(),
        " \
         WHERE t.repoId = ? ORDER BY t.rowid"
    ))
    .bind(user_id)
    .bind(repo_id)
    .fetch_all(&mut **transaction)
    .await?;
    let tags: Vec<(String, String)> = sqlx::query_as(concat!(
        "SELECT t.name, t.targetSha FROM GitTag t ",
        owned_by_user!(),
        " WHERE t.repoId = ? ORDER BY t.rowid"
    ))
    .bind(user_id)
    .bind(repo_id)
    .fetch_all(&mut **transaction)
    .await?;
    let classifications: Vec<Classification> = sqlx::query_as(concat!(
        "SELECT t.commitSha AS sha, t.types, t.domains, t.explanation \
         FROM CommitClassification t ",
        owned_by_user!(),
        " WHERE t.repoId = ?"
    ))
    .bind(user_id)
    .bind(repo_id)
    .fetch_all(&mut **transaction)
    .await?;
    let last_sync: Option<(Option<Timestamp>, Option<Timestamp>)> = sqlx::query_as(concat!(
        "SELECT t.lastIncrementalAt, t.lastFullSyncAt FROM SyncState t ",
        owned_by_user!(),
        " WHERE t.repoId = ?"
    ))
    .bind(user_id)
    .bind(repo_id)
    .fetch_optional(&mut **transaction)
    .await?;
    let explanations: Option<bool> =
        sqlx::query_scalar("SELECT enableAiExplanations FROM UserSettings WHERE userId = ?")
            .bind(user_id)
            .fetch_optional(&mut **transaction)
            .await?;

    let lane_of: HashMap<&str, i32> = placed
        .iter()
        .map(|commit| (commit.sha.as_str(), commit.lane))
        .collect();
    let edges = parents
        .iter()
        .filter_map(|(child, parent, index)| {
            Some(Edge {
                child_sha: child.clone(),
                parent_sha: parent.clone(),
                parent_index: *index,
                from_lane: *lane_of.get(child.as_str())?,
                to_lane: *lane_of.get(parent.as_str())?,
            })
        })
        .collect();
    let mut classification_of: HashMap<String, Classification> = classifications
        .into_iter()
        .map(|classification| (classification.sha.clone(), classification))
        .collect();
    let positions: Vec<Position> = placed
        .iter()
        .map(|commit| Position {
            sha: commit.sha.clone(),
            lane_idx: commit.lane,
            row: commit.grid_row,
            unreachable: commit.unreachable,
        })
        .collect();
    let lane_count = positions
        .iter()
        .map(|position| position.lane_idx + 1)
        .max()
        .unwrap_or(0);
    let commit_meta = placed
        .into_iter()
        .map(|commit| {
            let classification = classification_of.remove(&commit.sha);
            let (subject, description) = subject_and_description(&commit.message);
            GraphCommitMeta {
                types: classification.as_ref().map(|found| found.types.clone()),
                domains: classification.as_ref().map(|found| found.domains.clone()),
                explanation: classification.and_then(|found| found.explanation),
                sha: commit.sha,
                author_login: commit.author_login,
                author_name: commit.author_name,
                subject,
                description,
                committed_at: commit.committed_at.unix_millis(),
            }
        })
        .collect();
    let default_branch_head_sha = branches
        .iter()
        .find(|(_, _, is_default)| *is_default)
        .map(|(_, head, _)| head.clone());

    Ok(GraphData {
        positions,
        edges,
        lane_count,
        default_branch_head_sha,
        branches: branches
            .into_iter()
            .map(|(name, head_sha, is_default)| GraphBranch {
                name,
                head_sha,
                is_default,
            })
            .collect(),
        tags: tags
            .into_iter()
            .map(|(name, target_sha)| GraphTag { name, target_sha })
            .collect(),
        commit_meta,
        last_synced_at: last_sync
            .and_then(|(incremental, full)| incremental.or(full))
            .map(|at| at.unix_millis()),
        ai_explanations_enabled: explanations.unwrap_or(false),
    })
}

/// The first line of a message, and the first line after it that isn't blank, without
/// spaces at either end.
fn subject_and_description(message: &str) -> (String, String) {
    let mut lines = message.split('\n');
    let subject = lines.next().unwrap_or_default().to_owned();
    // What JavaScript's `trim` removes, which includes a byte order mark.
    let trim = |line: &str| {
        line.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}')
            .to_owned()
    };
    let description = lines
        .map(trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default();
    (subject, description)
}
