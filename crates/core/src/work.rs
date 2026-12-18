//! Work that runs in the background after the request that started it has its answer,
//! such as a sync. The program can list it and cancel it, for example to ask before it
//! quits while work is running.

use std::{
    collections::HashMap,
    future::Future,
    sync::{Arc, Mutex},
};

use serde::Serialize;
use specta::Type;
use tokio::task::AbortHandle;

use crate::date::Timestamp;

/// What kind of work runs.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum WorkKind {
    Sync,
}

/// A piece of work that is running.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunningWork {
    /// The ID of the row that records it, such as the sync's job.
    pub id: String,
    pub kind: WorkKind,
    /// The repo it is for, as `owner/name`.
    pub repo: String,
    pub started_at: Timestamp,
}

struct Entry {
    work: RunningWork,
    task: AbortHandle,
}

/// The work running in this process.
#[derive(Clone, Default)]
pub(crate) struct Work {
    running: Arc<Mutex<HashMap<String, Entry>>>,
}

impl std::fmt::Debug for Work {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Work")
            .field("running", &self.list())
            .finish()
    }
}

impl Work {
    /// Runs `task` in the background as `work`, until it ends or is cancelled.
    pub(crate) fn start<F>(&self, work: RunningWork, task: F)
    where
        F: Future<Output = ()> + Send + 'static,
    {
        let id = work.id.clone();
        let running = self.running.clone();
        // Holding the lock until the task is listed means that it can't end first.
        let mut list = self.running.lock().expect("not poisoned");
        let handle = tokio::spawn(async move {
            task.await;
            running.lock().expect("not poisoned").remove(&id);
        });
        list.insert(
            work.id.clone(),
            Entry {
                work,
                task: handle.abort_handle(),
            },
        );
    }

    /// The work that is running, oldest first.
    pub(crate) fn list(&self) -> Vec<RunningWork> {
        let mut list: Vec<RunningWork> = self
            .running
            .lock()
            .expect("not poisoned")
            .values()
            .map(|entry| entry.work.clone())
            .collect();
        list.sort_by(|a, b| (a.started_at, &a.id).cmp(&(b.started_at, &b.id)));
        list
    }

    /// Stops the work with this ID. Returns what it was, or `None` if it wasn't running.
    pub(crate) fn stop(&self, id: &str) -> Option<RunningWork> {
        let entry = self.running.lock().expect("not poisoned").remove(id)?;
        entry.task.abort();
        Some(entry.work)
    }
}
