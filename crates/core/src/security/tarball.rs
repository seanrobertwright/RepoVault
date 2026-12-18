//! Unpacks the tarball of a repo that GitHub sent, into a folder of the data folder.

use std::{
    fs::{self, File},
    io::{self, Read},
    path::{Component, Path, PathBuf},
};

use flate2::read::GzDecoder;
use tar::{Archive, EntryType};

/// The most that a repo may take, packed or unpacked. Next.js refused a clone larger than
/// this.
pub(crate) const MAX_SIZE: u64 = 500 * 1024 * 1024;
/// The most files and folders a repo may have.
const MAX_ENTRIES: usize = 200_000;

#[derive(Debug, thiserror::Error)]
pub(crate) enum UnpackError {
    #[error("the repo is larger than {} MB unpacked", MAX_SIZE / 1024 / 1024)]
    TooLarge,
    #[error("the repo has more than {MAX_ENTRIES} files and folders")]
    TooManyEntries,
    #[error("the download has an entry that would land outside its folder: {0}")]
    Outside(String),
    #[error("the download can't be unpacked: {0}")]
    Io(#[from] io::Error),
}

/// Unpacks the gzipped tarball `archive` into `folder`, leaving out the one folder that
/// GitHub puts everything in. Only files and folders are written. Links are left out, so
/// none can lead outside, and an entry whose path would land outside `folder` refuses the
/// whole tarball.
pub(crate) fn unpack(archive: &Path, folder: &Path) -> Result<(), UnpackError> {
    fs::create_dir_all(folder)?;
    let mut archive = Archive::new(GzDecoder::new(File::open(archive)?));
    let mut size: u64 = 0;
    for (count, entry) in archive.entries()?.enumerate() {
        if count >= MAX_ENTRIES {
            return Err(UnpackError::TooManyEntries);
        }
        let mut entry = entry?;
        let kind = entry.header().entry_type();
        if !matches!(
            kind,
            EntryType::Regular | EntryType::Continuous | EntryType::Directory
        ) {
            continue;
        }
        let path = entry.path()?.into_owned();
        let Some(relative) = inside(&path)? else {
            continue;
        };
        let target = folder.join(&relative);
        if kind == EntryType::Directory {
            fs::create_dir_all(&target)?;
            continue;
        }
        let length = entry.header().size()?;
        size = size.saturating_add(length);
        if size > MAX_SIZE {
            return Err(UnpackError::TooLarge);
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut file = match File::create(&target) {
            Ok(file) => file,
            // A name that this system doesn't allow, such as `aux` or `a:b` on Windows.
            Err(error) if error.kind() == io::ErrorKind::InvalidFilename => {
                tracing::warn!(path = %path.display(), "Left out a file whose name isn't allowed here");
                continue;
            }
            Err(error) if cfg!(windows) && error.kind() == io::ErrorKind::InvalidInput => {
                tracing::warn!(path = %path.display(), "Left out a file whose name isn't allowed here");
                continue;
            }
            Err(error) => return Err(error.into()),
        };
        let copied = io::copy(&mut (&mut entry).take(length), &mut file)?;
        if copied != length {
            return Err(
                io::Error::new(io::ErrorKind::UnexpectedEof, "the download ended early").into(),
            );
        }
    }
    Ok(())
}

/// The path below GitHub's one folder, or `None` for that folder itself. A path with
/// `..`, a root or a drive in it is refused.
fn inside(path: &Path) -> Result<Option<PathBuf>, UnpackError> {
    let mut parts = Vec::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => parts.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(UnpackError::Outside(path.display().to_string()));
            }
        }
    }
    Ok((parts.len() > 1).then(|| parts[1..].iter().collect()))
}
