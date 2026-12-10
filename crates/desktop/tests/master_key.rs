//! The master key in Windows Credential Manager. Each test has its own credential there,
//! and removes it.

use std::process::Command;

use keyring_core::{Entry, api::CredentialStoreApi};
use repovault_desktop::master_key;
use secrecy::ExposeSecret;
use windows_native_keyring_store::Store;

struct Credential {
    service: String,
}

impl Credential {
    fn new(test: &str) -> Self {
        let service = format!("repovault-test-{test}-{}", std::process::id());
        Self { service }
    }

    fn entry(&self) -> Entry {
        let store = Store::new().unwrap();
        store.build(&self.service, "master-key", None).unwrap()
    }
}

impl Drop for Credential {
    fn drop(&mut self) {
        self.entry().delete_credential().ok();
    }
}

#[test]
fn the_first_start_makes_a_key_and_later_ones_read_it() {
    let credential = Credential::new("first");
    let key = master_key(&credential.service).unwrap().to_text();
    assert_eq!(
        credential.entry().get_password().unwrap(),
        key.expose_secret()
    );
    let again = master_key(&credential.service).unwrap().to_text();
    assert_eq!(again.expose_secret(), key.expose_secret());

    // As Windows itself lists it.
    let name = format!("master-key.{}", credential.service);
    let list = Command::new("cmdkey").arg("/list").output().unwrap();
    assert!(String::from_utf8_lossy(&list.stdout).contains(&name));

    // Like the data folder, it stays on this computer.
    let attributes = credential.entry().get_attributes().unwrap();
    assert_eq!(attributes["persistence"], "Local");
}

#[test]
fn a_damaged_key_is_refused_and_left_as_it_is() {
    let credential = Credential::new("damaged");
    credential.entry().set_password("0001").unwrap();

    let error = master_key(&credential.service).unwrap_err().to_string();
    let name = format!("master-key.{}", credential.service);
    assert!(error.contains(&name) && !error.contains("0001"), "{error}");
    assert_eq!(credential.entry().get_password().unwrap(), "0001");
}
