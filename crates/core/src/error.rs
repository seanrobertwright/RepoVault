use std::{io, path::PathBuf};

/// Everything that can go wrong in this crate.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{0:?} is not a date")]
    InvalidDate(String),

    #[error("the data folder {} can't be written to: {source}", path.display())]
    DataDirNotWritable { path: PathBuf, source: io::Error },

    #[error("the data folder {} can't be locked: {source}", path.display())]
    DataDirNotLockable { path: PathBuf, source: io::Error },

    #[error("another RepoVault is using the data folder {}", .0.display())]
    DataDirInUse(PathBuf),

    #[error(
        "{} doesn't have the tables this version of RepoVault expects, so it was left as it \
         is. If an older version made it, first start the newest 1.x version with it. To start \
         with a new database, choose another data folder. The differences are:\n- {}",
        path.display(),
        differences.join("\n- ")
    )]
    UnexpectedSchema {
        path: PathBuf,
        differences: Vec<String>,
    },

    #[error(
        "{} was last used by a newer version of RepoVault, so it was left as it is. Start \
         that version or a later one, or choose another data folder",
        .0.display()
    )]
    NewerDatabase(PathBuf),

    #[error(
        "the database couldn't be backed up to {}, so it wasn't changed: {source}",
        folder.display()
    )]
    Backup { folder: PathBuf, source: io::Error },

    #[error("a master key must be 64 hexadecimal digits")]
    InvalidMasterKey,

    #[error("the master key file {} can't be read or made: {source}", path.display())]
    MasterKeyFile { path: PathBuf, source: io::Error },

    #[error(
        "the master key file {} is damaged, because it doesn't hold 64 hexadecimal digits. \
         Restore it from a backup. If you delete it, a new key is made, and every stored \
         credential has to be entered again",
        .0.display()
    )]
    DamagedMasterKeyFile(PathBuf),

    #[error("the database wasn't imported, and nothing changed: {0}")]
    ImportRefused(String),

    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),

    #[error("the database couldn't be migrated, so it was left as it was: {0}")]
    Migration(#[from] sqlx::migrate::MigrateError),

    #[error("the report couldn't be exported: {0}")]
    Export(String),

    #[error("the findings the report holds can't be read: {0}")]
    DamagedFindings(String),
}
