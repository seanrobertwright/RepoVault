//! The master key, and the fields encrypted with a key derived from it.
//!
//! The expected values come from Node's own `crypto` module, not from this code.

use base64::{Engine, prelude::BASE64_STANDARD};
use repovault_core::{FieldKey, MasterKey};
use secrecy::ExposeSecret;

/// The bytes 0 to 31.
const MASTER_KEY: &str = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"; // gitleaks:allow

fn master_key() -> MasterKey {
    MasterKey::parse(MASTER_KEY).unwrap()
}

#[test]
fn the_cookie_key_is_derived_from_the_master_key() {
    // hkdfSync("sha256", masterKey, "", "repovault/cookie-signing", 32)
    assert_eq!(
        hex::encode(master_key().cookie_key().expose_secret()),
        "929be30c8ffa5e5a1e60a13fa926cb30e61ef090e23e5ca9a6a6cac57f977334" // gitleaks:allow
    );
}

#[test]
fn fields_are_read_with_their_own_derived_key() {
    // The key is hkdfSync("sha256", masterKey, "", "repovault/field-encryption", 32), and
    // the IV is the bytes 0 to 15.
    let stored = "AAECAwQFBgcICQoLDA0ODw==:0/B5dFhyxHnyFsPJ9UhHpg==:uoyLza3NbSNXEokZldgcFe8=";
    let value = FieldKey::new(&master_key()).decrypt(stored).unwrap();
    assert_eq!(value.expose_secret(), "a plain API value");
}

#[test]
fn an_encrypted_field_has_the_stored_format_and_can_be_read_again() {
    let key = FieldKey::new(&master_key());
    let stored = key.encrypt("clé 🔑");

    let lengths: Vec<_> = stored
        .split(':')
        .map(|part| BASE64_STANDARD.decode(part).unwrap().len())
        .collect();
    assert_eq!(lengths, [16, 16, "clé 🔑".len()], "{stored}");
    assert_eq!(key.decrypt(&stored).unwrap().expose_secret(), "clé 🔑");
    assert_ne!(key.encrypt("clé 🔑"), stored, "each one has its own IV");
}

#[test]
fn an_empty_field_is_stored_empty_and_is_not_set() {
    let key = FieldKey::new(&master_key());
    assert_eq!(key.encrypt(""), "");
    assert!(key.decrypt("").is_none());
}

#[test]
fn a_field_that_cannot_be_decrypted_is_not_set() {
    let key = FieldKey::new(&master_key());
    for stored in [
        "a plain API value",
        ":::",
        "AAECAwQFBgcICQoLDA0ODw==:0/B5dFhyxHnyFsPJ9UhHpg==",
        // A 12-byte IV, a 15-byte tag, and text that isn't Base64.
        "AAECAwQFBgcICQoL:0/B5dFhyxHnyFsPJ9UhHpg==:uoyLza3NbSNXEokZldgcFe8=",
        "AAECAwQFBgcICQoLDA0ODw==:0/B5dFhyxHnyFsPJ9UhH:uoyLza3NbSNXEokZldgcFe8=",
        "AAECAwQFBgcICQoLDA0ODw==:0/B5dFhyxHnyFsPJ9UhHpg==:é",
        // One changed character in the IV, the tag and the encrypted value.
        "BAECAwQFBgcICQoLDA0ODw==:0/B5dFhyxHnyFsPJ9UhHpg==:uoyLza3NbSNXEokZldgcFe8=",
        "AAECAwQFBgcICQoLDA0ODw==:1/B5dFhyxHnyFsPJ9UhHpg==:uoyLza3NbSNXEokZldgcFe8=",
        "AAECAwQFBgcICQoLDA0ODw==:0/B5dFhyxHnyFsPJ9UhHpg==:voyLza3NbSNXEokZldgcFe8=",
        // Made with another key.
        "eLH1iQW7hT7FwD5WgW1/vw==:v4ZZqOgouYiEsRajjUXxOw==:4tuQErVQ83tHhOJllePJ25g=",
    ] {
        assert!(key.decrypt(stored).is_none(), "{stored}");
    }
}

#[test]
fn a_master_key_of_the_wrong_length_or_form_is_refused_without_showing_it() {
    for text in [
        "",
        &MASTER_KEY[..62],
        &MASTER_KEY[..63],
        &format!("{MASTER_KEY}20"),
        &MASTER_KEY.replace("1f", "1g"),
        &MASTER_KEY.replace("1f", "é"),
        &MASTER_KEY.replace("00", "+0"),
    ] {
        let error = MasterKey::parse(text).unwrap_err();
        assert_eq!(
            error.to_string(),
            "a master key must be 64 hexadecimal digits"
        );
        assert_eq!(format!("{error:?}"), "InvalidMasterKey");
    }
}

#[test]
fn keys_and_decrypted_values_are_hidden_from_debug_output() {
    let master_key = master_key();
    let field_key = FieldKey::new(&master_key);
    let value = field_key.decrypt(&field_key.encrypt("a plain API value"));
    let cookie_key = master_key.cookie_key();
    assert_eq!(
        format!("{master_key:?} {field_key:?} {cookie_key:?} {value:?}"),
        "MasterKey(SecretBox<[u8; 32]>([REDACTED])) FieldKey(AesGcm { .. }) \
         SecretBox<[u8; 32]>([REDACTED]) Some(SecretBox<str>([REDACTED]))"
    );
}

#[test]
fn a_new_master_key_is_random_and_can_be_kept_as_text() {
    let master_key = MasterKey::generate();
    let kept = master_key.to_text();
    assert_ne!(
        kept.expose_secret(),
        MasterKey::generate().to_text().expose_secret()
    );

    let stored = FieldKey::new(&master_key).encrypt("a plain API value");
    let same_key = MasterKey::parse(kept.expose_secret()).unwrap();
    let value = FieldKey::new(&same_key).decrypt(&stored).unwrap();
    assert_eq!(value.expose_secret(), "a plain API value");
}
