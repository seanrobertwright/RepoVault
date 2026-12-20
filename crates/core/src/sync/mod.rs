//! Syncing a saved repo's history from GitHub: its commits on the default branch, its
//! branches and tags, the pull requests that brought in each commit, and which commits a
//! force push left behind.
//!
//! A sync starts from something the user does and runs in the background, recorded by a
//! `SyncJob` row that its status reads. A unique index lets each repo have only one sync
//! that is queued or running. A sync that a stopped process left running is marked as
//! failed when the database is next opened, so it can be retried.
//!
//! Every query names the user, through the repo, so another user's repo is treated as
//! missing. The one exception is `fail_unfinished_syncs`, which the program runs for every
//! user when it opens the database.

mod run;
mod store;

use std::sync::Arc;

use serde::Serialize;
use specta::Type;

use crate::{
    Ai, Database, Error,
    database::is_unique_violation,
    date::Timestamp,
    github::GitHub,
    new_id,
    work::{RunningWork, Stopped, WorkKind},
};

/// The answer to `POST /api/sync/repo/{owner}/{name}` when the sync started.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SyncStarted {
    pub job_id: String,
}

/// The answer to `POST /api/sync/repo/{owner}/{name}` when the repo is already syncing.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SyncAlreadyRunning {
    pub error: String,
    /// The sync that is queued or running.
    pub existing_job_id: String,
}

/// Where a sync is. A `SyncJob`'s `status` holds every value but `idle`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type, sqlx::Type)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "lowercase")]
pub enum SyncJobStatus {
    /// The repo has never been synced.
    Idle,
    Queued,
    Running,
    Completed,
    Failed,
}

/// What `GET /api/sync/repo/{owner}/{name}/status` sends: the repo's latest sync.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    pub status: SyncJobStatus,
    /// How many commits it has stored.
    pub progress: i32,
    pub total: Option<i32>,
    /// Why it failed, or `Rate limited, resuming at HH:MM` while it waits for GitHub.
    pub last_error: Option<String>,
}

/// What became of a request to sync a repo.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SyncStart {
    /// The sync runs in the background, recorded by this job.
    Started(String),
    /// The repo already has a sync that is queued or running, recorded by this job.
    AlreadyRunning(String),
    /// The user has no repo with this name.
    NoRepo,
}

/// The statuses of a sync that hasn't finished, for `status IN {UNFINISHED}`. The
/// partial unique index in migration `0014_one_sync_per_repo.sql` names the same two.
pub(super) const UNFINISHED: &str = "('queued', 'running')";

/// The ID of the user's repo with a `fullName`, binding the name and then the user.
const REPO_BY_NAME: &str =
    "SELECT id FROM Repo WHERE fullName = ? AND userId = ? ORDER BY rowid LIMIT 1";

/// The `lastError` of a sync that a stopped process left behind.
pub(crate) const ENDED_BY_RESTART: &str = "server restart";
/// The `lastError` of a sync that the program cancelled.
const CANCELLED: &str = "cancelled";

impl Database {
    /// Starts syncing the user's repo `owner/name` from GitHub in the background, unless it
    /// is syncing already.
    /// A sync that brings new commits then classifies them, with `ai`.
    pub async fn start_sync(
        &self,
        github: Arc<GitHub>,
        ai: Ai,
        user_id: &str,
        owner: &str,
        name: &str,
    ) -> Result<SyncStart, Error> {
        let full_name = format!("{owner}/{name}");
        // The index lets only one insert in; the other finds the sync that won.
        let (job_id, repo_id, started_at) = loop {
            let job_id = new_id();
            let started_at = Timestamp::now();
            let inserted = sqlx::query_scalar::<_, String>(sqlx::AssertSqlSafe(format!(
                "INSERT INTO SyncJob (id, repoId, kind, status, progress, startedAt) \
                 SELECT ?, id, 'full', 'queued', 0, ? FROM ({REPO_BY_NAME}) \
                 RETURNING repoId"
            )))
            .bind(&job_id)
            .bind(started_at)
            .bind(&full_name)
            .bind(user_id)
            .fetch_optional(self.pool())
            .await;
            match inserted {
                Ok(Some(repo_id)) => break (job_id, repo_id, started_at),
                Ok(None) => return Ok(SyncStart::NoRepo),
                Err(error) if is_unique_violation(&error) => {
                    if let Some(running) = self.unfinished_sync(user_id, &full_name).await? {
                        return Ok(SyncStart::AlreadyRunning(running));
                    }
                    // It finished in the meantime, so try again.
                }
                Err(error) => return Err(error.into()),
            }
        };

        let job = run::Job {
            id: job_id.clone(),
            user_id: user_id.to_owned(),
            repo_id,
            owner: owner.to_owned(),
            name: name.to_owned(),
            ai,
            started_at,
        };
        let work = RunningWork {
            id: job_id.clone(),
            kind: WorkKind::Sync { repo: full_name },
            started_at,
        };
        self.work()
            .start(work, user_id, run::run(self.clone(), github, job));
        Ok(SyncStart::Started(job_id))
    }

