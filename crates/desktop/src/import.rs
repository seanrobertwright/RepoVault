//! Importing the web version's database, once, from the sign-in page. The UI can't name a
//! file: the app asks the user to choose one in the system's dialog.

use std::{path::PathBuf, sync::Arc};

use repovault_core::{Database, FieldKey, OldFieldKey};
use repovault_server::api::{ErrorBody, ImportedVault};
use tauri::State;

/// Asks the user for the web version's database file.
pub trait FilePicker: Send + Sync + 'static {
    /// The chosen file, or `None` if the user closed the dialog. Blocks until then.
    fn pick_database(&self) -> Option<PathBuf>;
}

/// The system's file dialog.
pub struct SystemDialog;

impl FilePicker for SystemDialog {
    fn pick_database(&self) -> Option<PathBuf> {
        rfd::FileDialog::new()
            .set_title("Choose the database of RepoVault's web version")
            .add_filter("SQLite database", &["db", "sqlite", "sqlite3"])
            .add_filter("All files", &["*"])
            .pick_file()
    }
}

/// What importing needs: the app's database, the key that its credentials are stored
/// under, and the dialog.
pub struct Import {
    database: Database,
    key: FieldKey,
    picker: Arc<dyn FilePicker>,
}

impl Import {
    pub fn new(database: Database, key: FieldKey, picker: Arc<dyn FilePicker>) -> Self {
        Self {
            database,
            key,
            picker,
        }
    }
}

/// Asks for the web version's database and imports it. Returns its user, whose GitHub
/// account must sign in next, or `null` if the user closed the dialog. `aiEncryptionKey`
/// is the web version's `AI_ENCRYPTION_KEY`, which keeps the saved AI keys. Without it,
/// they aren't imported.
#[tauri::command]
pub async fn import_database(
    import: State<'_, Import>,
    ai_encryption_key: Option<String>,
) -> Result<Option<ImportedVault>, ErrorBody> {
    // Before the dialog, which is pointless when the app has an owner.
    if let Err(error) = import.database.check_import_allowed().await {
        return Err(failed(&error.to_string()));
    }
    let picker = import.picker.clone();
    let chosen = tauri::async_runtime::spawn_blocking(move || picker.pick_database())
        .await
        .map_err(|error| failed(&error.to_string()))?;
    let Some(file) = chosen else {
        return Ok(None);
    };
    let old_key = ai_encryption_key
        .filter(|text| !text.is_empty())
        .map(|text| OldFieldKey::new(&text));
    let imported = import
        .database
        .import_web_database(&file, old_key.as_ref(), &import.key)
        .await;
    match imported {
        Ok(vault) => Ok(Some(ImportedVault { name: vault.name })),
        Err(error) => {
            tracing::warn!(%error, "A web database wasn't imported");
            Err(failed(&error.to_string()))
        }
    }
}

/// The error as a sentence.
fn failed(message: &str) -> ErrorBody {
    let mut letters = message.chars();
    let first = letters
        .next()
        .map(|letter| letter.to_uppercase().collect::<String>());
    ErrorBody {
        error: format!("{}{}.", first.unwrap_or_default(), letters.as_str()),
    }
}
