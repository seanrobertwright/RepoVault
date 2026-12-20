//! The Windows desktop app: a window on the same API and UI as the web server, without a
//! port.

mod commands;
mod downloads;
mod github_app;
mod import;
mod key;
mod links;
mod notifications;
mod quit;
mod scout;
mod transport;
mod updates;
mod window;
mod window_memory;

use std::{
    env,
    error::Error,
    ffi::OsString,
    path::{Path, PathBuf},
    sync::Arc,
    thread,
};

use axum::Router;
use repovault_core::{
    Ai, AiConfig, CliConfig, CliPolicy, DataDir, Database, FieldKey, Shutdown, github::GitHub,
    security::Scans,
};
use repovault_server::{
    Build, DesktopSignIn, DesktopWindow, Environment, Instance, ScoutReplies, Ui,
};
use rfd::{MessageDialog, MessageLevel};
use tauri::{
    AppHandle, Builder, Context, Manager, Runtime, Url, WindowEvent, async_runtime::block_on,
    webview::PageLoadEvent,
};

pub use downloads::Downloads;
pub use github_app::{BuiltIn, github_app};
pub use import::{FilePicker, Import, SystemDialog};
pub use key::{KeyError, master_key};
pub use links::Destination;
pub use notifications::{
    LONG_WORK, Notice, Notifier, SystemNotifier, WindowState, notice, notify_when_work_ends,
};
pub use quit::{QuitChoice, QuitPrompt, Quitting, SystemQuitPrompt, on_run_event};
pub use scout::{Scout, SessionCookie, WebviewCookies};
pub use transport::answer;
pub use updates::{
    Installer, Schedule, SystemUpdatePrompt, Update, UpdateInstaller, UpdatePrompt, UpdateSettings,
    UpdateSource, Updates, check_for_updates_on_schedule,
};
pub use window_memory::{Bounds, WindowMemory};

/// The scheme that the window loads the UI and the API through.
const SCHEME: &str = "app";

const DATA_DIR: &str = "REPOVAULT_DATA_DIR";

/// Runs the app until its window closes. A second one only brings that window to the front.
pub fn run() {
    tracing_subscriber::fmt().init();
    // This plugin has to be the first, so that a second app stops before it does anything.
    let single = tauri_plugin_single_instance::init(|app, _, _| window::bring_to_front(app));
    configure(Builder::default().plugin(single))
        .setup(|app| {
            if let Err(error) = start(app.handle()) {
                tracing::error!(%error, "RepoVault can't start");
                error_dialog(format!("RepoVault can't start: {error}.")).show();
                std::process::exit(1);
            }
            Ok(())
        })
        .build(context())
        .expect("the configuration is valid")
        .run(on_run_event);
}

/// The app's configuration: `tauri.conf.json`, the capability file and the list of commands.
pub fn context<R: Runtime>() -> Context<R> {
    tauri::generate_context!()
}

/// Gives the app its scheme and its commands. Both use the managed [`Router`], so it has
/// to be there before the window is. Scout's answers stop when the page that asked goes
/// away: when the webview loads another page, or its window closes. Run the app with
/// [`on_run_event`], which asks before the window closes while work runs, and stops the
/// AI programs and the work and closes the database when the app ends.
pub fn configure<R: Runtime>(builder: Builder<R>) -> Builder<R> {
    builder
        // Only for its Rust side. The capability file doesn't let the UI use its commands.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Started {
                scout::page_gone(webview, webview.label());
            }
        })
        .on_window_event(|window, event| {
            if matches!(event, WindowEvent::Destroyed) {
                // The main window's webview has the window's label. Its webviews may
                // already be gone from the list by now.
                scout::page_gone(window, window.label());
                for webview in window.webviews() {
                    scout::page_gone(window, webview.label());
                }
            }
        })
        .register_asynchronous_uri_scheme_protocol(SCHEME, |context, request, responder| {
            let router = context.app_handle().state::<Router>().inner().clone();
            tauri::async_runtime::spawn(async move {
                responder.respond(answer(router, request).await);
            });
        })
        .invoke_handler(tauri::generate_handler![
            commands::save_response,
            import::import_database,
            scout::stream_scout_reply,
            scout::cancel_scout_reply,
            scout::answer_scout_approval,
            updates::check_for_update,
            updates::install_update,
            updates::update_settings,
            updates::set_automatic_updates
        ])
}

