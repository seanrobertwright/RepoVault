use std::collections::HashMap;

use keyring_core::{Entry, Error, api::CredentialStoreApi};
use repovault_core::MasterKey;
use secrecy::{ExposeSecret, SecretString};
use windows_native_keyring_store::Store;

/// The account name of the credential. Windows lists it as `master-key.<service>`.
const ACCOUNT: &str = "master-key";

#[derive(Debug, thiserror::Error)]
pub enum KeyError {
    #[error("the master key {name} in Windows Credential Manager can't be read or made: {source}")]
    Store { name: String, source: Error },

    #[error(
        "the master key {0} in Windows Credential Manager is damaged, because it doesn't \
         hold 64 hexadecimal digits. If you remove it, a new key is made, and every stored \
         credential has to be entered again"
    )]
    Damaged(String),
}

/// Reads the master key from Windows Credential Manager, and makes one first if there is
/// none.
pub fn master_key(service: &str) -> Result<MasterKey, KeyError> {
    let name = format!("{ACCOUNT}.{service}");
    let text = match read_or_make(service) {
        Ok(text) => text,
        // These errors hold what was stored.
        Err(Error::BadEncoding(_) | Error::BadDataFormat(..)) => {
            return Err(KeyError::Damaged(name));
        }
        Err(source) => return Err(KeyError::Store { name, source }),
    };
    MasterKey::parse(text.expose_secret()).map_err(|_| KeyError::Damaged(name))
}

fn read_or_make(service: &str) -> Result<SecretString, Error> {
    let entry = entry(service)?;
    match entry.get_password() {
        Err(Error::NoEntry) => {
            entry.set_password(MasterKey::generate().to_text().expose_secret())?;
            // What counts is the key that the next start will read.
            entry.get_password().map(Into::into)

        }
        found => found.map(Into::into),
    }
}

fn entry(service: &str) -> Result<Entry, Error> {
    // Not `Enterprise`, which follows the user to other computers. The data doesn't.
    let options = HashMap::from([("persistence", "Local")]);
    Store::new()?.build(service, ACCOUNT, Some(&options))
}
