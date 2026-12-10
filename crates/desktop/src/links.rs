use repovault_server::DESKTOP_HOST;
use tauri::Url;

use crate::SCHEME;

/// The app's own address. On Windows, a page under `app://localhost` has
/// `http://app.localhost` instead.
pub fn app_url() -> Url {
    let address = format!("http://{SCHEME}.{DESKTOP_HOST}/");
    address.parse().expect("an address")
}

/// Where a link opens.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Destination {
    /// In the window.
    App,
    /// In the program that the user chose for the web or for mail.
    Browser,
    Nowhere,
}

impl Destination {
    pub fn of(url: &Url) -> Self {
        if is_from_app(url) && url.scheme() != "blob" {
            return Self::App;
        }
        match url.scheme() {
            "http" | "https" | "mailto" => Self::Browser,
            _ => Self::Nowhere,
        }
    }
}

/// Whether the address is the app's own, or data that one of its pages made.
pub fn is_from_app(url: &Url) -> bool {
    url.origin() == app_url().origin()
}

/// Opens a link outside the app, if it may open there.
pub fn open_outside(url: Url) {
    if Destination::of(&url) != Destination::Browser {
        tracing::warn!(scheme = url.scheme(), "A link was blocked");
        return;
    }
    // Windows can take a while to start the program.
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(error) = open::that_detached(url.as_str()) {
            tracing::error!(%error, "A link couldn't be opened");
        }
    });
}
