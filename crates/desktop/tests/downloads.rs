//! Files that WebView2 downloads, as it reports them: a failed one comes without its path.

use std::fs;

use repovault_desktop::Downloads;
use tauri::Url;

#[test]
fn a_failed_download_leaves_no_file_and_a_finished_one_stays() {
    let folder = tempfile::tempdir().unwrap();
    let downloads = Downloads::new(folder.path().to_owned());
    let (good, bad): (Url, Url) = (
        "blob:http://app.localhost/good".parse().unwrap(),
        "blob:http://app.localhost/bad".parse().unwrap(),
    );

    let kept = downloads.start(&good, "report.csv").unwrap();
    let failed = downloads.start(&bad, "report.csv").unwrap();
    assert_ne!(kept, failed);
    fs::write(&kept, "content").unwrap();

    assert!(!downloads.finish(&good, true));
    assert!(downloads.finish(&bad, false));
    assert!(kept.exists() && !failed.exists());
}

#[test]
fn a_download_that_was_never_started_has_not_failed() {
    let folder = tempfile::tempdir().unwrap();
    let downloads = Downloads::new(folder.path().to_owned());
    // WebView2 also reports the ones that the app refused.
    assert!(!downloads.finish(&"blob:http://app.localhost/x".parse().unwrap(), false));
}
