use aes_gcm::{
    AesGcm, KeyInit, Nonce,
    aead::{Aead, Generate, consts::U16},
    aes::Aes256,
};
use base64::{Engine, prelude::BASE64_STANDARD};
use secrecy::{ExposeSecret, SecretString};
use sha2::{Digest, Sha256};

use crate::MasterKey;

/// AES-256-GCM with the 16-byte IV that the TypeScript code chose, instead of the usual 12.
type Cipher = AesGcm<Aes256, U16>;

/// Encrypts and decrypts the credentials in the database.
///
/// The stored text is the IV, the tag and the encrypted value, each in Base64, with colons
/// between them.
#[derive(Clone, Debug)]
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

    /// Reads a credential that older versions stored as plain text, such as a GitHub
    /// token: an encrypted value is decrypted, and any other value is the credential
    /// itself, stored before it was encrypted. An empty value, or an encrypted one that
    /// this key can't decrypt, is `None`, which means "not set".
    pub(crate) fn read_credential(&self, stored: &str) -> Option<SecretString> {
        if is_encrypted(stored) {
            self.decrypt(stored)
        } else {
            (!stored.is_empty()).then(|| stored.to_owned().into())
        }
    }
}

/// Whether a stored value has the form that [`FieldKey::encrypt`] writes: an IV and a tag
/// of 16 bytes each, and the encrypted value, in Base64 with colons between them. No
/// GitHub token has a colon.
pub(crate) fn is_encrypted(stored: &str) -> bool {
    let parts: Vec<_> = stored.split(':').collect();
    let [iv, tag, value] = parts[..] else {
        return false;
    };
    let length = |part: &str| BASE64_STANDARD.decode(part).map(|bytes| bytes.len()).ok();
    length(iv) == Some(16) && length(tag) == Some(16) && length(value).is_some()
}

/// The key the TypeScript code used, made from the text in `AI_ENCRYPTION_KEY`. It only
/// serves to store old fields again under a [`FieldKey`], with
/// [`Database::re_encrypt_fields`](crate::Database::re_encrypt_fields).
#[derive(Debug)]
pub struct OldFieldKey(Cipher);

impl OldFieldKey {
    /// Text of 32 bytes is the key itself. Any other text is hashed.
    pub fn new(text: &str) -> Self {
        Self(
            Cipher::new_from_slice(text.as_bytes())
                .unwrap_or_else(|_| Cipher::new(&Sha256::digest(text))),
        )
    }

    /// Encrypts a field with the new key. Returns `None` if this key can't decrypt it.
    pub(crate) fn re_encrypt(&self, stored: &str, key: &FieldKey) -> Option<String> {
        decrypt(&self.0, stored).map(|value| key.encrypt(value.expose_secret()))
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
