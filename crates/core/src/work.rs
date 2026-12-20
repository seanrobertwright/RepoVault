//! Work that runs in the background after the request that started it has its answer,
//! such as a sync. The program can list it and cancel it, for example to ask before it
//! quits while work is running. It can also hear when a sync, a classification or a
//! security scan ends by itself, for example to tell the user.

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

/// What the user started that ended, and how it ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EndedWork {
    /// A sync, with the classification it started, if any.
    Sync(SyncOutcome),
    /// A classification that the user started, not a sync.
    Classify(Outcome),
    /// A security scan.
    Scan(Outcome),
}

/// How a classification or a security scan ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Finished,
    Failed,
}

/// How a sync, with the classification it started, ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SyncOutcome {
    Finished,
    Failed,
    /// The sync finished, but classifying the commits it brought failed.
    FinishedButNotClassified,
}

/// A sync, a classification or a security scan that ended by itself: it finished or
/// failed. Work that was cancelled doesn't end this way. A sync that starts a
/// classification ends once, when the classification does.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct WorkEnded {
    /// The ID of the user it ran for.
    pub user_id: String,
    /// The repo it worked on, as `owner/name`, or the name of what a scan looked at.
    pub repo: String,
    pub work: EndedWork,
    /// When the user started it. For a sync that classified, when the sync started.
    pub started_at: Timestamp,
    pub ended_at: Timestamp,
}

impl WorkEnded {
    /// That `work`, which the user started at `started_at`, ended now.
    pub(crate) fn now(user_id: &str, repo: String, work: EndedWork, started_at: Timestamp) -> Self {
        Self {
            user_id: user_id.to_owned(),
            repo,
            work,
            started_at,
            ended_at: Timestamp::now(),
        }
    }
}

/// What the program does when work ends.
type Listener = Arc<dyn Fn(WorkEnded) + Send + Sync>;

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
    /// Told when work ends.
    listener: Arc<Mutex<Option<Listener>>>,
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

    /// Calls `listener` with each [`WorkEnded`] from now on, instead of the one before.
    pub(crate) fn when_ended(&self, listener: Listener) {
        *self.listener.lock().expect("not poisoned") = Some(listener);
    }

    /// Tells the listener, if there is one, that work ended.
    pub(crate) fn ended(&self, ended: WorkEnded) {
        let listener = self.listener.lock().expect("not poisoned").clone();
        if let Some(listener) = listener {
            listener(ended);
        }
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
