//! Updates. The app looks for a new version shortly after it starts and once a day, unless
//! the user turned that off, and whenever the user asks. Nothing downloads until the user
//! chooses **Update and restart**. An update has to carry a valid signature from the
//! release key, or it is refused. Without a connection, a check fails quietly, and the app
//! works as before.

use std::{
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};

use repovault_core::{Ai, QUIT_TIME_LIMIT, Running};
use repovault_server::api::ErrorBody;
use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime, State, Url, async_runtime::spawn_blocking};
pub use tauri_plugin_updater::Update;
use tauri_plugin_updater::UpdaterExt;

use crate::Quitting;

/// How long a check, or the download of an update, may take.
const TIME_LIMIT: Duration = Duration::from_secs(60);

/// Where updates come from, and the key that signs them.
#[derive(Clone, Debug)]
pub struct UpdateSource {
    /// The manifest that names the latest version.
    pub manifest: Url,
    /// The release key's public half, as Tauri's CLI prints it.
    pub public_key: String,
}

/// Asks the user about updates.
pub trait UpdatePrompt: Send + Sync + 'static {
    /// Tells the user that `version` is out, with its notes as plain text. Whether they
    /// chose **Update and restart**. Blocks until they choose.
    fn offer(&self, version: &str, notes: &str) -> bool;

    /// Tells the user what still runs, which updating stops. Whether they chose to update
    /// anyway. Blocks until they choose.
    fn update_anyway(&self, running: &[Running]) -> bool;
}

/// Installs a downloaded update whose signature was checked.
pub trait Installer: Send + Sync + 'static {
    /// Starts the installer, which ends the app and opens the new version. Returns only if
    /// that failed.
    fn install(&self, update: &Update, package: Vec<u8>) -> Result<(), String>;
}

/// The update's own installer, which Windows runs once the app has ended.
pub struct UpdateInstaller;

impl Installer for UpdateInstaller {
    fn install(&self, update: &Update, package: Vec<u8>) -> Result<(), String> {
        update.install(package).map_err(|error| error.to_string())
    }
}

/// The app's updates.
pub struct Updates {
    source: Option<UpdateSource>,
    #[allow(dead_code)]
    settings: PathBuf,
    prompt: Arc<dyn UpdatePrompt>,
    installer: Arc<dyn Installer>,
    /// The update that the last check found, which **Update and restart** installs.
    found: Mutex<Option<Update>>,
}

impl Updates {
    /// Updates from `source`, with the user's choices kept in the file at `settings`.
    /// Without a source, the app can't update.
    pub fn new(
        source: Option<UpdateSource>,
        settings: PathBuf,
        prompt: Arc<dyn UpdatePrompt>,
        installer: Arc<dyn Installer>,
    ) -> Self {
        Self {
            source,
            settings,
            prompt,
            installer,
            found: Mutex::default(),
        }
    }

