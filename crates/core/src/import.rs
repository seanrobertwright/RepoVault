//! Importing the database of RepoVault's web version into the desktop app, once.
//!
//! The chosen file is copied, with its `-wal` and `-journal` files, into a folder of its
//! own in the data folder, so the original is never opened or changed. The copy is brought
//! up to date and checked, then every row moves into the app's database in one
//! transaction, so an import that fails or is cut short changes nothing. Until the
//! imported GitHub account signs in and becomes the owner, `desktop_import` names it.

use std::{
    ffi::OsString,
    fs, io,
    path::{Path, PathBuf},
};

use sqlx::{AssertSqlSafe, Connection, SqliteConnection};

use crate::{
    Database, Error, FieldKey, OldFieldKey, date::Timestamp, migrations::bring_copy_up_to_date,
};

/// An imported database's user, whose GitHub account must sign in next to own it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PendingImport {
    pub name: Option<String>,
    /// The numeric ID of the user's linked GitHub account.
    pub github_id: String,
}

/// What the import leaves behind in the data folder while it runs.
const STAGING_PREFIX: &str = "import-";

/// The tables that hold no data to import or discard: SQLite's own and the migration
/// history.
const NOT_COPIED: &str = r"name NOT LIKE 'sqlite\_%' ESCAPE '\' AND name <> '_sqlx_migrations'";

impl Database {
    /// Imports the web version's database at `source`, which must have one user with a
    /// linked GitHub account. Returns that user.
    pub async fn import_web_database(
        &self,
        source: &Path,
        old_key: Option<&OldFieldKey>,
        key: &FieldKey,
    ) -> Result<PendingImport, Error> {
        // Checked again when the rows are copied.
        self.check_import_allowed().await?;
        let staging = tempfile::Builder::new()
            .prefix(STAGING_PREFIX)
            .tempdir_in(self.folder())
            .map_err(|source| Error::DataDirNotWritable {
                path: self.folder().to_owned(),
                source,
            })?;
        let copy = staging.path().join("import.db");
        copy_with_journals(source, &copy)
            .map_err(|error| refused(&format!("it can't be copied: {error}")))?;
        let candidate = check_copy(&copy).await.map_err(as_refusal)?;
        prepare(&copy, old_key, key).await?;

        let mut db = self.pool().acquire().await?.detach();
        let copied = copy_attached(&mut db, &copy, &candidate).await;
        db.close().await?;
        copied.map_err(|error| match error {
            Error::ImportRefused(_) => error,
            error => refused(&format!("its rows couldn't be copied: {error}")),
        })?;
        Ok(candidate.pending)
    }

    /// Refuses an import, which is allowed only while no GitHub account owns the app.
    pub async fn check_import_allowed(&self) -> Result<(), Error> {
        if self.has_owner().await? {
            return Err(owned());
        }
        Ok(())
    }

    /// Whether a GitHub account owns the desktop app.
    pub async fn has_owner(&self) -> Result<bool, Error> {
        has_owner(&mut *self.pool().acquire().await?).await
    }

    /// Deletes the imported data whose GitHub account hasn't signed in yet, so that the app
    /// starts fresh. Returns `false`, and changes nothing, when there is no such import.
    pub async fn discard_import(&self) -> Result<bool, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let pending: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM desktop_import)")
            .fetch_one(&mut *transaction)
            .await?;
        if !pending || has_owner(&mut transaction).await? {
            transaction.rollback().await?;
            return Ok(false);
        }
        // An app without an owner holds nothing but the import.
        clear_tables(&mut transaction).await?;
        transaction.commit().await?;
        Ok(true)
    }

    /// The imported database whose GitHub account hasn't signed in yet, if there is one.
    pub async fn pending_import(&self) -> Result<Option<PendingImport>, Error> {
        let found: Option<(String, Option<String>)> = sqlx::query_as(
            r#"SELECT i.github_id, u.name FROM desktop_import i JOIN "User" u ON u.id = i.user_id"#,
        )
        .fetch_optional(self.pool())
        .await?;
        Ok(found.map(|(github_id, name)| PendingImport { name, github_id }))
    }
}

