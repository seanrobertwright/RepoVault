//! Reading and writing cookies, and signing the ones the server must be able to trust.

use axum::http::{HeaderMap, HeaderValue, header::COOKIE};
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use hmac::{Hmac, KeyInit, Mac};
use secrecy::{ExposeSecret, SecretBox};
use serde::{Serialize, de::DeserializeOwned};
use sha2::Sha256;

/// The value of the named cookie that the browser sent, if it sent one.
pub fn read<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    headers
        .get_all(COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(found, _)| *found == name)
        .map(|(_, value)| value)
        .filter(|value| !value.is_empty())
}

/// How a cookie is sent back.
pub struct Attributes {
    pub path: &'static str,
    /// Only over HTTPS. Browsers refuse such a cookie from a plain HTTP address.
    pub secure: bool,
}

impl Attributes {
    /// A cookie that scripts can't read and that other sites' pages don't send, except
    /// when the user follows a link to this one.
    pub fn set(&self, name: &str, value: &str, max_age_seconds: i64) -> HeaderValue {
        let secure = if self.secure { "; Secure" } else { "" };
        let path = self.path;
        HeaderValue::try_from(format!(
            "{name}={value}; Path={path}; Max-Age={max_age_seconds}; HttpOnly; SameSite=Lax{secure}"
        ))
        .expect("cookie names and values are made of header characters")
    }

    /// Tells the browser to delete the cookie.
    pub fn clear(&self, name: &str) -> HeaderValue {
        self.set(name, "", 0)
    }
}

/// Signs values with a key of the installation, so that the server can trust what a
/// browser gives back. The value isn't secret: anyone who has the cookie can read it.
pub struct Signer(SecretBox<[u8; 32]>);

impl Signer {
    pub fn new(key: SecretBox<[u8; 32]>) -> Self {
        Self(key)
    }

    /// The value as JSON, then its signature, each in Base64 with a dot between them.
    pub fn sign(&self, value: &impl Serialize) -> String {
        let json = serde_json::to_vec(value).expect("the value can be JSON");
        let payload = BASE64_URL_SAFE_NO_PAD.encode(json);
        let signature = BASE64_URL_SAFE_NO_PAD.encode(self.mac(&payload).finalize().into_bytes());
        format!("{payload}.{signature}")
    }

    /// The value, if the text holds one that this key signed.
    pub fn verify<T: DeserializeOwned>(&self, signed: &str) -> Option<T> {
        let (payload, signature) = signed.split_once('.')?;
        let signature = BASE64_URL_SAFE_NO_PAD.decode(signature).ok()?;
        // Compares in constant time.
        self.mac(payload).verify_slice(&signature).ok()?;
        serde_json::from_slice(&BASE64_URL_SAFE_NO_PAD.decode(payload).ok()?).ok()
    }

    fn mac(&self, payload: &str) -> Hmac<Sha256> {
        let mut mac = <Hmac<Sha256> as KeyInit>::new_from_slice(self.0.expose_secret())
            .expect("HMAC takes a key of any length");
        mac.update(payload.as_bytes());
        mac
    }
}

#[cfg(test)]
mod tests {
    use axum::http::HeaderValue;

    use super::*;

    fn signer(byte: u8) -> Signer {
        Signer::new(SecretBox::new(Box::new([byte; 32])))
    }

    #[test]
    fn a_signed_value_is_read_back_only_with_the_same_key() {
        let signed = signer(1).sign(&"value");
        assert_eq!(
            signer(1).verify::<String>(&signed).as_deref(),
            Some("value")
        );
        assert_eq!(signer(2).verify::<String>(&signed), None);
    }

    #[test]
    fn a_changed_value_is_refused() {
        let signed = signer(1).sign(&"value");
        let (_, signature) = signed.split_once('.').unwrap();
        let other = BASE64_URL_SAFE_NO_PAD.encode(br#""other""#);
        assert_eq!(
            signer(1).verify::<String>(&format!("{other}.{signature}")),
            None
        );
        assert_eq!(signer(1).verify::<String>("no dot"), None);
    }

    #[test]
    fn finds_a_cookie_among_others() {
        let mut headers = HeaderMap::new();
        headers.append(COOKIE, HeaderValue::from_static("a=1; b=2"));
        headers.append(COOKIE, HeaderValue::from_static("c=3"));
        assert_eq!(read(&headers, "b"), Some("2"));
        assert_eq!(read(&headers, "c"), Some("3"));
        assert_eq!(read(&headers, "d"), None);
    }
}
