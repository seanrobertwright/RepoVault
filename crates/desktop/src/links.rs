use tauri::Url;

/// The app's own address. On Windows, a page under `app://localhost` has this one instead.
const APP: &str = "http://app.localhost/";

pub fn app_url() -> Url {
    APP.parse().expect("an address")
}
