//! Brings a database file up to date, whichever version of RepoVault made it.

use std::path::Path;

use sqlx::{
    Connection, SqliteConnection,
    migrate::{MigrateError, Migrator},
    sqlite::SqliteConnectOptions,
};

use crate::{DataDir, Error, backup::back_up, schema::Schema};

static MIGRATIONS: Migrator = sqlx::migrate!();

/// The migration with the schema that Prisma databases have.
const BASELINE: i64 = 1;

/// Creates the database, or backs it up and runs the migrations it doesn't have yet.
/// Refuses a database with an unexpected schema, without changing it.
pub async fn bring_up_to_date(data_dir: &DataDir) -> Result<(), Error> {
    let file = data_dir.database();
    let mut adopt = false;
    if file.exists() {
        undo_unfinished_write(&file).await?;
        let options = SqliteConnectOptions::new().filename(&file).read_only(true);
        let mut db = SqliteConnection::connect_with(&options).await?;
        let prepared = prepare(&mut db, data_dir).await;
        db.close().await?;
        adopt = prepared?;
    }
    migrate(&file, adopt).await?;
    Ok(())
}

/// Reading the database makes SQLite undo a write that a crash or a power cut ended, which
/// the read-only connection used for the checks can't do. Without one, nothing changes.
async fn undo_unfinished_write(file: &Path) -> Result<(), sqlx::Error> {
    let mut journal = file.as_os_str().to_owned();
    journal.push("-journal");
    if !Path::new(&journal).exists() {
        return Ok(());
    }
    let options = SqliteConnectOptions::new().filename(file);
    let mut db = SqliteConnection::connect_with(&options).await?;
    sqlx::query("SELECT count(*) FROM sqlite_schema")
        .execute(&mut db)
        .await?;
    db.close().await
}

/// Checks that the database can be migrated, and backs it up if it's going to be. Returns
/// whether Prisma made it.
async fn prepare(db: &mut SqliteConnection, data_dir: &DataDir) -> Result<bool, Error> {
    let (objects, ours): (i64, bool) = sqlx::query_as(
        "SELECT count(*), coalesce(sum(name = '_sqlx_migrations'), 0) > 0 FROM sqlite_schema",
    )
    .fetch_one(&mut *db)
    .await?;
    if objects == 0 {
        return Ok(false);
    }
    if ours {
        let applied: Vec<i64> = sqlx::query_scalar("SELECT version FROM _sqlx_migrations")
            .fetch_all(&mut *db)
            .await?;
        if !applied
            .iter()
            .all(|version| MIGRATIONS.version_exists(*version))
        {
            return Err(Error::NewerDatabase(data_dir.database()));
        }
        if MIGRATIONS
            .iter()
            .all(|migration| applied.contains(&migration.version))
        {
            return Ok(false);
        }
    } else {
        let differences = baseline_schema()
            .await?
            .differences(&Schema::read(db).await?);
        if !differences.is_empty() {
            return Err(Error::UnexpectedSchema {
                path: data_dir.database(),
                differences,
            });
        }
    }
    back_up(db, &data_dir.backups()).await?;
    Ok(!ours)
}

/// The schema a Prisma database must have to be adopted: the one the baseline makes.
async fn baseline_schema() -> Result<Schema, sqlx::Error> {
    let mut db = SqliteConnection::connect("sqlite::memory:").await?;
    for migration in MIGRATIONS.iter().filter(|m| m.version == BASELINE) {
        sqlx::raw_sql(migration.sql.clone())
            .execute(&mut db)
            .await?;
    }
    Schema::read(&mut db).await
}

/// Runs every pending migration in one transaction, so that a failure leaves the database
/// as it was. `adopt` first records that a Prisma database already has the baseline.
async fn migrate(file: &Path, adopt: bool) -> Result<(), MigrateError> {
    let options = SqliteConnectOptions::new()
        .filename(file)
        .create_if_missing(true);
    let mut db = SqliteConnection::connect_with(&options).await?;
    let mut transaction = db.begin_with("BEGIN IMMEDIATE").await?;
    if adopt {
        MIGRATIONS.skip(&mut *transaction, Some(BASELINE)).await?;
        sqlx::query("DROP TABLE IF EXISTS _prisma_migrations")
            .execute(&mut *transaction)
            .await?;
    }
    MIGRATIONS.run(&mut *transaction).await?;
    transaction.commit().await?;
    db.close().await?;
    Ok(())
}
