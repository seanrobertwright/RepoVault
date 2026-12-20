//! Importing the database of RepoVault's web version into the desktop app, once.

mod common;

use std::{collections::BTreeMap, fs, path::Path};

use common::{connect, folder};
use repovault_core::{DataDir, Database, FieldKey, GitHubUser, MasterKey, OldFieldKey};
use secrecy::{ExposeSecret, SecretString};
use sqlx::{AssertSqlSafe, Connection};
use tempfile::TempDir;

const MIGRATE_DEPLOY: &str = include_str!("fixtures/migrate-deploy.sql");
const ONE_USER: &str = include_str!("fixtures/one-user.sql");
const SEVERAL_USERS: &str = concat!(
    include_str!("fixtures/one-user.sql"),
    include_str!("fixtures/several-users.sql")
);

/// `AI_ENCRYPTION_KEY`, a key, and what `encrypt` in the Next.js version's `src/lib/ai/encryption.ts` made of
/// them. The same example is in `old_fields.rs`.
const OLD_KEY: &str = "an old key that is 32 bytes long";
const PLAIN: &str = "a plain API value";
const MADE_BY_TYPESCRIPT: &str =
    "eLH1iQW7hT7FwD5WgW1/vw==:v4ZZqOgouYiEsRajjUXxOw==:4tuQErVQ83tHhOJllePJ25g=";

/// A web database whose rows are all still in its `-wal` file, as the web version leaves
/// it when it's killed. Returns the folder and the database file in it.
async fn web_database(tables: &str, data: &str) -> (TempDir, std::path::PathBuf) {
    let running = folder();
    let file = running.path().join("dev.db");
    let mut db = connect(&file).await;
    for sql in ["PRAGMA journal_mode = WAL", tables, data] {
        sqlx::raw_sql(AssertSqlSafe(sql.to_owned()))
            .execute(&mut db)
            .await
            .unwrap();
    }
    let killed = folder();
    for entry in fs::read_dir(running.path()).unwrap() {
        let entry = entry.unwrap();
        fs::copy(entry.path(), killed.path().join(entry.file_name())).unwrap();
    }
    db.close().await.unwrap();
    let wal = fs::metadata(killed.path().join("dev.db-wal")).unwrap();
    assert!(wal.len() > 0);
    let file = killed.path().join("dev.db");
    (killed, file)
}

/// Every file in the folder, with its bytes. Leaves out the `-shm` file, which SQLite
/// rebuilds, and the data folder's lock, which Windows doesn't let anyone read.
fn files(folder: &Path) -> BTreeMap<String, Vec<u8>> {
    fs::read_dir(folder)
        .unwrap()
        .map(|entry| entry.unwrap())
        .filter(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            !name.ends_with("-shm") && !name.ends_with(".lock")
        })
        .map(|entry| {
            let name = entry.file_name().into_string().unwrap();
            (name, fs::read(entry.path()).unwrap())
        })
        .collect()
}

struct Desktop {
    folder: TempDir,
    database: Database,
    key: FieldKey,
}

async fn desktop() -> Desktop {
    let folder = folder();
    let database = Database::open(DataDir::open(folder.path()).unwrap(), common::field_key())
        .await
        .unwrap();
    Desktop {
        folder,
        database,
        key: FieldKey::new(&MasterKey::generate()),
    }
}

impl Desktop {
    /// Imports a database that must be refused without a change to the chosen file, or a
    /// file left in the app's data folder, and returns why. The tests check the app's rows.
    async fn refusal(&self, source: &Path) -> String {
        let before = (names(self.folder.path()), files(source.parent().unwrap()));
        let error = self
            .database
            .import_web_database(source, None, &self.key)
            .await
            .unwrap_err()
            .to_string();
        let after = (names(self.folder.path()), files(source.parent().unwrap()));
        assert_eq!(before.0, after.0);
        assert!(before.1 == after.1, "the chosen file changed");
        error
    }

