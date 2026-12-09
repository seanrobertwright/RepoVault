fn main() {
    // Without an app manifest, app commands bypass capabilities entirely.
    // Declaring them generates `allow-<cmd>` permissions the capability must grant.
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["ping", "stream"])),
    )
    .expect("tauri build");
}
