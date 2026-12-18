use std::{
    fs::{self, File, TryLockError},
    io,
    path::{Path, PathBuf},
};

use crate::Error;

/// The folder that holds everything RepoVault keeps. While this value exists, no other
/// RepoVault can open the folder.
#[derive(Debug)]
pub struct DataDir {
    path: PathBuf,
    _lock: File,
}

impl DataDir {
    /// Creates the folder if it's missing, then takes its lock.
    pub fn open(path: &Path) -> Result<Self, Error> {
        let not_writable = |source: io::Error| Error::DataDirNotWritable {
            path: path.to_owned(),
            source,
        };
        fs::create_dir_all(path).map_err(not_writable)?;
        // SQLite adds files next to the database, so being able to write to the files
        // that are already here isn't enough.
        tempfile::tempfile_in(path).map_err(not_writable)?;

        let lock = File::create(path.join("repovault.lock")).map_err(not_writable)?;
        match lock.try_lock() {
            Ok(()) => Ok(Self {
                path: path.to_owned(),
                _lock: lock,
            }),
            Err(TryLockError::WouldBlock) => Err(Error::DataDirInUse(path.to_owned())),
            Err(TryLockError::Error(source)) => Err(Error::DataDirNotLockable {
                path: path.to_owned(),
                source,
            }),
        }
    }

    pub(crate) fn path(&self) -> &Path {
        &self.path
    }

    pub(crate) fn database(&self) -> PathBuf {
        self.path.join("dev.db")
    }

    pub(crate) fn master_key(&self) -> PathBuf {
        self.path.join("master-key")
    }

    pub(crate) fn backups(&self) -> PathBuf {
        self.path.join("backups")
    }

    /// Where scans unpack the repos they download, each in a folder of its own.
    pub(crate) fn scans(&self) -> PathBuf {
        self.path.join("scans")
    }
}
