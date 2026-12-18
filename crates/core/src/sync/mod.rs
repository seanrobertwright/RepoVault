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
//! missing.

mod run;
mod store;

use std::sync::Arc;

use serde::Serialize;
use specta::Type;

use crate::{
    Database, Error,
    database::is_unique_violation,
    date::Timestamp,
    github::GitHub,
    new_id,
    work::{RunningWork, WorkKind},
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

/// Where a sync is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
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

/// The `lastError` of a sync that a stopped process left behind.
pub(crate) const ENDED_BY_RESTART: &str = "server restart";
/// The `lastError` of a sync that the program cancelled.
const CANCELLED: &str = "cancelled";

impl Database {
    /// Starts syncing the user's repo `owner/name` from GitHub in the background, unless it
    /// is syncing already.
    pub async fn start_sync(
        &self,
        github: Arc<GitHub>,
        user_id: &str,
        owner: &str,
        name: &str,
    ) -> Result<SyncStart, Error> {
        let full_name = format!("{owner}/{name}");
        // The index lets only one insert in; the other finds the sync that won.
        let (job_id, repo_id, started_at) = loop {
            let job_id = new_id();
            let started_at = Timestamp::now();
            let inserted = sqlx::query_scalar::<_, String>(
                "INSERT INTO SyncJob (id, repoId, kind, status, progress, startedAt) \
                 SELECT ?, r.id, 'full', 'queued', 0, ? FROM Repo r \
                 WHERE r.fullName = ? AND r.userId = ? ORDER BY r.rowid LIMIT 1 \
                 RETURNING repoId",
            )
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
        };
        let work = RunningWork {
            id: job_id.clone(),
            kind: WorkKind::Sync,
            repo: full_name,
            started_at,
        };
        self.work().start(work, run::run(self.clone(), github, job));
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
        let Some(repo_id): Option<String> = sqlx::query_scalar(
            "SELECT id FROM Repo WHERE fullName = ? AND userId = ? ORDER BY rowid LIMIT 1",
        )
        .bind(&full_name)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?
        else {
            return Ok(None);
        };
        let latest: Option<(String, i32, Option<i32>, Option<String>)> = sqlx::query_as(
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
                status: match status.as_str() {
                    "queued" => SyncJobStatus::Queued,
                    "running" => SyncJobStatus::Running,
                    "completed" => SyncJobStatus::Completed,
                    _ => SyncJobStatus::Failed,
                },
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
        let Some(work) = self.work().stop(id) else {
            return Ok(false);
        };
        match work.kind {
            WorkKind::Sync => self.end_unfinished_sync(&work.id, CANCELLED).await?,
        }
        tracing::info!(id, repo = work.repo, "Cancelled background work");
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
    /// the database, and this runs before any sync starts. Returns how many there were.
    pub(crate) async fn fail_unfinished_syncs(&self) -> Result<u64, Error> {
        let result = sqlx::query(
            "UPDATE SyncJob SET status = 'failed', lastError = ?, completedAt = ? \
             WHERE status IN ('queued', 'running')",
        )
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
        Ok(sqlx::query_scalar(
            "SELECT j.id FROM SyncJob j JOIN Repo r ON r.id = j.repoId \
             WHERE r.fullName = ? AND r.userId = ? AND j.status IN ('queued', 'running') \
             ORDER BY j.startedAt DESC LIMIT 1",
        )
        .bind(full_name)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?)
    }

    /// Marks the sync as failed with `error`, unless it has finished.
    async fn end_unfinished_sync(&self, job_id: &str, error: &str) -> Result<(), Error> {
        sqlx::query(
            "UPDATE SyncJob SET status = 'failed', lastError = ?, completedAt = ? \
             WHERE id = ? AND status IN ('queued', 'running')",
        )
        .bind(error)
        .bind(Timestamp::now())
        .bind(job_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }
}
