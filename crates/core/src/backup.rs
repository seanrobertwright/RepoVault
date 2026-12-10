use std::{fs, io, path::Path};

use sqlx::SqliteConnection;

use crate::{Error, date::Timestamp};

/// How many backups are kept, with the new one.
const KEPT: usize = 3;

// The Next.js version of RepoVault has backups in the same folder. These names tell ours
// apart. It deletes backups that don't have this ending, so it leaves ours alone too.
const PREFIX: &str = "repovault-";
const ENDING: &str = "-before-upgrade.db";
const UNFINISHED: &str = ".partial";

/// Copies the database to a new file in the folder, with the changes that are still in its
/// `-wal` file, then deletes the oldest copies.
pub async fn back_up(db: &mut SqliteConnection, folder: &Path) -> Result<(), Error> {
    let failed = |source: io::Error| Error::Backup {
        folder: folder.to_owned(),
        source,
    };
    fs::create_dir_all(folder).map_err(failed)?;
    // The database holds GitHub tokens. On Unix, only the owner can read this file. On
    // Windows, it gets the folder's permissions.
    let unfinished = tempfile::Builder::new()
        .prefix(PREFIX)
        .suffix(UNFINISHED)
        .tempfile_in(folder)
        .map_err(failed)?;
    let target = unfinished.path().to_str().ok_or_else(|| {
        failed(io::Error::new(
            io::ErrorKind::InvalidInput,
            "its path isn't valid Unicode",
        ))
    })?;
    sqlx::query("VACUUM INTO ?")
        .bind(target)
        .execute(db)
        .await
        .map_err(|error| failed(io::Error::other(error)))?;
    unfinished.as_file().sync_all().map_err(failed)?;

    let name = format!("{PREFIX}{}{ENDING}", Timestamp::now().file_name());
    unfinished
        .persist_noclobber(folder.join(&name))
        .map_err(|error| failed(error.error))?;
    // A copy that can't be deleted now is tried again after the next backup.
    let _ = delete_old(folder, &name);
    Ok(())
}

/// Keeps `newest` whatever the clock said when the others were made.
fn delete_old(folder: &Path, newest: &str) -> io::Result<()> {
    let mut others = Vec::new();
    for entry in fs::read_dir(folder)? {
        let path = entry?.path();
        let name = path.file_name().and_then(|name| name.to_str());
        let Some(name) = name.filter(|name| name.starts_with(PREFIX) && *name != newest) else {
            continue;
        };
        if name.ends_with(UNFINISHED) {
            // Left by a program that was killed. Nothing else can be making a backup now.
            fs::remove_file(path)?;
        } else if name.ends_with(ENDING) {
            others.push(path);
        }
    }
    others.sort();
    for old in others.iter().rev().skip(KEPT - 1) {
        fs::remove_file(old)?;
    }
    Ok(())
}
