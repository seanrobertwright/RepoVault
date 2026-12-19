//! Windows notifications. When a sync, a classification or a security scan that took a
//! while ends while the user is in another window, the app tells them which repo it was
//! and how it ended. It never shows commit messages, findings or chat. Clicking one
//! brings the window to the front. Each user can turn them off.
//!
//! The app sends them itself, so the UI needs no permission for them.

use std::{sync::Arc, time::Duration};

use repovault_core::{Database, EndedWork, Outcome, WorkEnded};
use tauri::{AppHandle, Runtime};

use crate::window;

/// How long work must take to be told about when it ends.
pub const LONG_WORK: Duration = Duration::from_secs(30);

/// What the user sees of the window when work ends.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WindowState {
    pub focused: bool,
    pub minimised: bool,
}

/// What a notification says.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Notice {
    /// The repo.
    pub title: String,
    /// How the work ended.
    pub body: String,
}

/// What tells the user about a notice, such as Windows.
pub trait Notifier: Send + Sync + 'static {
    /// Shows `notice`. Clicking it calls `clicked`, if the notifier can tell.
    fn show(&self, notice: Notice, clicked: Box<dyn Fn() + Send + Sync>);
}

/// What to tell the user about work that ended, if anything: only about work that took
/// `long_work` or more, and only while the window is minimised or not in focus.
pub fn notice(ended: &WorkEnded, window: WindowState, long_work: Duration) -> Option<Notice> {
    let took = ended.ended_at.since(&ended.started_at).to_std().ok()?;
    if took < long_work || (window.focused && !window.minimised) {
        return None;
    }
    let body = match (ended.work, ended.outcome) {
        (EndedWork::Sync, Outcome::Finished) => "The sync finished.",
        (EndedWork::Sync, Outcome::Failed) => "The sync failed.",
        (EndedWork::Sync, Outcome::SyncedButNotClassified) => {
            "The sync finished, but its commits couldn't be classified."
        }
        (EndedWork::Classify, Outcome::Finished) => "Its commits are classified.",
        (EndedWork::Classify, Outcome::Failed | Outcome::SyncedButNotClassified) => {
            "Classifying its commits failed."
        }
        (EndedWork::Scan, Outcome::Finished) => "The security scan finished.",
        (EndedWork::Scan, Outcome::Failed | Outcome::SyncedButNotClassified) => {
            "The security scan failed."
        }
    };
    Some(Notice {
        title: ended.repo.clone(),
        body: body.to_owned(),
    })
}

/// Tells the user, with `notifier`, about each sync, classification and scan that ends
/// from now on, as [`notice`] decides with `long_work`, unless they turned it off.
pub fn notify_when_work_ends<R: Runtime>(
    app: &AppHandle<R>,
    database: &Database,
    notifier: Arc<dyn Notifier>,
    long_work: Duration,
) {
    let app = app.clone();
    let reader = database.clone();
    database.when_work_ends(move |ended| {
        let (app, database, notifier) = (app.clone(), reader.clone(), notifier.clone());
        tauri::async_runtime::spawn(async move {
            match database.notification_setting(&ended.user_id).await {
                Ok(setting) if setting.enabled => {}
                Ok(_) => return,
                Err(error) => {
                    tracing::error!(%error, "Couldn't read whether to notify the user");
                    return;
                }
            }
            // Without its window, the app is quitting.
            let Some(state) = window::state(&app) else {
                return;
            };
            if let Some(notice) = notice(&ended, state, long_work) {
                notifier.show(notice, Box::new(move || window::bring_to_front(&app)));
            }
        });
    });
}

/// Windows' own notifications.
pub struct SystemNotifier {
    /// The app's ID in Windows, which the installer gives its shortcut.
    pub app_id: String,
}

#[cfg(windows)]
impl Notifier for SystemNotifier {
    fn show(&self, notice: Notice, clicked: Box<dyn Fn() + Send + Sync>) {
        use tauri_winrt_notification::Toast;
        // A development build has no shortcut, so Windows wouldn't show it under the
        // app's own ID.
        let app_id = if cfg!(debug_assertions) {
            Toast::POWERSHELL_APP_ID
        } else {
            &self.app_id
        };
        let shown = Toast::new(app_id)
            .title(&notice.title)
            .text1(&notice.body)
            .on_activated(move |_| {
                clicked();
                Ok(())
            })
            .show();
        if let Err(error) = shown {
            tracing::error!(%error, "Windows didn't show a notification");
        }
    }
}

#[cfg(not(windows))]
impl Notifier for SystemNotifier {
    fn show(&self, notice: Notice, _clicked: Box<dyn Fn() + Send + Sync>) {
        tracing::info!(?notice, "Only Windows shows notifications");
    }
}
