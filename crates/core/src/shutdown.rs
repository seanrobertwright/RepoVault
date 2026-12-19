//! Quitting: what is still running, and stopping it before the program ends. The desktop
//! app does this when its window closes, and the web server when it is told to stop.

use std::time::Duration;

use crate::{Database, RunningWork, WorkKind, security::Scans};

/// How long quitting waits for the work to stop and the database to close.
pub const QUIT_TIME_LIMIT: Duration = Duration::from_secs(5);

/// The work of this process, and the database it writes to. Clones share them.
#[derive(Clone)]
pub struct Shutdown {
    database: Database,
    scans: Scans,
}

impl Shutdown {
    pub fn new(database: Database, scans: Scans) -> Self {
        Self { database, scans }
    }

    /// The syncs, scans and Scout replies that are running, oldest first.
    pub fn running(&self) -> Vec<RunningWork> {
        let scans = self.scans.running().into_iter().map(|scan| RunningWork {
            id: scan.report_id,
            kind: WorkKind::Scan {
                repo: scan.repo_name,
            },
            started_at: scan.started_at,
        });
        let mut running: Vec<RunningWork> = self
            .database
            .running_work()
            .into_iter()
            .chain(scans)
            .collect();
        running.sort_by(|a, b| (a.started_at, &a.id).cmp(&(b.started_at, &b.id)));
        running
    }

    /// Stops new work from starting. Work that runs goes on until [`Shutdown::run`].
    pub fn stop_new_work(&self) {
        self.database.work().close();
    }

    /// Stops new work from starting, cancels the work that runs and records that it was
    /// cancelled, and closes the database. Cancelling a task drops it, and with it any
    /// program it started. Gives up after `limit`, so that work that won't stop can't keep
    /// the program running. Returns whether everything stopped in time.
    pub async fn run(&self, limit: Duration) -> bool {
        let stopped = tokio::time::timeout(limit, async {
            self.stop_new_work();
            if let Err(error) = self.database.cancel_all_work().await {
                tracing::error!(%error, "Couldn't cancel the running work");
            }
            if let Err(error) = self.scans.cancel_all().await {
                tracing::error!(%error, "Couldn't cancel the running scans");
            }
            self.database.close().await;
        })
        .await;
        if stopped.is_err() {
            tracing::error!(
                ?limit,
                "RepoVault quits without waiting longer for its work to stop"
            );
        }
        stopped.is_ok()
    }
}
