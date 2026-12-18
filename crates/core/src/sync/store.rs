//! What a sync writes. Every statement names the user through the repo, so a job can
//! only ever write to its own user's repo.

use std::collections::{HashMap, HashSet, VecDeque};

use super::{UNFINISHED, run::Job};
use crate::{Database, Error, date::Timestamp, new_id};

/// The repo, if it is the user's: `WHERE` clauses and `INSERT ... SELECT`s use it.
const OWN_REPO: &str = "SELECT id FROM Repo WHERE id = ? AND userId = ?";

/// How many SHAs go in one `IN (...)`, well under SQLite's limit on parameters.
const SHAS_AT_ONCE: usize = 500;

pub(super) struct NewCommit {
    pub(super) sha: String,
    pub(super) author_name: String,
    pub(super) author_email: String,
    pub(super) author_login: Option<String>,
    pub(super) authored_at: Timestamp,
    pub(super) committer_name: String,
    pub(super) committer_email: String,
    pub(super) committed_at: Timestamp,
    /// The first line of the message.
    pub(super) subject: String,
    pub(super) message: String,
    pub(super) additions: Option<i32>,
    pub(super) deletions: Option<i32>,
    pub(super) changed_files: Option<i32>,
}

/// A commit's parent, in Git's order of parents.
pub(super) struct ParentLink {
    pub(super) child_sha: String,
    pub(super) parent_sha: String,
    pub(super) parent_index: i32,
}

pub(super) struct NewBranch {
    pub(super) name: String,
    pub(super) head_sha: String,
    pub(super) is_protected: bool,
    pub(super) is_default: bool,
}

pub(super) struct NewTag {
    pub(super) name: String,
    pub(super) target_sha: String,
}

pub(super) struct NewPullRequest {
    pub(super) number: i32,
    pub(super) title: String,
    /// `open`, `closed` or `merged`.
    pub(super) state: String,
    pub(super) author_login: Option<String>,
    pub(super) base_branch: String,
    pub(super) head_branch: String,
    pub(super) merge_commit_sha: Option<String>,
    pub(super) url: String,
    pub(super) created_at: Timestamp,
    pub(super) updated_at: Timestamp,
    pub(super) closed_at: Option<Timestamp>,
    pub(super) merged_at: Option<Timestamp>,
}

