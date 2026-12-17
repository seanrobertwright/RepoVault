//! Where a link in the window goes.

use repovault_desktop::Destination::{self, App, Browser, Nowhere};

#[test]
fn only_the_apps_own_pages_open_in_the_window_and_only_web_and_mail_links_outside_it() {
    for (address, expected) in [
        ("http://app.localhost/", App),
        ("http://app.localhost/rust-lang/rust?tab=readme#usage", App),
        ("https://github.com/login", Browser),
        ("http://example.com/", Browser),
        ("mailto:someone@example.com", Browser),
        // These only look like the app's own.
        ("http://app.localhost.example.com/", Browser),
        ("http://app.example.com/", Browser),
        ("http://app.localhost:8080/", Browser),
        ("http://app.localhost@example.com/", Browser),
        ("file:///C:/Windows/System32/calc.exe", Nowhere),
        ("ms-settings:privacy", Nowhere),
        ("javascript:alert(1)", Nowhere),
        ("data:text/html,hello", Nowhere),
        ("blob:http://app.localhost/8c1d", Nowhere),
        ("about:blank", Nowhere),
        ("tauri://localhost/", Nowhere),
    ] {
        let url = address.parse().unwrap();
        assert_eq!(Destination::of(&url), expected, "{address}");
    }
}

#[test]
fn the_origin_the_api_accepts_is_the_windows_own() {
    let origin = repovault_server::DESKTOP_ORIGIN.parse().unwrap();
    assert_eq!(Destination::of(&origin), App);
}