    /// The latest sync of the user's repo `owner/name`, or `None` when they have no such
    /// repo.
    pub async fn sync_status(
        &self,
        user_id: &str,
        owner: &str,
        name: &str,
    ) -> Result<Option<SyncStatus>, Error> {
        let full_name = format!("{owner}/{name}");
        let Some(repo_id): Option<String> = sqlx::query_scalar(REPO_BY_NAME)
            .bind(&full_name)
            .bind(user_id)
            .fetch_optional(self.pool())
            .await?
        else {
            return Ok(None);
        };
        let latest: Option<(SyncJobStatus, i32, Option<i32>, Option<String>)> = sqlx::query_as(
            "SELECT j.status, j.progress, j.total, j.lastError FROM SyncJob j \
             JOIN Repo r ON r.id = j.repoId AND r.userId = ? \
             WHERE j.repoId = ? ORDER BY j.startedAt DESC, j.rowid DESC LIMIT 1",
        )
        .bind(user_id)
        .bind(&repo_id)
        .fetch_optional(self.pool())
        .await?;
        Ok(Some(match latest {
            None => SyncStatus {
                status: SyncJobStatus::Idle,
                progress: 0,
                total: None,
                last_error: None,
            },
            Some((status, progress, total, last_error)) => SyncStatus {
                status,
                progress,
                total,
                last_error,
            },
        }))
    }

    /// The work running in the background, oldest first.
    pub fn running_work(&self) -> Vec<RunningWork> {
        self.work().list()
    }

    /// Stops the background work with this ID, and records that it was cancelled.
    /// Returns whether it was running.
    pub async fn cancel_work(&self, id: &str) -> Result<bool, Error> {
        let Some(Stopped { work, user_id }) = self.work().stop(id) else {
            return Ok(false);
        };
        match &work.kind {
            WorkKind::Sync { .. } => {
                self.end_unfinished_sync(&user_id, &work.id, CANCELLED)
                    .await?;
            }
            WorkKind::Classify { repo } => {
                self.end_cancelled_classification(&user_id, repo).await?;
            }
            // Nothing records a reply until it is done, so it leaves nothing behind.
            WorkKind::Reply { .. } => {}
        }
        tracing::info!(id, kind = ?work.kind, "Cancelled background work");
        Ok(true)
    }

    /// Stops all the background work, and records that it was cancelled.
    pub async fn cancel_all_work(&self) -> Result<(), Error> {
        for work in self.running_work() {
            self.cancel_work(&work.id).await?;
        }
        Ok(())
    }

    /// Marks every sync that is queued or running as failed. Only a process that stopped
    /// can have left one, because the data folder's lock lets one process at a time open
    /// the database, and this runs before any sync starts. It names no user because it
    /// is done for all of them, not on anyone's behalf. Returns how many there were.
    pub(crate) async fn fail_unfinished_syncs(&self) -> Result<u64, Error> {
        let result = sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE SyncJob SET status = 'failed', lastError = ?, completedAt = ? \
             WHERE status IN {UNFINISHED}"
        )))
        .bind(ENDED_BY_RESTART)
        .bind(Timestamp::now())
        .execute(self.pool())
        .await?;
        Ok(result.rows_affected())
    }

    /// The ID of the user's sync of `full_name` that is queued or running.
    async fn unfinished_sync(
        &self,
        user_id: &str,
        full_name: &str,
    ) -> Result<Option<String>, Error> {
        Ok(sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT id FROM SyncJob WHERE repoId = ({REPO_BY_NAME}) AND status IN {UNFINISHED} \
             ORDER BY startedAt DESC LIMIT 1"
        )))
        .bind(full_name)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?)
    }

    /// Marks the user's sync as failed with `error`, unless it has finished.
    async fn end_unfinished_sync(
        &self,
        user_id: &str,
        job_id: &str,
        error: &str,
    ) -> Result<(), Error> {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE SyncJob SET status = 'failed', lastError = ?, completedAt = ? \
             WHERE id = ? AND status IN {UNFINISHED} \
             AND repoId IN (SELECT id FROM Repo WHERE userId = ?)"
        )))
        .bind(error)
        .bind(Timestamp::now())
        .bind(job_id)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }
}
