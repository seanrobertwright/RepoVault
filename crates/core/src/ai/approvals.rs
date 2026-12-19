//! What the user allows Scout to do in a chat. A tool that changes data waits for the
//! user's answer before it runs. Each answer covers the one call it was asked for: once
//! answered, the approval is gone, and the next call asks again.
//!
//! Approvals live only in this process, beside the answer that waits for them, because
//! nothing else can use one: when the answer stops, as when the chat closes or is
//! cancelled, its approval goes with it and counts as a denial.

use std::{
    collections::HashMap,
    sync::{Arc, Mutex, PoisonError},
};

use tokio::sync::oneshot;

use crate::new_id;

/// The approvals that answers wait for now, by ID.
#[derive(Debug, Default)]
pub(crate) struct Approvals(Mutex<HashMap<String, Waiting>>);

#[derive(Debug)]
struct Waiting {
    user_id: String,
    chat_id: String,
    answer: oneshot::Sender<bool>,
}

impl Approvals {
    fn waiting(&self) -> std::sync::MutexGuard<'_, HashMap<String, Waiting>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Asks the user, in their chat, whether one call may run.
    pub fn ask(self: &Arc<Self>, user_id: &str, chat_id: &str) -> Pending {
        let id = new_id();
        let (answer, receiver) = oneshot::channel();
        self.waiting().insert(
            id.clone(),
            Waiting {
                user_id: user_id.to_owned(),
                chat_id: chat_id.to_owned(),
                answer,
            },
        );
        Pending {
            id,
            approvals: self.clone(),
            receiver,
        }
    }

    /// Gives the user's answer to the approval with this ID in their chat. Returns
    /// `false`, and changes nothing, when no answer waits for it there: it was answered
    /// already, its answer stopped, or it is another user's or another chat's.
    pub fn answer(&self, user_id: &str, chat_id: &str, id: &str, allow: bool) -> bool {
        let mut waiting = self.waiting();
        let ours = waiting
            .get(id)
            .is_some_and(|found| found.user_id == user_id && found.chat_id == chat_id);
        if !ours {
            return false;
        }
        let found = waiting.remove(id).expect("it was just found");
        drop(waiting);
        found.answer.send(allow).is_ok()
    }
}

/// An approval that an answer waits for. Dropping it, as when the answer stops, takes it
/// back, which denies it.
#[derive(Debug)]
pub(crate) struct Pending {
    id: String,
    approvals: Arc<Approvals>,
    receiver: oneshot::Receiver<bool>,
}

impl Pending {
    pub fn id(&self) -> &str {
        &self.id
    }

    /// Waits for the user's answer: `true` to allow the call.
    pub async fn allowed(mut self) -> bool {
        (&mut self.receiver).await.unwrap_or(false)
    }
}

impl Drop for Pending {
    fn drop(&mut self) {
        self.approvals.waiting().remove(&self.id);
    }
}
