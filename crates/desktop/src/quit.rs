//! Quitting. Closing the window quits the app. While work runs, the user is asked first,
//! and may keep working. Windows ending the session doesn't close the window, so it asks
//! nothing. However the app ends, its work is stopped and the database is closed.

use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

use repovault_core::{Ai, QUIT_TIME_LIMIT, Running, Shutdown, WorkKind};
use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use tauri::{AppHandle, Manager, RunEvent, Runtime, WindowEvent, async_runtime::block_on};

/// What the user chose when asked whether to quit while work runs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum QuitChoice {
    KeepWorking,
    QuitAnyway,
}

/// Asks the user whether to quit while work runs.
pub trait QuitPrompt: Send + Sync + 'static {
    /// The user's choice. Blocks until they make it.
    fn ask(&self, running: &[Running]) -> QuitChoice;
}

const KEEP_WORKING: &str = "Keep working";
const QUIT_ANYWAY: &str = "Quit anyway";

/// The system's own dialog, which keyboards and screen readers can use like any other.
/// **Keep working** is the default button, and Escape chooses it too.
pub struct SystemQuitPrompt;

impl QuitPrompt for SystemQuitPrompt {
    fn ask(&self, running: &[Running]) -> QuitChoice {
        let chosen = MessageDialog::new()
            .set_level(MessageLevel::Warning)
            .set_title("Quit RepoVault?")
            .set_description(describe(running))
            .set_buttons(MessageButtons::OkCancelCustom(
                KEEP_WORKING.to_owned(),
                QUIT_ANYWAY.to_owned(),
            ))
            .show();
        match chosen {
            MessageDialogResult::Custom(text) if text == QUIT_ANYWAY => QuitChoice::QuitAnyway,
            _ => QuitChoice::KeepWorking,
        }
    }
}

/// What the prompt says about the work that runs.
fn describe(running: &[Running]) -> String {
    let mut text = still_running(running);
    text.push_str("\nIf you quit, it stops, and you can retry it the next time.");
    text
}

/// The list of the work that runs, one line each.
pub(crate) fn still_running(running: &[Running]) -> String {
    let mut text = String::from("This is still running:\n");
    for work in running {
        let line = match work {
            Running::Work(work) => match &work.kind {
                WorkKind::Sync { repo } => format!("• A sync of {repo}"),
                WorkKind::Classify { repo } => format!("• Classifying the commits of {repo}"),
                WorkKind::Reply { .. } => "• An answer from Scout".to_owned(),
            },
            Running::Scan(scan) => format!("• A security scan of {}", scan.repo_name),
        };
        text.push_str(&line);
        text.push('\n');
    }
    text
}

/// The app's work and the prompt that asks about it.
pub struct Quitting {
    shutdown: Shutdown,
    prompt: Arc<dyn QuitPrompt>,
    /// Whether the prompt is open, so that closing again doesn't open another.
    asking: Arc<AtomicBool>,
}

impl Quitting {
    pub fn new(shutdown: Shutdown, prompt: Arc<dyn QuitPrompt>) -> Self {
        Self {
            shutdown,
            prompt,
            asking: Arc::default(),
        }
    }

    /// The work that runs now.
    pub(crate) fn running(&self) -> Vec<Running> {
        self.shutdown.running()
    }
}

/// Stops what the app runs before it ends: first the AI programs it started, so that a chat
/// waiting on a program ends and no program outlives the app, then its work, and closes the
/// database, waiting at most [`QUIT_TIME_LIMIT`].
pub(crate) async fn stop_work<R: Runtime>(app: &AppHandle<R>) {
    if let Some(ai) = app.try_state::<Ai>() {
        ai.stop_programs();
    }
    if let Some(quitting) = app.try_state::<Quitting>() {
        quitting.shutdown.run(QUIT_TIME_LIMIT).await;
    }
}

/// Whether the window may close now. While work runs, it may not: the user is asked, and
/// the window closes if they choose to quit anyway.
fn may_close<R: Runtime>(app: &AppHandle<R>, label: &str) -> bool {
    let Some(quitting) = app.try_state::<Quitting>() else {
        return true;
    };
    let running = quitting.running();
    if running.is_empty() {
        return true;
    }
    if quitting.asking.swap(true, Ordering::SeqCst) {
        return false;
    }
    let prompt = quitting.prompt.clone();
    let asking = quitting.asking.clone();
    let window = app.get_webview_window(label);
    // Off the event loop, which the dialog would otherwise hold up.
    std::thread::spawn(move || {
        let choice = prompt.ask(&running);
        asking.store(false, Ordering::SeqCst);
        if choice == QuitChoice::QuitAnyway
            && let Some(window) = window
            && let Err(error) = window.destroy()
        {
            tracing::error!(%error, "The window couldn't be closed");
        }
    });
    false
}

/// Handles the app's events while it runs. Closing a window asks first while work runs,
/// if the app has [`Quitting`]. When the app ends, for whatever reason, the AI programs it
/// started are stopped, then its work is stopped and the database is closed, waiting at
/// most [`QUIT_TIME_LIMIT`].
pub fn on_run_event<R: Runtime>(app: &AppHandle<R>, event: RunEvent) {
    match event {
        RunEvent::WindowEvent {
            label,
            event: WindowEvent::CloseRequested { api, .. },
            ..
        } => {
            if !may_close(app, &label) {
                api.prevent_close();
            }
        }
        RunEvent::Exit => block_on(stop_work(app)),
        _ => {}
    }
}