impl Database {
    pub(super) async fn mark_sync_running(&self, job: &Job) -> Result<(), Error> {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE SyncJob SET status = 'running' \
             WHERE id = ? AND status = 'queued' AND repoId IN ({OWN_REPO})"
        )))
        .bind(&job.id)
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// Records that the sync ended: completed without `error`, or failed with it.
    pub(super) async fn finish_sync(&self, job: &Job, error: Option<&str>) -> Result<(), Error> {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE SyncJob SET status = ?, lastError = ?, completedAt = ? \
             WHERE id = ? AND status IN {UNFINISHED} AND repoId IN ({OWN_REPO})"
        )))
        .bind(if error.is_some() {
            "failed"
        } else {
            "completed"
        })
        .bind(error)
        .bind(Timestamp::now())
        .bind(&job.id)
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// Says why the sync is waiting, while it waits.
    pub(super) async fn pause_sync(&self, job: &Job, why: &str) -> Result<(), Error> {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE SyncJob SET lastError = ? \
             WHERE id = ? AND status = 'running' AND repoId IN ({OWN_REPO})"
        )))
        .bind(why)
        .bind(&job.id)
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    pub(super) async fn resume_sync(&self, job: &Job) -> Result<(), Error> {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE SyncJob SET lastError = NULL \
             WHERE id = ? AND status = 'running' AND repoId IN ({OWN_REPO})"
        )))
        .bind(&job.id)
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// The tip of the default branch at the last sync, and when that sync was.
    pub(super) async fn last_sync(
        &self,
        job: &Job,
    ) -> Result<Option<(Option<String>, Option<Timestamp>)>, Error> {
        Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT lastSyncedTipSha, lastIncrementalAt FROM SyncState \
             WHERE repoId IN ({OWN_REPO})"
        )))
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .fetch_optional(self.pool())
        .await?)
    }

    /// Stores the commits that the repo doesn't have yet, and counts them all as progress.
    pub(super) async fn store_commits(
        &self,
        job: &Job,
        commits: &[NewCommit],
    ) -> Result<(), Error> {
        let first_seen = Timestamp::now();
        let mut transaction = self.pool().begin().await?;
        for commit in commits {
            sqlx::query(sqlx::AssertSqlSafe(format!(
                "INSERT OR IGNORE INTO \"Commit\" (sha, repoId, authorName, authorEmail, \
                     authorLogin, authoredAt, committerName, committerEmail, committedAt, \
                     message, messageFull, additions, deletions, changedFiles, unreachable, \
                     firstSeenAt) \
                 SELECT ?, id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ? FROM ({OWN_REPO})"
            )))
            .bind(&commit.sha)
            .bind(&commit.author_name)
            .bind(&commit.author_email)
            .bind(&commit.author_login)
            .bind(commit.authored_at)
            .bind(&commit.committer_name)
            .bind(&commit.committer_email)
            .bind(commit.committed_at)
            .bind(&commit.subject)
            .bind(&commit.message)
            .bind(commit.additions)
            .bind(commit.deletions)
            .bind(commit.changed_files)
            .bind(first_seen)
            .bind(&job.repo_id)
            .bind(&job.user_id)
            .execute(&mut *transaction)
            .await?;
        }
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE SyncJob SET progress = progress + ? WHERE id = ? AND repoId IN ({OWN_REPO})"
        )))
        .bind(i32::try_from(commits.len()).unwrap_or(i32::MAX))
        .bind(&job.id)
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(())
    }

    /// Links commits to their parents. A parent that the repo has no commit for, because
    /// it is older than the history that was asked for, is left out.
    pub(super) async fn link_parents(&self, job: &Job, links: &[ParentLink]) -> Result<(), Error> {
        let mut transaction = self.pool().begin().await?;
        for link in links {
            sqlx::query(sqlx::AssertSqlSafe(format!(
                "INSERT OR IGNORE INTO CommitParent (repoId, childSha, parentSha, parentIndex) \
                 SELECT c.repoId, ?, c.sha, ? FROM \"Commit\" c \
                 WHERE c.repoId IN ({OWN_REPO}) AND c.sha = ?"
            )))
            .bind(&link.child_sha)
            .bind(link.parent_index)
            .bind(&job.repo_id)
            .bind(&job.user_id)
            .bind(&link.parent_sha)
            .execute(&mut *transaction)
            .await?;
        }
        transaction.commit().await?;
        Ok(())
    }

    /// Replaces the repo's branches with these, because their heads move.
    pub(super) async fn replace_branches(
        &self,
        job: &Job,
        branches: &[NewBranch],
    ) -> Result<(), Error> {
        let now = Timestamp::now();
        let mut transaction = self.pool().begin().await?;
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "DELETE FROM Branch WHERE repoId IN ({OWN_REPO})"
        )))
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(&mut *transaction)
        .await?;
        for branch in branches {
            sqlx::query(sqlx::AssertSqlSafe(format!(
                "INSERT INTO Branch (id, repoId, name, headSha, isDefault, isProtected, updatedAt) \
                 SELECT ?, id, ?, ?, ?, ?, ? FROM ({OWN_REPO})"
            )))
            .bind(new_id())
            .bind(&branch.name)
            .bind(&branch.head_sha)
            .bind(branch.is_default)
            .bind(branch.is_protected)
            .bind(now)
            .bind(&job.repo_id)
            .bind(&job.user_id)
            .execute(&mut *transaction)
            .await?;
        }
        transaction.commit().await?;
        Ok(())
    }

    /// Replaces the repo's tags with these, because a tag can be moved.
    pub(super) async fn replace_tags(&self, job: &Job, tags: &[NewTag]) -> Result<(), Error> {
        let mut transaction = self.pool().begin().await?;
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "DELETE FROM GitTag WHERE repoId IN ({OWN_REPO})"
        )))
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(&mut *transaction)
        .await?;
        for tag in tags {
            sqlx::query(sqlx::AssertSqlSafe(format!(
                "INSERT INTO GitTag (id, repoId, name, targetSha) SELECT ?, id, ?, ? FROM ({OWN_REPO})"
            )))
            .bind(new_id())
            .bind(&tag.name)
            .bind(&tag.target_sha)
            .bind(&job.repo_id)
            .bind(&job.user_id)
            .execute(&mut *transaction)
            .await?;
        }
        transaction.commit().await?;
        Ok(())
    }

    /// Stores the pull request that brought in the commit, or updates it, and links them.
    pub(super) async fn store_pull_request(
        &self,
        job: &Job,
        sha: &str,
        pull: &NewPullRequest,
    ) -> Result<(), Error> {
        let mut transaction = self.pool().begin().await?;
        let id: Option<String> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "INSERT INTO PullRequest (id, repoId, number, title, state, authorLogin, baseBranch, \
                 headBranch, headSha, mergeCommitSha, url, createdAt, updatedAt, closedAt, mergedAt) \
             SELECT ?, id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM ({OWN_REPO}) WHERE true \
             ON CONFLICT (repoId, number) DO UPDATE SET title = excluded.title, \
                 state = excluded.state, authorLogin = excluded.authorLogin, \
                 baseBranch = excluded.baseBranch, headBranch = excluded.headBranch, \
                 mergeCommitSha = excluded.mergeCommitSha, url = excluded.url, \
                 updatedAt = excluded.updatedAt, closedAt = excluded.closedAt, \
                 mergedAt = excluded.mergedAt \
             RETURNING id"
        )))
        .bind(new_id())
        .bind(pull.number)
        .bind(&pull.title)
        .bind(&pull.state)
        .bind(&pull.author_login)
        .bind(&pull.base_branch)
        .bind(&pull.head_branch)
        .bind(sha)
        .bind(&pull.merge_commit_sha)
        .bind(&pull.url)
        .bind(pull.created_at)
        .bind(pull.updated_at)
        .bind(pull.closed_at)
        .bind(pull.merged_at)
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .fetch_optional(&mut *transaction)
        .await?;
        if let Some(id) = id {
            sqlx::query(sqlx::AssertSqlSafe(format!(
                "INSERT INTO PullRequestCommit (prId, repoId, commitSha) \
                 SELECT ?, id, ? FROM ({OWN_REPO}) WHERE true \
                 ON CONFLICT (prId, commitSha) DO NOTHING"
            )))
            .bind(id)
            .bind(sha)
            .bind(&job.repo_id)
            .bind(&job.user_id)
            .execute(&mut *transaction)
            .await?;
        }
        transaction.commit().await?;
        Ok(())
    }

    /// After a push moved the default branch from `old_tip` to `new_tip`: marks the
    /// commits that only the old tip reached as unreachable, and those the new tip
    /// reaches as reachable again.
    pub(super) async fn mark_reachable(
        &self,
        job: &Job,
        old_tip: &str,
        new_tip: &str,
    ) -> Result<(), Error> {
        let mut transaction = self.pool().begin().await?;
        let links: Vec<(String, String)> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT childSha, parentSha FROM CommitParent WHERE repoId IN ({OWN_REPO})"
        )))
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .fetch_all(&mut *transaction)
        .await?;
        let mut parents: HashMap<&str, Vec<&str>> = HashMap::new();
        for (child, parent) in &links {
            parents.entry(child).or_default().push(parent);
        }
        let from_new = ancestors(&parents, new_tip);
        let from_old = ancestors(&parents, old_tip);
        let left_behind: Vec<&str> = from_old.difference(&from_new).copied().collect();
        let reached: Vec<&str> = from_new.into_iter().collect();
        for (shas, unreachable) in [(left_behind, true), (reached, false)] {
            for chunk in shas.chunks(SHAS_AT_ONCE) {
                let marks = vec!["?"; chunk.len()].join(", ");
                let mut query = sqlx::query(sqlx::AssertSqlSafe(format!(
                    "UPDATE \"Commit\" SET unreachable = ? \
                     WHERE repoId IN ({OWN_REPO}) AND unreachable <> ? AND sha IN ({marks})"
                )))
                .bind(unreachable)
                .bind(&job.repo_id)
                .bind(&job.user_id)
                .bind(unreachable);
                for sha in chunk {
                    query = query.bind(*sha);
                }
                query.execute(&mut *transaction).await?;
            }
        }
        transaction.commit().await?;
        Ok(())
    }

    /// Records the sync: the tip it saw, about how many commits the default branch has,
    /// and how many branches there are.
    pub(super) async fn save_sync_state(
        &self,
        job: &Job,
        tip: Option<&str>,
        commit_count: i32,
        branches: usize,
    ) -> Result<(), Error> {
        let now = Timestamp::now();
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "INSERT INTO SyncState (repoId, lastSyncedTipSha, lastIncrementalAt, lastFullSyncAt, \
                 commitCountHint, totalBranches) \
             SELECT id, ?, ?, ?, ?, ? FROM ({OWN_REPO}) WHERE true \
             ON CONFLICT (repoId) DO UPDATE SET lastSyncedTipSha = excluded.lastSyncedTipSha, \
                 lastIncrementalAt = excluded.lastIncrementalAt, \
                 lastFullSyncAt = excluded.lastFullSyncAt, \
                 commitCountHint = excluded.commitCountHint, \
                 totalBranches = excluded.totalBranches"
        )))
        .bind(tip)
        .bind(now)
        .bind(now)
        .bind(commit_count)
        .bind(i32::try_from(branches).unwrap_or(i32::MAX))
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }
}

/// The commit and every commit it reaches through its parents.
fn ancestors<'a>(parents: &HashMap<&str, Vec<&'a str>>, tip: &'a str) -> HashSet<&'a str> {
    let mut seen = HashSet::from([tip]);
    let mut queue = VecDeque::from([tip]);
    while let Some(sha) = queue.pop_front() {
        for parent in parents.get(sha).into_iter().flatten() {
            if seen.insert(parent) {
                queue.push_back(parent);
            }
        }
    }
    seen
}
