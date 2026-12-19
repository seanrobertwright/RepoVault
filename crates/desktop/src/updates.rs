//! Updates. The app looks for a new version shortly after it starts and once a day, unless
//! the user turned that off, and whenever the user asks. Nothing downloads until the user
//! chooses **Update and restart**. An update has to carry a valid signature from the
//! release key, or it is refused. Without a connection, a check fails quietly, and the app
//! works as before.

use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};

use repovault_core::{Ai, QUIT_TIME_LIMIT, Running};
use repovault_server::api::ErrorBody;
use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use serde::{Deserialize, Serialize};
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

/// The variable that holds the manifest's address when the app is built.
pub const MANIFEST: &str = "REPOVAULT_UPDATE_MANIFEST";
/// The variable that holds the release key's public half when the app is built.
pub const PUBLIC_KEY: &str = "REPOVAULT_UPDATER_PUBLIC_KEY";

impl UpdateSource {
    /// Where this build gets updates, from what the variables held when it was built. A
    /// development build has none.
    pub fn this_build() -> Option<Self> {
        Self::built_with(
            option_env!("REPOVAULT_UPDATE_MANIFEST"),
            option_env!("REPOVAULT_UPDATER_PUBLIC_KEY"),
        )
    }

    /// The source, if both values are there and the manifest's is an address.
    pub fn built_with(manifest: Option<&str>, public_key: Option<&str>) -> Option<Self> {
        let manifest = manifest?.trim().parse().ok()?;
        let public_key = public_key?.trim();
        (!public_key.is_empty()).then(|| Self {
            manifest,
            public_key: public_key.to_owned(),
        })
    }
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

const UPDATE_AND_RESTART: &str = "Update and restart";
const NOT_NOW: &str = "Not now";
const UPDATE_ANYWAY: &str = "Update anyway";
const KEEP_WORKING: &str = "Keep working";
/// The most of the notes that the dialog shows. The About page shows them all.
const LONGEST_NOTES: usize = 2000;

/// The system's own dialogs, which show text only. The choice that keeps things as they are
/// is the default button, and Escape chooses it too.
pub struct SystemUpdatePrompt;

impl UpdatePrompt for SystemUpdatePrompt {
    fn offer(&self, version: &str, notes: &str) -> bool {
        let mut text = format!("RepoVault {version} is out.");
        let notes = notes.trim();
        if !notes.is_empty() {
            let shown: String = notes.chars().take(LONGEST_NOTES).collect();
            let more = if shown.len() < notes.len() {
                "\n…"
            } else {
                ""
            };
            text.push_str(&format!("\n\nWhat's new:\n{shown}{more}"));
        }
        text.push_str("\n\nUpdating restarts RepoVault. You can also update later from About.");
        chosen(
            MessageDialog::new()
                .set_level(MessageLevel::Info)
                .set_title("Update RepoVault?")
                .set_description(text)
                .set_buttons(MessageButtons::OkCancelCustom(
                    NOT_NOW.to_owned(),
                    UPDATE_AND_RESTART.to_owned(),
                )),
            UPDATE_AND_RESTART,
        )
    }

    fn update_anyway(&self, running: &[Running]) -> bool {
        let text = format!(
            "{}\nUpdating stops it, and you can retry it after the restart.",
            crate::quit::still_running(running)
        );
        chosen(
            MessageDialog::new()
                .set_level(MessageLevel::Warning)
                .set_title("Update RepoVault?")
                .set_description(text)
                .set_buttons(MessageButtons::OkCancelCustom(
                    KEEP_WORKING.to_owned(),
                    UPDATE_ANYWAY.to_owned(),
                )),
            UPDATE_ANYWAY,
        )
    }
}

/// Whether the user chose the button labelled `yes`.
fn chosen(dialog: MessageDialog, yes: &str) -> bool {
    matches!(dialog.show(), MessageDialogResult::Custom(text) if text == yes)
}

/// The update's own installer, which Windows runs once the app has ended.
pub struct UpdateInstaller;

impl Installer for UpdateInstaller {
    fn install(&self, update: &Update, package: Vec<u8>) -> Result<(), String> {
        update.install(package).map_err(|error| error.to_string())
    }
}

/// When the app checks by itself.
#[derive(Clone, Copy, Debug)]
pub struct Schedule {
    /// How long after the app starts it checks first.
    pub after_launch: Duration,
    /// How long it waits between checks after that.
    pub every: Duration,
}

impl Schedule {
    /// Shortly after the app starts, and then once a day.
    pub const DAILY: Self = Self {
        after_launch: Duration::from_secs(10),
        every: Duration::from_secs(24 * 60 * 60),
    };
}

/// The user's update settings, and whether this build can update at all.
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettings {
    /// Whether the app checks by itself.
    pub automatic: bool,
    /// Whether this build knows where updates come from. A development build doesn't.
    pub can_update: bool,
}

/// What the settings file holds.
#[derive(Deserialize, Serialize)]
struct Choices {
    automatic: bool,
}

impl Choices {
    /// The choices in `file`. Checking by itself is on until the user turns it off.
    fn read(file: &Path) -> Self {
        let read = fs::read(file).and_then(|text| Ok(serde_json::from_slice(&text)?));
        read.unwrap_or_else(|error: io::Error| {
            if error.kind() != io::ErrorKind::NotFound {
                tracing::warn!(%error, "The update settings couldn't be read");
            }
            Self { automatic: true }
        })
    }

