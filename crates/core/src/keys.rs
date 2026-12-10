use aes_gcm::aead::Generate;
use hkdf::Hkdf;
use secrecy::{ExposeSecret, SecretBox, SecretString};
use sha2::Sha256;

use crate::Error;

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