    async fn texts(&self, query: &str) -> Vec<String> {
        let mut db = connect(&self.folder.path().join("dev.db")).await;
        let texts = sqlx::query_scalar(AssertSqlSafe(query.to_owned()))
            .fetch_all(&mut db)
            .await
            .unwrap();
        db.close().await.unwrap();
        texts
    }
}

#[tokio::test]
async fn a_web_database_is_imported_with_the_changes_still_in_its_wal_file() {
    let (web, source) = web_database(MIGRATE_DEPLOY, ONE_USER).await;
    let before = files(web.path());
    let desktop = desktop().await;

    let imported = desktop
        .database
        .import_web_database(&source, None, &desktop.key)
        .await
        .unwrap();

    assert_eq!(imported.name.as_deref(), Some("Ada"));
    assert_eq!(imported.github_id, "1001");
    assert_eq!(
        desktop.texts("SELECT fullName FROM Repo ORDER BY id").await,
        ["ada/engine", "ada/notes"]
    );
    assert_eq!(
        desktop
            .texts("SELECT notes FROM Repo WHERE id = 'r1'")
            .await,
        ["why I saved it: it's \"good\" – ✓"]
    );
    assert_eq!(desktop.texts("SELECT name FROM Tag").await, ["maths"]);
    assert_eq!(
        desktop.texts("SELECT name FROM Collection").await,
        ["Favourites"]
    );
    // The original is never changed.
    assert!(files(web.path()) == before, "the web database changed");
}

#[tokio::test]
async fn a_database_with_several_users_is_refused() {
    let (_web, source) = web_database(MIGRATE_DEPLOY, SEVERAL_USERS).await;
    let desktop = desktop().await;

    let message = desktop.refusal(&source).await;

    assert!(message.contains("4 users"), "{message}");
    assert!(desktop.texts("SELECT id FROM User").await.is_empty());
}

#[tokio::test]
async fn a_database_with_another_schema_is_refused_with_the_differences() {
    let drifted = format!("{MIGRATE_DEPLOY} DROP INDEX Repo_userId_idx;");
    let (_web, source) = web_database(&drifted, ONE_USER).await;
    let desktop = desktop().await;

    let message = desktop.refusal(&source).await;

    assert!(message.contains("wasn't imported"), "{message}");
    assert!(
        message.contains("index Repo_userId_idx is missing"),
        "{message}"
    );
    // It isn't about the app's own database.
    assert!(!message.contains("data folder"), "{message}");
    assert!(desktop.texts("SELECT id FROM User").await.is_empty());
}

#[tokio::test]
async fn a_file_that_is_not_a_database_is_refused() {
    let web = folder();
    let source = web.path().join("notes.db");
    fs::write(&source, "not a database").unwrap();
    let desktop = desktop().await;

    let message = desktop.refusal(&source).await;

    assert!(message.contains("wasn't imported"), "{message}");
}

#[tokio::test]
async fn imported_github_tokens_and_sessions_are_dropped() {
    let (_web, source) = web_database(MIGRATE_DEPLOY, ONE_USER).await;
    let desktop = desktop().await;

    desktop
        .database
        .import_web_database(&source, None, &desktop.key)
        .await
        .unwrap();

    // The account stays linked, without its token.
    assert_eq!(
        desktop
            .texts("SELECT providerAccountId || coalesce(access_token, '') FROM Account")
            .await,
        ["1001"]
    );
    // The web version's sessions went with their table when the copy was brought up to
    // date.
    assert!(
        desktop
            .texts("SELECT name FROM sqlite_schema WHERE name = 'Session'")
            .await
            .is_empty()
    );
    assert!(
        desktop
            .texts("SELECT token_hash FROM auth_session")
            .await
            .is_empty()
    );
}

