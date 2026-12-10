use std::{
    fs::File,
    io::{self, ErrorKind, Read, Write},
    path::Path,
};

use aes_gcm::aead::Generate;
use hkdf::Hkdf;
use secrecy::{ExposeSecret, SecretBox, SecretString};
use sha2::Sha256;
use tempfile::NamedTempFile;

use crate::{DataDir, Error};

/// The 32 random bytes that every other key of an installation is derived from.
///
/// It can come from anywhere that keeps its text.
#[derive(Debug)]
pub struct MasterKey(SecretBox<[u8; 32]>);

impl MasterKey {
    pub fn generate() -> Self {
        Self(SecretBox::init_with(Generate::generate))
    }

    /// Reads 64 hexadecimal digits.
    pub fn parse(text: &str) -> Result<Self, Error> {
        SecretBox::try_init_with(|| {
            let mut key = [0; 32];
            hex::decode_to_slice(text, &mut key).map(|()| key)
        })
        .map(Self)
        // The cause would show part of the key.
        .map_err(|_| Error::InvalidMasterKey)
    }

    /// Reads the key file in the data folder, and makes one first if there is none.
    pub fn from_data_dir(data_dir: &DataDir) -> Result<Self, Error> {
        let path = data_dir.master_key();
        let failed = |source| Error::MasterKeyFile {
            path: path.clone(),
            source,
        };
        if !path.exists() {
            Self::generate().save(&path).map_err(failed)?;
        }
        let text = read_private(&path).map_err(failed)?;
        Self::parse(text.expose_secret().trim_end())
            .map_err(|_| Error::DamagedMasterKeyFile(path.clone()))
    }

    /// Writes a new file, or leaves the one that another start made in the meantime.
    fn save(&self, path: &Path) -> io::Result<()> {
        let folder = path.parent().expect("a file is in a folder");
        // On Unix, only the owner can read a temporary file.
        let mut file = NamedTempFile::new_in(folder)?;
        writeln!(file, "{}", self.to_text().expose_secret())?;
        file.as_file().sync_all()?;
        match file.persist_noclobber(path) {
            Err(error) if error.error.kind() != ErrorKind::AlreadyExists => Err(error.error),
            _ => Ok(()),
        }
    }

    /// The text that [`MasterKey::parse`] reads.
    pub fn to_text(&self) -> SecretString {
        hex::encode(self.0.expose_secret()).into()
    }

    /// The key that signs cookies.
    pub fn cookie_key(&self) -> SecretBox<[u8; 32]> {
        self.derive("repovault/cookie-signing")
    }

    /// The key that encrypts fields.
    pub(crate) fn field_key(&self) -> SecretBox<[u8; 32]> {
        self.derive("repovault/field-encryption")
    }

    /// Changing a purpose changes its key, and what the old key protected is lost.
    fn derive(&self, purpose: &str) -> SecretBox<[u8; 32]> {
        SecretBox::init_with_mut(|key: &mut [u8; 32]| {
            Hkdf::<Sha256>::new(None, self.0.expose_secret())
                .expand(purpose.as_bytes(), key)
                .expect("HKDF can give 32 bytes");
        })
    }
}

/// Reads a file, after taking away everyone else's access to it on Unix. On Windows, the
/// folder decides who has access.
fn read_private(path: &Path) -> io::Result<SecretString> {
    let mut file = File::open(path)?;
    #[cfg(unix)]
    {
        use std::{fs::Permissions, os::unix::fs::PermissionsExt};

        if file.metadata()?.permissions().mode() & 0o077 != 0 {
            file.set_permissions(Permissions::from_mode(0o600))?;
        }
    }
    let mut text = String::new();
    file.read_to_string(&mut text)?;
    Ok(text.into())
}
