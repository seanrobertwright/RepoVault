//! The desktop GitHub OAuth App: built into the program, and replaceable in development.

use std::collections::HashMap;

use repovault_desktop::{BuiltIn, github_app};
use secrecy::ExposeSecret;

const BUILT_IN: BuiltIn = BuiltIn {
    client_id: Some("built-in-id"),
    client_secret: Some("built-in-secret"),
};

/// The client ID and secret that apply, with these variables set.
fn app(
    built_in: BuiltIn,
    variables: &[(&str, &str)],
    development: bool,
) -> Option<(String, String)> {
    let variables: HashMap<_, _> = variables
        .iter()
        .map(|(name, value)| ((*name).to_owned(), (*value).to_owned()))
        .collect();
    github_app(built_in, |name| variables.get(name).cloned(), development)
        .map(|app| (app.client_id, app.client_secret.expose_secret().to_owned()))
}

fn pair(id: &str, secret: &str) -> Option<(String, String)> {
    Some((id.to_owned(), secret.to_owned()))
}

const OVERRIDES: [(&str, &str); 2] = [
    ("REPOVAULT_DESKTOP_GITHUB_CLIENT_ID", "dev-id"),
    ("REPOVAULT_DESKTOP_GITHUB_CLIENT_SECRET", "dev-secret"),
];

#[test]
fn a_release_uses_the_credentials_it_was_built_with() {
    assert_eq!(
        app(BUILT_IN, &[], false),
        pair("built-in-id", "built-in-secret")
    );
    // The variables can't send a release's sign-in to another app.
    assert_eq!(
        app(BUILT_IN, &OVERRIDES, false),
        pair("built-in-id", "built-in-secret")
    );
}

#[test]
fn a_development_build_takes_them_from_the_variables_too() {
    assert_eq!(
        app(BUILT_IN, &OVERRIDES, true),
        pair("dev-id", "dev-secret")
    );
    assert_eq!(
        app(BUILT_IN, &[], true),
        pair("built-in-id", "built-in-secret")
    );
    let none = BuiltIn {
        client_id: None,
        client_secret: None,
    };
    assert_eq!(app(none, &OVERRIDES, true), pair("dev-id", "dev-secret"));
    // An empty variable doesn't count.
    let empty = [
        OVERRIDES[0],
        ("REPOVAULT_DESKTOP_GITHUB_CLIENT_SECRET", " "),
    ];
    assert_eq!(
        app(BUILT_IN, &empty, true),
        pair("dev-id", "built-in-secret")
    );
}

#[test]
fn without_both_there_is_no_app() {
    let none = BuiltIn {
        client_id: None,
        client_secret: None,
    };
    assert_eq!(app(none, &[], false), None);
    assert_eq!(app(none, &OVERRIDES, false), None);
    let half = BuiltIn {
        client_id: Some("built-in-id"),
        client_secret: Some(""),
    };
    assert_eq!(app(half, &[], false), None);
    assert_eq!(app(half, &OVERRIDES[..1], true), None);
}