    fn write(&self, file: &Path) -> io::Result<()> {
        let folder = file.parent().unwrap_or(Path::new("."));
        fs::create_dir_all(folder)?;
        let mut written = tempfile::NamedTempFile::new_in(folder)?;
        written.write_all(&serde_json::to_vec(self)?)?;
        written.persist(file)?;
        Ok(())
    }
}

/// The app's updates.
pub struct Updates {
    source: Option<UpdateSource>,
    /// The file that keeps the user's choices.
    settings: PathBuf,
    /// Whether the app checks by itself.
    automatic: Mutex<bool>,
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
        let automatic = Choices::read(&settings).automatic;
        Self {
            source,
            settings,
            automatic: Mutex::new(automatic),
            prompt,
            installer,
            found: Mutex::default(),
        }
    }

    fn settings(&self) -> UpdateSettings {
        UpdateSettings {
            automatic: *self.automatic(),
            can_update: self.source.is_some(),
        }
    }

    fn automatic(&self) -> MutexGuard<'_, bool> {
        self.automatic
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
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

/// The update settings.
#[tauri::command]
pub fn update_settings(updates: State<'_, Updates>) -> UpdateSettings {
    updates.settings()
}

/// Turns checking by itself on or off. The choice is kept for the next start.
#[tauri::command]
pub fn set_automatic_updates(
    updates: State<'_, Updates>,
    automatic: bool,
) -> Result<UpdateSettings, ErrorBody> {
    let mut current = updates.automatic();
    Choices { automatic }
        .write(&updates.settings)
        .map_err(|error| ErrorBody {
            error: format!("The setting couldn't be saved: {error}."),
        })?;
    *current = automatic;
    drop(current);
    Ok(updates.settings())
}

/// Checks by itself on `schedule` while the app runs, when the user hasn't turned that off,
/// and offers what it finds. A check that fails is only logged, so that being offline
/// bothers nobody.
pub fn check_for_updates_on_schedule<R: Runtime>(app: &AppHandle<R>, schedule: Schedule) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(schedule.after_launch).await;
        loop {
            check_by_itself(&app).await;
            tokio::time::sleep(schedule.every).await;
        }
    });
}

async fn check_by_itself<R: Runtime>(app: &AppHandle<R>) {
    let Some(updates) = app.try_state::<Updates>() else {
        return;
    };
    let settings = updates.settings();
    if !settings.automatic || !settings.can_update {
        return;
    }
    let (version, notes) = match check(app, &updates).await {
        Ok(UpdateCheck::Available { version, notes }) => (version, notes),
        Ok(UpdateCheck::UpToDate) => return,
        Err(error) => {
            tracing::warn!(%error, "The app couldn't check for updates");
            return;
        }
    };
    let prompt = updates.prompt.clone();
    let chosen = spawn_blocking(move || prompt.offer(&version, &notes))
        .await
        .unwrap_or(false);
    if chosen && let Err(error) = install(app, &updates).await {
        crate::show_error(error.to_string());
    }
}

/// The release notes as plain text, without control characters.
fn plain_text(notes: &str) -> String {
    notes
        .chars()
        .filter(|character| !character.is_control() || matches!(character, '\n' | '\t'))
        .collect()
}
