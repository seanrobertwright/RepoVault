fn main() {
    // Listing any command makes Tauri check all of them against the capability file. One
    // that isn't listed is refused.
    let commands = tauri_build::AppManifest::new().commands(&[
        "save_response",
        "import_database",
        "stream_scout_reply",
        "cancel_scout_reply",
        "answer_scout_approval",
        "check_for_update",
        "install_update",
        "update_settings",
        "set_automatic_updates",
    ]);
    let attributes = tauri_build::Attributes::new().app_manifest(commands);
    tauri_build::try_build(attributes).expect("the Tauri files are valid");
}
