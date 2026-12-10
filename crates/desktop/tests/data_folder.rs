use std::{env, path::Path};

use repovault_desktop::data_folder;
use tauri::test::mock_builder;

fn folder(variable: Option<&str>) -> Result<std::path::PathBuf, String> {
    let app = mock_builder().build(repovault_desktop::context()).unwrap();
    data_folder(app.handle(), variable.map(Into::into)).map_err(|error| error.to_string())
}

#[test]
fn the_data_is_in_the_apps_local_folder() {
    // Not the one in `APPDATA`, which can follow the user to other computers.
    let local = env::var("LOCALAPPDATA").unwrap();
    let expected = Path::new(&local).join("com.repovault.desktop");
    assert_eq!(folder(None), Ok(expected));
}

#[test]
fn the_variable_names_another_folder() {
    assert_eq!(folder(Some(r"D:\Data")), Ok(r"D:\Data".into()));
    let error = folder(Some(" ")).unwrap_err();
    assert!(error.starts_with("REPOVAULT_DATA_DIR is empty."), "{error}");
}
