//! Work that runs in the background after the request that started it has its answer,
//! such as a sync. The program can list it and cancel it, for example to ask before it
//! quits while work is running.

use std::{
    collections::HashMap,
    future::Future,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

use serde::Serialize;
use specta::Type;
use tokio::task::AbortHandle;

use crate::date::Timestamp;

/// What kind of work runs, and what it works on.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum WorkKind {
    /// A sync of the repo, as `owner/name`.
    Sync { repo: String },
    /// Classifying the commits of the repo, as `owner/name`.
    Classify { repo: String },
    /// Scout answering in the chat with this ID.
    Reply { chat_id: String },
}

/// A piece of work that is running.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunningWork {
    /// The ID of the row that records it, such as the sync's job.
    pub id: String,
    #[serde(flatten)]
    pub kind: WorkKind,
    pub started_at: Timestamp,
}

struct Entry {
    work: RunningWork,
    /// The ID of the user it runs for.
    user_id: String,
    task: AbortHandle,
}

/// Work that was stopped, and the ID of the user it ran for.
pub(crate) struct Stopped {
    pub(crate) work: RunningWork,
    pub(crate) user_id: String,
}

/// The work running in this process.
#[derive(Clone, Default)]
pub(crate) struct Work {
    running: Arc<Mutex<HashMap<String, Entry>>>,
    /// Set when the program quits. No work starts after that.
    closed: Arc<AtomicBool>,
}

impl std::fmt::Debug for Work {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Work")
            .field("running", &self.list())
            .finish()
    }
}

impl Work {
    /// Runs `task` in the background as `work` for the user, until it ends or is
    /// cancelled. Once the program quits, the task is dropped without running.
    pub(crate) fn start<F>(&self, work: RunningWork, user_id: &str, task: F)
    where
        F: Future<Output = ()> + Send + 'static,
    {
        let id = work.id.clone();
        let running = self.running.clone();
        // Holding the lock until the task is listed means that it can't end first, and
        // that closing can't miss it.
        let mut list = self.running.lock().expect("not poisoned");
        if self.is_closed() {
            tracing::info!(id, kind = ?work.kind, "Didn't start work, because RepoVault is quitting");
            return;
        }
        let handle = tokio::spawn(async move {
            task.await;
            running.lock().expect("not poisoned").remove(&id);
        });
        list.insert(
            work.id.clone(),
            Entry {
                work,
                user_id: user_id.to_owned(),
                task: handle.abort_handle(),
            },
        );
    }

    /// Stops any more work from starting.
    pub(crate) fn close(&self) {
        let _list = self.running.lock().expect("not poisoned");
        self.closed.store(true, Ordering::SeqCst);
    }

    /// Whether the program is quitting, so that no work may start.
    pub(crate) fn is_closed(&self) -> bool {
        self.closed.load(Ordering::SeqCst)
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
    pub(crate) fn stop(&self, id: &str) -> Option<Stopped> {
        let entry = self.running.lock().expect("not poisoned").remove(id)?;
        entry.task.abort();
        Some(Stopped {
            work: entry.work,
            user_id: entry.user_id,
        })
    }
}