    fn found(&self) -> MutexGuard<'_, Option<Update>> {
        self.found
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// What a check found.
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum UpdateCheck {
    /// This is the latest version.
    UpToDate,
    /// A newer version is out.
    Available {
        version: String,
        /// The release notes, as plain text.
        notes: String,
    },
}

/// Why updating didn't work.
#[derive(Debug, thiserror::Error)]
pub enum UpdateError {
    #[error("This build of RepoVault can't update itself.")]
    NoSource,
    #[error("RepoVault couldn't reach the update server. Check your connection, then try again.")]
    Unreachable,
    #[error("This update doesn't carry a valid signature from RepoVault, so it wasn't installed.")]
    BadSignature,
    #[error("Check for updates first.")]
    NothingFound,
    #[error("Updating didn't work: {0}")]
    Other(String),
}

impl From<tauri_plugin_updater::Error> for UpdateError {
    fn from(error: tauri_plugin_updater::Error) -> Self {
        use tauri_plugin_updater::Error;
        match error {
            Error::Reqwest(_) | Error::Network(_) | Error::ReleaseNotFound => Self::Unreachable,
            Error::Minisign(_)
            | Error::Base64(_)
            | Error::SignatureUtf8(_)
            | Error::MissingSignedVersion
            | Error::SignedVersionMismatch { .. } => Self::BadSignature,
            // The manifest names no signature for this platform.
            Error::Serialization(error) if error.to_string().contains("`signature`") => {
                Self::BadSignature
            }
            error => Self::Other(error.to_string()),
        }
    }
}

impl From<UpdateError> for ErrorBody {
    fn from(error: UpdateError) -> Self {
        ErrorBody {
            error: error.to_string(),
        }
    }
}

async fn check<R: Runtime>(
    app: &AppHandle<R>,
    updates: &Updates,
) -> Result<UpdateCheck, UpdateError> {
    let source = updates.source.as_ref().ok_or(UpdateError::NoSource)?;
    let updater = app
        .updater_builder()
        .pubkey(source.public_key.clone())
        .endpoints(vec![source.manifest.clone()])?
        .timeout(TIME_LIMIT)
        .build()?;
    // An update that a failed check can no longer vouch for isn't installed.
    updates.found().take();
    let found = updater.check().await?;
    let checked = match &found {
        None => UpdateCheck::UpToDate,
        Some(update) => UpdateCheck::Available {
            version: update.version.clone(),
            notes: plain_text(update.body.as_deref().unwrap_or_default()),
        },
    };
    *updates.found() = found;
    Ok(checked)
}

/// Looks for a new version now, whether or not the app looks by itself.
#[tauri::command]
pub async fn check_for_update<R: Runtime>(
    app: AppHandle<R>,
    updates: State<'_, Updates>,
) -> Result<UpdateCheck, ErrorBody> {
    Ok(check(&app, &updates).await?)
}

/// What **Update and restart** did.
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(tag = "outcome", rename_all = "camelCase")]
pub enum Installing {
    /// The user chose to keep the work that runs, so nothing was downloaded.
    KeptWorking,
    /// The installer runs, and the app ends.
    Installing,
}

/// Installs the update that the last check found: says first what work still runs, then
/// downloads the update and checks its signature, stops the work and closes the database,
/// and starts the installer.
async fn install<R: Runtime>(
    app: &AppHandle<R>,
    updates: &Updates,
) -> Result<Installing, UpdateError> {
    let Some(update) = updates.found().clone() else {
        return Err(UpdateError::NothingFound);
    };
    let quitting = app.try_state::<Quitting>();
    let running = quitting
        .as_ref()
        .map(|quitting| quitting.shutdown.running())
        .unwrap_or_default();
    if !running.is_empty() {
        let prompt = updates.prompt.clone();
        let anyway = spawn_blocking(move || prompt.update_anyway(&running))
            .await
            .unwrap_or(false);
        if !anyway {
            return Ok(Installing::KeptWorking);
        }
    }
    let package = update.download(|_, _| {}, || {}).await?;
    if let Some(ai) = app.try_state::<Ai>() {
        ai.stop_programs();
    }
    if let Some(quitting) = quitting {
        quitting.shutdown.run(QUIT_TIME_LIMIT).await;
    }
    let installer = updates.installer.clone();
    let installed = spawn_blocking(move || installer.install(&update, package))
        .await
        .unwrap_or_else(|error| Err(error.to_string()));
    if let Err(error) = installed {
        // The database is closed, so the app starts again as it was.
        tracing::error!(%error, "The update couldn't be installed");
        crate::show_error(format!("The update couldn't be installed: {error}."));
        app.restart();
    }
    Ok(Installing::Installing)
}

/// **Update and restart**: installs the update that the last check found.
#[tauri::command]
pub async fn install_update<R: Runtime>(
    app: AppHandle<R>,
    updates: State<'_, Updates>,
) -> Result<Installing, ErrorBody> {
    Ok(install(&app, &updates).await?)
}

/// The release notes as plain text, without control characters.
fn plain_text(notes: &str) -> String {
    notes
        .chars()
        .filter(|character| !character.is_control() || matches!(character, '\n' | '\t'))
        .collect()
}
