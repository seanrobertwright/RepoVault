//! How many runs of a program may go at once. A request waits its turn, and chat goes
//! before background work. One that waits too long gets nothing, and fails as `Busy`.

use std::{
    collections::VecDeque,
    sync::{Arc, Mutex},
    time::Duration,
};

use tokio::sync::oneshot;

/// Who is asking: someone in a chat, who goes first, or work in the background.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Priority {
    Chat,
    Background,
}

/// The slots of one program.
#[derive(Debug)]
pub(super) struct Slots {
    limit: usize,
    state: Mutex<State>,
}

#[derive(Debug, Default)]
struct State {
    running: usize,
    /// Each waiting request is told when a slot is handed to it.
    chat: VecDeque<oneshot::Sender<()>>,
    background: VecDeque<oneshot::Sender<()>>,
}

/// A slot in use. Dropping it hands the slot to the next request in line.
#[derive(Debug)]
pub(super) struct Permit(Arc<Slots>);

impl Slots {
    pub fn new(limit: usize) -> Arc<Self> {
        Arc::new(Self {
            limit: limit.max(1),
            state: Mutex::default(),
        })
    }

    /// A slot, after waiting at most `wait` in line. `None` when the wait ran out.
    pub async fn take(self: &Arc<Self>, priority: Priority, wait: Duration) -> Option<Permit> {
        let mut receiver = {
            let mut state = self.state.lock().expect("the slots aren't poisoned");
            let ahead = match priority {
                Priority::Chat => state.chat.len(),
                Priority::Background => state.chat.len() + state.background.len(),
            };
            if state.running < self.limit && ahead == 0 {
                state.running += 1;
                return Some(Permit(self.clone()));
            }
            let (sender, receiver) = oneshot::channel();
            match priority {
                Priority::Chat => state.chat.push_back(sender),
                Priority::Background => state.background.push_back(sender),
            }
            receiver
        };
        match tokio::time::timeout(wait, &mut receiver).await {
            Ok(Ok(())) => Some(Permit(self.clone())),
            _ => {
                // A slot handed over just as the wait ran out is used rather than lost.
                receiver.close();
                receiver.try_recv().ok().map(|()| Permit(self.clone()))
            }
        }
    }

    fn give_back(&self) {
        let mut state = self.state.lock().expect("the slots aren't poisoned");
        while let Some(next) = state
            .chat
            .pop_front()
            .or_else(|| state.background.pop_front())
        {
            // It fails for a request that stopped waiting, so the next one gets the slot.
            if next.send(()).is_ok() {
                return;
            }
        }
        state.running -= 1;
    }
}

impl Drop for Permit {
    fn drop(&mut self) {
        self.0.give_back();
    }
}