/// Copies the database file, and the files next to it that hold changes not yet in it.
fn copy_with_journals(source: &Path, copy: &Path) -> io::Result<()> {
    fs::copy(source, copy)?;
    for suffix in ["-wal", "-journal"] {
        match fs::copy(with_suffix(source, suffix), with_suffix(copy, suffix)) {
            Ok(_) => {}
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

fn with_suffix(file: &Path, suffix: &str) -> PathBuf {
    let mut name = OsString::from(file.as_os_str());
    name.push(suffix);
    name.into()
}

/// The one user of a checked copy, who becomes the pending import.
struct ImportCandidate {
    user_id: String,
    pending: PendingImport,
}

/// Brings the copy up to date, then checks it.
async fn check_copy(copy: &Path) -> Result<ImportCandidate, Error> {
    // sqlx's migrator makes a future that the compiler can't prove `Send`, so it runs on a
    // thread of its own, and the import can still run on any task.
    let file = copy.to_owned();
    let runtime = tokio::runtime::Handle::current();
    tokio::task::spawn_blocking(move || runtime.block_on(bring_copy_up_to_date(&file)))
        .await
        .map_err(|error| refused(&format!("it couldn't be brought up to date: {error}")))??;
    check(copy).await
}

/// Attaches the copy to the connection, copies its rows, and detaches it again.
async fn copy_attached(
    db: &mut SqliteConnection,
    copy: &Path,
    candidate: &ImportCandidate,
) -> Result<(), Error> {
    let path = copy
        .to_str()
        .ok_or_else(|| refused("its path isn't valid Unicode"))?;
    sqlx::query("ATTACH DATABASE ? AS import")
        .bind(path)
        .execute(&mut *db)
        .await?;
    let copied = copy_rows(db, candidate).await;
    sqlx::query("DETACH DATABASE import")
        .execute(&mut *db)
        .await?;
    copied
}

/// Checks that the copy has one user with a linked GitHub account, and returns them.
async fn check(copy: &Path) -> Result<ImportCandidate, Error> {
    let options = sqlx::sqlite::SqliteConnectOptions::new().filename(copy);
    let mut db = SqliteConnection::connect_with(&options).await?;
    // The GitHub ID comes from the linked account, because the web version never filled
    // `User.githubId`.
    let users: Vec<(String, Option<String>, Option<String>)> = sqlx::query_as(
        r#"SELECT u.id, u.name,
                  (SELECT providerAccountId FROM Account
                   WHERE userId = u.id AND provider = 'github' ORDER BY rowid LIMIT 1)
           FROM "User" u
           LIMIT 2"#,
    )
    .fetch_all(&mut db)
    .await?;
    let count: i64 = sqlx::query_scalar(r#"SELECT count(*) FROM "User""#)
        .fetch_one(&mut db)
        .await?;
    db.close().await?;
    match <[_; 1]>::try_from(users) {
        Ok([(user_id, name, Some(github_id))]) => Ok(ImportCandidate {
            user_id,
            pending: PendingImport { name, github_id },
        }),
        Ok(_) => Err(refused(
            "its user has no linked GitHub account, so no account could sign in to it",
        )),
        Err(_) if count == 0 => Err(refused("it has no user")),
        Err(_) => Err(refused(&format!(
            "it has {count} users, and only a database with one user can be imported"
        ))),
    }
}

/// Says why the copy can't be imported, rather than what is wrong with the app's database.
fn as_refusal(error: Error) -> Error {
    match error {
        Error::ImportRefused(_) => error,
        Error::UnexpectedSchema { differences, .. } => refused(&format!(
            "it doesn't have the tables this version of RepoVault expects. If an older version \
             made it, first start the newest 1.x version with it. The differences are:\n- {}",
            differences.join("\n- ")
        )),
        Error::NewerDatabase(_) => refused("a newer version of RepoVault has used it"),
        other => refused(&format!(
            "it can't be read as a RepoVault database: {other}"
        )),
    }
}

fn refused(reason: &str) -> Error {
    Error::ImportRefused(reason.to_owned())
}

/// What the copy brings that the desktop app doesn't keep: sign-ins and GitHub tokens,
/// which the owner gets again by signing in, and the web version's allowlist.
const DROPPED: &str = r#"
    DELETE FROM auth_session;
    DELETE FROM "Session";
    DELETE FROM "VerificationToken";
    DELETE FROM desktop_sign_in_code;
    DELETE FROM desktop_owner;
    DELETE FROM desktop_import;
    DELETE FROM allowlist_entry;
    UPDATE Account SET access_token = NULL, refresh_token = NULL, id_token = NULL;
"#;

/// The encrypted columns of the copy: the AI keys, in the old shared table and in each
/// user's settings. The web version encrypts no other column.
const ENCRYPTED: [(&str, &str); 2] = [("AISettings", "apiKey"), ("ai_settings", "api_key")];

/// Removes from the copy what isn't imported, and stores its AI keys again under the app's
/// own key. A key that `old_key` can't decrypt, or every key without it, is removed, so
/// that it counts as not set.
async fn prepare(copy: &Path, old_key: Option<&OldFieldKey>, key: &FieldKey) -> Result<(), Error> {
    let options = sqlx::sqlite::SqliteConnectOptions::new().filename(copy);
    let mut db = SqliteConnection::connect_with(&options).await?;
    sqlx::raw_sql(DROPPED).execute(&mut db).await?;
    for (table, column) in ENCRYPTED {
        let rows: Vec<(i64, String)> = sqlx::query_as(AssertSqlSafe(format!(
            "SELECT rowid, {column} FROM {table} WHERE {column} <> ''"
        )))
        .fetch_all(&mut db)
        .await?;
        for (row, stored) in rows {
            let stored_again = old_key
                .and_then(|old_key| old_key.re_encrypt(&stored, key))
                .unwrap_or_default();
            sqlx::query(AssertSqlSafe(format!(
                "UPDATE {table} SET {column} = ? WHERE rowid = ?"
            )))
            .bind(stored_again)
            .bind(row)
            .execute(&mut db)
            .await?;
        }
    }
    db.close().await?;
    Ok(())
}

/// Replaces every row of the app's database with the attached copy's, in one transaction.
async fn copy_rows(db: &mut SqliteConnection, candidate: &ImportCandidate) -> Result<(), Error> {
    let mut transaction = db.begin_with("BEGIN IMMEDIATE").await?;
    if has_owner(&mut transaction).await? {
        return Err(owned());
    }
    for table in clear_tables(&mut transaction).await? {
        let columns: Vec<String> =
            sqlx::query_scalar("SELECT name FROM pragma_table_info(?, 'main')")
                .bind(&table)
                .fetch_all(&mut *transaction)
                .await?;
        let columns = columns
            .iter()
            .map(|c| quoted(c))
            .collect::<Vec<_>>()
            .join(", ");
        let table = quoted(&table);
        sqlx::query(AssertSqlSafe(format!(
            "INSERT INTO main.{table} ({columns}) SELECT {columns} FROM import.{table}"
        )))
        .execute(&mut *transaction)
        .await?;
    }
    sqlx::query("INSERT INTO desktop_import (github_id, user_id, imported_at) VALUES (?, ?, ?)")
        .bind(&candidate.pending.github_id)
        .bind(&candidate.user_id)
        .bind(Timestamp::now())
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;
    Ok(())
}

/// Empties every table of the app's database that holds its data, deferring foreign keys
/// to the end of the transaction, and returns those tables.
async fn clear_tables(transaction: &mut SqliteConnection) -> Result<Vec<String>, Error> {
    sqlx::query("PRAGMA defer_foreign_keys = ON")
        .execute(&mut *transaction)
        .await?;
    let tables = tables(transaction).await?;
    for table in &tables {
        sqlx::query(AssertSqlSafe(format!("DELETE FROM main.{}", quoted(table))))
            .execute(&mut *transaction)
            .await?;
    }
    Ok(tables)
}

/// The tables of the app's database that hold its data.
async fn tables(db: &mut SqliteConnection) -> Result<Vec<String>, Error> {
    Ok(sqlx::query_scalar(AssertSqlSafe(format!(
        "SELECT name FROM main.sqlite_schema WHERE type = 'table' AND {NOT_COPIED}"
    )))
    .fetch_all(db)
    .await?)
}

async fn has_owner(db: &mut SqliteConnection) -> Result<bool, Error> {
    Ok(
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM main.desktop_owner)")
            .fetch_one(db)
            .await?,
    )
}

fn owned() -> Error {
    refused("this RepoVault already has an owner")
}

/// A name in double quotes, as SQL needs it.
fn quoted(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}
