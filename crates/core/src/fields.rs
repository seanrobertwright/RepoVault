use aes_gcm::{
    AesGcm, KeyInit, Nonce,
    aead::{Aead, Generate, consts::U16},
    aes::Aes256,
};
use base64::{Engine, prelude::BASE64_STANDARD};
use secrecy::{ExposeSecret, SecretString};

use crate::MasterKey;

/// AES-256-GCM with the 16-byte IV that the TypeScript code chose, instead of the usual 12.
type Cipher = AesGcm<Aes256, U16>;

/// Encrypts and decrypts the credentials in the database.
///
/// The stored text is the IV, the tag and the encrypted value, each in Base64, with colons
/// between them.
#[derive(Debug)]
pub struct FieldKey(Cipher);

impl FieldKey {
    pub fn new(master_key: &MasterKey) -> Self {
        Self(Cipher::new(master_key.field_key().expose_secret().into()))
    }

    /// Encrypts a value for storing. An empty value stays empty.
    pub fn encrypt(&self, value: &str) -> String {
        if value.is_empty() {
            return String::new();
        }
        let iv = Nonce::<U16>::generate();
        let mut encrypted = self
            .0
            .encrypt(&iv, value.as_bytes())
            .expect("a field is far below the limit of 64 GiB");
        let tag = encrypted.split_off(value.len());
        [iv.as_slice(), &tag, &encrypted]
            .map(|part| BASE64_STANDARD.encode(part))
            .join(":")
    }

    /// Returns `None`, which means "not set", for anything this key can't decrypt.
    pub fn decrypt(&self, stored: &str) -> Option<SecretString> {
        decrypt(&self.0, stored)
    }
}

fn decrypt(cipher: &Cipher, stored: &str) -> Option<SecretString> {
    let mut parts = stored.split(':').map(|part| BASE64_STANDARD.decode(part));
    let iv: [u8; 16] = parts.next()?.ok()?.try_into().ok()?;
    let tag: [u8; 16] = parts.next()?.ok()?.try_into().ok()?;
    let mut encrypted = parts.next()?.ok()?;
    encrypted.extend(tag);
    let value = cipher.decrypt(&iv.into(), encrypted.as_slice()).ok()?;
    String::from_utf8(value).ok().map(Into::into)
}
