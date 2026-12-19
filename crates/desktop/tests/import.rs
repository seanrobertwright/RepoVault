//! Importing the web version's database from the sign-in page, through the app's own
//! command, with a stand-in for the system's file dialog.

use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use repovault_core::{DataDir, Database, FieldKey, GitHubUser, MasterKey};
use repovault_desktop::{FilePicker, Import};
use secrecy::SecretString;
use serde_json::{Value, json};
use tauri::{
    WebviewUrl, WebviewWindowBuilder,
    async_runtime::block_on,
    test::{INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder},
    webview::InvokeRequest,
};
use tempfile::TempDir;

const PAGE: &str = "http://app.localhost/login";

/// The file dialog, which gives the file the test chose, and counts how often it opened.
struct Dialog {
    file: Option<PathBuf>,
    opened: Mutex<usize>,
}

impl FilePicker for Dialog {
    fn pick_database(&self) -> Option<PathBuf> {
        *self.opened.lock().unwrap() += 1;
        self.file.clone()
    }
}

struct App {
    app: tauri::App<MockRuntime>,
    database: Database,
    dialog: Arc<Dialog>,
    _folder: TempDir,
}

fn app(file: Option<PathBuf>) -> App {
    let folder = tempfile::tempdir().unwrap();
    let database = block_on(Database::open(
        DataDir::open(folder.path()).unwrap(),
        repovault_core::FieldKey::new(&repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap()),
    ))
    .unwrap();
    let dialog = Arc::new(Dialog {
        file,
        opened: Mutex::new(0),
    });
    let app = repovault_desktop::configure(mock_builder())
        .build(repovault_desktop::context())
        .unwrap();
    tauri::Manager::manage(
        &app,
        Import::new(
            database.clone(),
            FieldKey::new(&MasterKey::generate()),
            dialog.clone(),
        ),
    );
    App {
        app,
        database,
        dialog,
        _folder: folder,
    }
}

impl App {
    fn import(&self, arguments: Value) -> Result<Value, Value> {
        self.import_in("main", arguments)
    }

    fn import_in(&self, label: &str, arguments: Value) -> Result<Value, Value> {
        let address = WebviewUrl::CustomProtocol(PAGE.parse().unwrap());
        let window = WebviewWindowBuilder::new(&self.app, label, address)
            .build()
            .unwrap();
        let request = InvokeRequest {
            cmd: "import_database".into(),
            callback: tauri::ipc::CallbackFn(0),
            error: tauri::ipc::CallbackFn(1),
            url: PAGE.parse().unwrap(),
            body: arguments.into(),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_owned(),
        };
        get_ipc_response(&window, request).map(|body| body.deserialize().unwrap())
    }
}

/// Makes a database of the web version in the folder, which these people signed in to.
fn web_database(folder: &Path, people: &[(i64, &str)]) -> PathBuf {
    block_on(async {
        let database = Database::open(
            DataDir::open(folder).unwrap(),
            repovault_core::FieldKey::new(
                &repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap(),
            ),
        )
        .await
        .unwrap();
        let token: SecretString = "gho_web_token".to_owned().into();
        for (id, name) in people {
            let account = GitHubUser {
                id: *id,
                login: name.to_lowercase(),
                name: Some((*name).to_owned()),
                email: None,
                avatar_url: None,
            };
            database
                .sign_in_with_github(&account, &token, "repo")
                .await
                .unwrap()
                .unwrap();
        }
        database.close().await;
    });
    folder.join("dev.db")
}

#[test]
fn the_chosen_web_database_is_imported() {
    let web = tempfile::tempdir().unwrap();
    let file = web_database(web.path(), &[(1001, "Ada")]);
    let app = app(Some(file));

    let imported = app.import(json!({ "aiEncryptionKey": null })).unwrap();

    assert_eq!(imported, json!({ "name": "Ada" }));
    let pending = block_on(app.database.pending_import()).unwrap().unwrap();
    assert_eq!(pending.github_id, "1001");
}

#[test]
fn closing_the_dialog_imports_nothing() {
    let app = app(None);

    assert_eq!(app.import(json!({})).unwrap(), Value::Null);

    assert_eq!(*app.dialog.opened.lock().unwrap(), 1);
    assert_eq!(block_on(app.database.pending_import()).unwrap(), None);
}

#[test]
fn a_refused_database_is_explained() {
    let web = tempfile::tempdir().unwrap();
    let file = web_database(web.path(), &[(1001, "Ada"), (2002, "Grace")]);
    let app = app(Some(file));

    let error = app.import(json!({})).unwrap_err();

    assert_eq!(
        error,
        json!({ "error": "The database wasn't imported, and nothing changed: it has 2 users, \
                          and only a database with one user can be imported." })
    );
}

#[test]
fn an_app_with_an_owner_does_not_ask_for_a_file() {
    let web = tempfile::tempdir().unwrap();
    let file = web_database(web.path(), &[(1001, "Ada")]);
    let app = app(Some(file));
    let token: SecretString = "gho_token".to_owned().into();
    let owner = GitHubUser {
        id: 3003,
        login: "linus".to_owned(),
        name: None,
        email: None,
        avatar_url: None,
    };
    block_on(app.database.sign_in_owner(&owner, &token, "repo"))
        .unwrap()
        .unwrap();

    let error = app.import(json!({})).unwrap_err();

    assert_eq!(
        error,
        json!({ "error": "The database wasn't imported, and nothing changed: this RepoVault \
                          already has an owner." })
    );
    assert_eq!(*app.dialog.opened.lock().unwrap(), 0);
}

#[test]
fn only_the_main_window_may_import() {
    let web = tempfile::tempdir().unwrap();
    let file = web_database(web.path(), &[(1001, "Ada")]);
    let app = app(Some(file));

    let error = app.import_in("other", json!({})).unwrap_err();

    assert!(
        error
            .as_str()
            .is_some_and(|text| text.contains("not allowed")),
        "{error}"
    );
    assert_eq!(*app.dialog.opened.lock().unwrap(), 0);
}