#[tokio::test]
async fn the_old_encryption_key_keeps_the_ai_key_and_without_it_the_key_is_not_set() {
    let rows = format!("{ONE_USER}UPDATE AISettings SET apiKey = '{MADE_BY_TYPESCRIPT}';");
    for (old_key, expected) in [(Some(OLD_KEY), Some(PLAIN)), (None, None)] {
        let (_web, source) = web_database(MIGRATE_DEPLOY, &rows).await;
        let desktop = desktop().await;

        let old_key = old_key.map(OldFieldKey::new);
        desktop
            .database
            .import_web_database(&source, old_key.as_ref(), &desktop.key)
            .await
            .unwrap();

        let settings = desktop
            .database
            .ai_settings("ada", &desktop.key)
            .await
            .unwrap();
        assert_eq!(settings.provider, "openai");
        assert_eq!(
            settings.api_key.as_ref().map(|key| key.expose_secret()),
            expected
        );
    }
}

/// The names of the files and folders in a folder. Leaves out the `-wal` and `-shm` files,
/// which SQLite makes when it likes.
fn names(folder: &Path) -> Vec<String> {
    let mut names: Vec<_> = fs::read_dir(folder)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| !name.ends_with("-wal") && !name.ends_with("-shm"))
        .collect();
    names.sort();
    names
}

#[tokio::test]
async fn an_import_that_fails_part_way_changes_nothing() {
    let (_web, good) = web_database(MIGRATE_DEPLOY, ONE_USER).await;
    let desktop = desktop().await;
    desktop
        .database
        .import_web_database(&good, None, &desktop.key)
        .await
        .unwrap();
    let rows = "SELECT fullName FROM Repo UNION ALL SELECT id FROM RepoTag ORDER BY 1";
    let before = (desktop.texts(rows).await, names(desktop.folder.path()));

    // A row whose tag is missing passes every check, and fails only when the rows are
    // copied, after the app's own rows were deleted.
    let broken = format!(
        "PRAGMA foreign_keys = OFF; {ONE_USER}
         INSERT INTO RepoTag (id, repoId, tagId) VALUES ('orphan', 'r1', 'no-such-tag');"
    );
    let (_web, source) = web_database(MIGRATE_DEPLOY, &broken).await;
    let message = desktop
        .database
        .import_web_database(&source, None, &desktop.key)
        .await
        .unwrap_err()
        .to_string();

    assert!(message.contains("wasn't imported"), "{message}");
    let after = (desktop.texts(rows).await, names(desktop.folder.path()));
    assert_eq!(after, before);
}

fn account(id: i64, login: &str) -> GitHubUser {
    GitHubUser {
        id,
        login: login.to_owned(),
        name: None,
        email: None,
        avatar_url: None,
    }
}

#[tokio::test]
async fn only_the_imported_account_may_sign_in_and_it_becomes_the_owner_of_the_data() {
    let (_web, source) = web_database(MIGRATE_DEPLOY, ONE_USER).await;
    let desktop = desktop().await;
    let imported = desktop
        .database
        .import_web_database(&source, None, &desktop.key)
        .await
        .unwrap();
    assert_eq!(
        desktop.database.pending_import().await.unwrap(),
        Some(imported)
    );
    let token: SecretString = "gho_new_token".to_owned().into();

    let grace = desktop
        .database
        .sign_in_owner(&account(2002, "grace"), &token, "repo")
        .await
        .unwrap();
    assert_eq!(grace, None);
    assert_eq!(desktop.texts("SELECT id FROM User").await, ["ada"]);
    assert!(
        desktop
            .texts("SELECT github_id FROM desktop_owner")
            .await
            .is_empty()
    );

    let ada = desktop
        .database
        .sign_in_owner(&account(1001, "ada"), &token, "repo")
        .await
        .unwrap();
    assert_eq!(ada.as_deref(), Some("ada"));
    assert_eq!(
        desktop.texts("SELECT github_id FROM desktop_owner").await,
        ["1001"]
    );
    assert_eq!(desktop.database.pending_import().await.unwrap(), None);
    // The new token is the account's.
    assert_eq!(
        desktop
            .database
            .github_token("ada")
            .await
            .unwrap()
            .unwrap()
            .expose_secret(),
        "gho_new_token"
    );
}

