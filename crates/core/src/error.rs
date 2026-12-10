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
        "{} wasn't made by this version of RepoVault, so it was left as it is. \
         Choose another data folder to start with a new database",
        .0.display()
    )]
    UnknownDatabase(PathBuf),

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

    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),

    #[error("the database couldn't be migrated: {0}")]
    Migration(#[from] sqlx::migrate::MigrateError),
}