fn start<R: Runtime>(app: &AppHandle<R>) -> Result<(), Box<dyn Error>> {
    let folder = data_folder(app, env::var_os(DATA_DIR))?;
    let data_dir = DataDir::open(&folder)?;
    // Stored AI keys are encrypted with it.
    let master_key = master_key(&app.config().identifier)?;
    let field_key = FieldKey::new(&master_key);
    let database = block_on(Database::open(data_dir, field_key.clone()))?;
    // Before any work can start. Windows knows the app by its identifier, which the
    // installer gives the app's shortcut.
    notify_when_work_ends(
        app,
        &database,
        Arc::new(SystemNotifier {
            app_id: app.config().identifier.clone(),
        }),
        LONG_WORK,
    );
    // Fails the scans that the last run left. Quitting keeps them, so that it can list
    // and cancel the running ones.
    let scans = block_on(Scans::start(database.clone(), GitHub::new(None)))?;
    app.manage(Quitting::new(
        Shutdown::new(database.clone(), scans.clone()),
        Arc::new(SystemQuitPrompt),
    ));
    let ui = Ui::open(&ui_folder(&app.path().resource_dir()?))?;
    let github = github_app(
        BuiltIn::this_build(),
        |name| env::var(name).ok(),
        cfg!(debug_assertions),
    );
    if github.is_none() {
        tracing::error!(
            "This build has no GitHub OAuth App, so nobody can sign in. Build it with {} and \
             {} set",
            github_app::CLIENT_ID,
            github_app::CLIENT_SECRET
        );
    }
    let sign_in = DesktopSignIn::new(github, Arc::new(Window(app.clone())));

    // The desktop app runs on the user's own computer, and has no environment of keys.
    // Its owner signed the AI programs in, so they may always use them.
    let ai = Ai::new(
        database.clone(),
        field_key.clone(),
        AiConfig {
            cli: CliConfig {
                policy: CliPolicy::Desktop,
                // The app itself is the MCP bridge and the hook that `agy` starts (see
                // `main`). Without its own path, Antigravity can't be used.
                helper: env::current_exe()
                    .inspect_err(|error| {
                        tracing::error!(%error, "The app can't find its own program, so Antigravity is off");
                    })
                    .ok(),
                ..CliConfig::default()
            },
            ..AiConfig::default()
        },
    );
    app.manage(ai.clone());
    app.manage(Scout::new(
        ScoutReplies::new(database.clone(), ai.clone(), GitHub::new(None)),
        Arc::new(WebviewCookies(app.clone())),
    ));
    app.manage(Import::new(
        database.clone(),
        field_key.clone(),
        Arc::new(SystemDialog),
    ));

    app.manage(repovault_server::router(
        database,
        ai,
        ui,
        Build::Desktop,
        Some(sign_in.into()),
        // Settings → Instance, which only the owner may change. No environment variable
        // sets a setting here, and no other computer can reach the app, so the allowlist
        // may be empty.
        Some(Instance {
            field_key,
            environment: Environment::default(),
            empty_allowlist_allowed: true,
        }),
        GitHub::new(None),
        scans,
    ));
    app.manage(Downloads::new(app.path().download_dir()?));
    let source = UpdateSource::this_build();
    if source.is_none() {
        tracing::warn!(
            "This build doesn't know where updates come from, so it can't update. Build it \
             with {} and {} set",
            updates::MANIFEST,
            updates::PUBLIC_KEY
        );
    }
    app.manage(Updates::new(
        source,
        folder.join("updates.json"),
        Arc::new(SystemUpdatePrompt),
        Arc::new(UpdateInstaller),
    ));
    window::open(app, &folder)?;
    check_for_updates_on_schedule(app, Schedule::DAILY);
    Ok(())
}

/// What signing in asks of the app: to open GitHub in the browser, and to come to the
/// front when the browser is done.
struct Window<R: Runtime>(AppHandle<R>);

impl<R: Runtime> DesktopWindow for Window<R> {
    fn open_in_browser(&self, address: &Url) -> Result<(), String> {
        open::that_detached(address.as_str()).map_err(|error| error.to_string())
    }

    fn bring_to_front(&self) {
        window::bring_to_front(&self.0);
    }
}

#[derive(Debug, thiserror::Error)]
pub enum NoDataFolder {
    #[error("{DATA_DIR} is empty. Give it a value, or remove it to use the default")]
    Empty,
    #[error("Windows has no folder for the app's data: {0}")]
    Unknown(#[from] tauri::Error),
}

/// The folder for everything the app keeps: the one the variable names, or else the app's
/// own local folder.
pub fn data_folder<R: Runtime>(
    app: &AppHandle<R>,
    variable: Option<OsString>,
) -> Result<PathBuf, NoDataFolder> {
    match variable {
        Some(folder) if folder.to_string_lossy().trim().is_empty() => Err(NoDataFolder::Empty),
        Some(folder) => Ok(folder.into()),
        None => Ok(app.path().app_local_data_dir()?),
    }
}

/// The built UI is in `ui`, next to the program. A development build also finds the one
/// that `npm run build:shell` makes.
fn ui_folder(resources: &Path) -> PathBuf {
    let installed = resources.join("ui");
    if cfg!(debug_assertions) && !installed.exists() {
        return Path::new(env!("CARGO_MANIFEST_DIR")).join("../../dist");
    }
    installed
}

/// Tells the user about an error while the window stays usable.
fn show_error(message: String) {
    tracing::error!("{message}");
    thread::spawn(|| error_dialog(message).show());
}

fn error_dialog(message: String) -> MessageDialog {
    MessageDialog::new()
        .set_level(MessageLevel::Error)
        .set_title("RepoVault")
        .set_description(message)
}