#[tokio::test]
async fn an_app_with_an_owner_imports_nothing() {
    let desktop = desktop().await;
    let token: SecretString = "gho_token".to_owned().into();
    desktop
        .database
        .sign_in_owner(&account(3003, "linus"), &token, "repo")
        .await
        .unwrap()
        .unwrap();
    let (_web, source) = web_database(MIGRATE_DEPLOY, ONE_USER).await;

    let message = desktop
        .database
        .import_web_database(&source, None, &desktop.key)
        .await
        .unwrap_err()
        .to_string();

    assert!(message.contains("already has an owner"), "{message}");
    assert_eq!(desktop.texts("SELECT name FROM User").await, ["linus"]);
    assert!(desktop.texts("SELECT id FROM Repo").await.is_empty());
}

#[tokio::test]
async fn a_pending_import_can_be_discarded_to_start_fresh() {
    let (_web, source) = web_database(MIGRATE_DEPLOY, ONE_USER).await;
    let desktop = desktop().await;
    assert!(!desktop.database.discard_import().await.unwrap());
    desktop
        .database
        .import_web_database(&source, None, &desktop.key)
        .await
        .unwrap();

    assert!(desktop.database.discard_import().await.unwrap());

    assert_eq!(desktop.database.pending_import().await.unwrap(), None);
    for table in ["User", "Account", "Repo", "Tag", "ai_settings"] {
        let rows = desktop
            .texts(&format!("SELECT count(*) || '' FROM \"{table}\""))
            .await;
        assert_eq!(rows, ["0"], "{table}");
    }
    // Any account can now set the app up.
    let token: SecretString = "gho_token".to_owned().into();
    let grace = desktop
        .database
        .sign_in_owner(&account(2002, "grace"), &token, "repo")
        .await
        .unwrap();
    assert!(grace.is_some());
}

#[tokio::test]
async fn an_import_that_its_account_signed_in_to_can_not_be_discarded() {
    let (_web, source) = web_database(MIGRATE_DEPLOY, ONE_USER).await;
    let desktop = desktop().await;
    desktop
        .database
        .import_web_database(&source, None, &desktop.key)
        .await
        .unwrap();
    let token: SecretString = "gho_token".to_owned().into();
    desktop
        .database
        .sign_in_owner(&account(1001, "ada"), &token, "repo")
        .await
        .unwrap()
        .unwrap();

    assert!(!desktop.database.discard_import().await.unwrap());
    assert_eq!(
        desktop.texts("SELECT fullName FROM Repo ORDER BY id").await,
        ["ada/engine", "ada/notes"]
    );
}

#[tokio::test]
async fn an_import_still_waits_for_its_account_after_a_restart() {
    let (_web, source) = web_database(MIGRATE_DEPLOY, ONE_USER).await;
    let desktop = desktop().await;
    let imported = desktop
        .database
        .import_web_database(&source, None, &desktop.key)
        .await
        .unwrap();
    let Desktop {
        folder, database, ..
    } = desktop;
    database.close().await;
    drop(database);

    let database = Database::open(DataDir::open(folder.path()).unwrap(), common::field_key())
        .await
        .unwrap();
    assert_eq!(database.pending_import().await.unwrap(), Some(imported));
    let token: SecretString = "gho_token".to_owned().into();
    let grace = database
        .sign_in_owner(&account(2002, "grace"), &token, "repo")
        .await
        .unwrap();
    assert_eq!(grace, None);
}

/// The desktop app runs the import on a task of its own.
#[tokio::test]
async fn an_import_can_run_on_a_task_of_its_own() {
    let (_web, source) = web_database(MIGRATE_DEPLOY, ONE_USER).await;
    let Desktop {
        folder: _folder,
        database,
        key,
    } = desktop().await;
    let imported =
        tokio::spawn(async move { database.import_web_database(&source, None, &key).await })
            .await
            .unwrap()
            .unwrap();
    assert_eq!(imported.github_id, "1001");
}
