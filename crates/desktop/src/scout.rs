//! Scout's answers, which reach the window through a Tauri `Channel` instead of the web's
//! server-sent events. Cancelling, loading another page in the window or closing the
//! window stops the answer and the request to the provider.

use std::{
    collections::HashMap,
    sync::{Arc, Mutex, PoisonError},
};

use repovault_core::{ChatEvent, ScoutQuestion};
use repovault_server::{SESSION_COOKIE, ScoutReplies, api::ErrorBody};
use tauri::{AppHandle, Manager, Runtime, State, Webview, ipc::Channel};
use tokio::sync::oneshot;

use crate::links::app_url;

/// Reads the session cookie that a webview's pages send to the app.
pub trait SessionCookie: Send + Sync + 'static {
    /// The cookie's value in the webview with this label, or `None` without one.
    fn read(&self, webview: &str) -> Option<String>;
}

/// The cookies that WebView2 keeps for the app's pages.
pub struct WebviewCookies<R: Runtime>(pub AppHandle<R>);

impl<R: Runtime> SessionCookie for WebviewCookies<R> {
    fn read(&self, webview: &str) -> Option<String> {
        let cookies = match self
            .0
            .get_webview_window(webview)?
            .cookies_for_url(app_url())
        {
            Ok(cookies) => cookies,
            Err(error) => {
                tracing::error!(%error, "The window's cookies can't be read");
                return None;
            }
        };
        cookies
            .iter()
            .find(|cookie| cookie.name() == SESSION_COOKIE)
            .map(|cookie| cookie.value().to_owned())
    }
}

/// Scout's answers in the app, and the ones that are streaming, so that they can be
/// stopped.
pub struct Scout {
    replies: ScoutReplies,
    cookie: Arc<dyn SessionCookie>,
    /// What stops each streaming answer, by its webview and its channel. Dropping it stops
    /// the answer.
    streaming: Mutex<HashMap<(String, u32), oneshot::Sender<()>>>,
}

impl Scout {
    pub fn new(replies: ScoutReplies, cookie: Arc<dyn SessionCookie>) -> Self {
        Self {
            replies,
            cookie,
            streaming: Mutex::default(),
        }
    }

    fn streaming(&self) -> std::sync::MutexGuard<'_, HashMap<(String, u32), oneshot::Sender<()>>> {
        self.streaming
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    /// Stops every answer that streams to the webview, because its page went away.
    pub fn stop_all(&self, webview: &str) {
        self.streaming().retain(|(label, _), _| label != webview);
    }
}

/// Saves the user's question in their chat and sends Scout's answer through `events`, in
/// the order the web sends it, until the last event. Resolves once the answer has ended or
/// was stopped. Like the web, it checks the session first, and an answer that can't start
/// is refused with the web's message.
#[tauri::command]
pub async fn stream_scout_reply<R: Runtime>(
    webview: Webview<R>,
    scout: State<'_, Scout>,
    chat_id: String,
    question: ScoutQuestion,
    events: Channel<ChatEvent>,
) -> Result<(), ErrorBody> {
    let key = (webview.label().to_owned(), events.id());
    let (stop, mut stopped) = oneshot::channel();
    // Before starting, so that cancelling while it starts stops it too.
    scout.streaming().insert(key.clone(), stop);
    let streamed = async {
        let session = scout.cookie.read(webview.label());
        let started = tokio::select! {
            started = scout.replies.start(session.as_deref(), &chat_id, &question) => started,
            _ = &mut stopped => return Ok(()),
        };
        let mut answer = started.map_err(|refusal| refusal.body)?;
        loop {
            let event = tokio::select! {
                event = answer.next() => event,
                _ = &mut stopped => break,
            };
            let Some(event) = event else { break };
            if let Err(error) = events.send(event) {
                tracing::warn!(%error, "An answer couldn't reach the window");
                break;
            }
        }
        // Dropping the answer stops it and the request to the provider.
        Ok(())
    };
    let result = streamed.await;
    scout.streaming().remove(&key);
    result
}

/// Stops the answer streaming through the channel with the ID `reply`. Does nothing when
/// it has ended.
#[tauri::command]
pub fn cancel_scout_reply<R: Runtime>(webview: Webview<R>, scout: State<'_, Scout>, reply: u32) {
    scout
        .streaming()
        .remove(&(webview.label().to_owned(), reply));
}

/// Gives the user's answer to an approval that Scout's answer in their chat waits for:
/// `allow` lets the one action it asked about run, and anything else denies it. Like the
/// web, it checks the session first. Refused when nothing in that chat of theirs waits for
/// the approval, as when it was answered already or the answer stopped.
#[tauri::command]
pub async fn answer_scout_approval<R: Runtime>(
    webview: Webview<R>,
    scout: State<'_, Scout>,
    chat_id: String,
    approval: String,
    allow: bool,
) -> Result<(), ErrorBody> {
    let session = scout.cookie.read(webview.label());
    scout
        .replies
        .answer_approval(session.as_deref(), &chat_id, &approval, allow)
        .await
        .map_err(|refusal| refusal.body)
}

/// Stops the answers of a webview whose page goes away.
pub fn page_gone<R: Runtime, M: Manager<R>>(app: &M, webview: &str) {
    if let Some(scout) = app.try_state::<Scout>() {
        scout.stop_all(webview);
    }
}
