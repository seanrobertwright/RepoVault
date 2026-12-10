fn main() {
    // Tauri checks the capability file only for the commands listed here.
    let commands = tauri_build::AppManifest::new().commands(&["save_response"]);
    let attributes = tauri_build::Attributes::new().app_manifest(commands);
    tauri_build::try_build(attributes).expect("the Tauri files are valid");
}
