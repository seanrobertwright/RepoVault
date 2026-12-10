use std::{path::Path, sync::Arc, time::Duration};

use sqlx::{
    Connection, SqliteConnection, SqlitePool,
    migrate::Migrator,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous},
};

use crate::{DataDir, Error, FieldKey, OldFieldKey};

static MIGRATIONS: Migrator = sqlx::migrate!();

/// An open database that has every migration.
#[derive(Clone, Debug)]
pub struct Database {
    pool: SqlitePool,
    /// Keeps the folder locked for as long as the database can be used.
    _data_dir: Arc<DataDir>,
}

impl Database {
    /// Opens the folder's database, creating it if there is none, and runs the migrations
    /// it doesn't have yet. Refuses a database that something else made, without changing it.
    pub async fn open(data_dir: DataDir) -> Result<Self, Error> {
        let file = data_dir.database();
        if file.exists() && !is_ours(&file).await? {
            return Err(Error::UnknownDatabase(file));
        }
        let options = SqliteConnectOptions::new()
            .filename(file)
            .create_if_missing(true)
            .foreign_keys(true)
            .journal_mode(SqliteJournalMode::Wal)
            .synchronous(SqliteSynchronous::Normal)
            .busy_timeout(Duration::from_secs(5));
        let pool = SqlitePoolOptions::new().connect_with(options).await?;
        MIGRATIONS.run(&pool).await?;
        Ok(Self {
            pool,
            _data_dir: Arc::new(data_dir),
        })
    }

    /// Reads from the database file, and fails if that doesn't work.
    pub async fn check(&self) -> Result<(), Error> {
        sqlx::query("SELECT count(*) FROM _sqlx_migrations")
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Stores every field that the old key can decrypt again, under the new key. Leaves the
    /// others as they are.
    pub async fn re_encrypt_fields(
        &self,
        old_key: &OldFieldKey,
        key: &FieldKey,
    ) -> Result<(), Error> {
        // The TypeScript code encrypts no other column.
        let rows: Vec<(i64, String)> = sqlx::query_as("SELECT id, apiKey FROM AISettings")
            .fetch_all(&self.pool)
            .await?;
        for (id, stored) in rows {
            if let Some(stored_again) = old_key.re_encrypt(&stored, key) {
                // Doesn't undo a change made since the row was read.
                sqlx::query("UPDATE AISettings SET apiKey = ? WHERE id = ? AND apiKey = ?")
                    .bind(stored_again)
                    .bind(id)
                    .bind(stored)
                    .execute(&self.pool)
                    .await?;
            }
        }
        Ok(())
    }

    /// Finishes running queries and closes the file.
    pub async fn close(&self) {
        self.pool.close().await;
    }
}

/// Whether the database is empty or has a record of our migrations.
async fn is_ours(file: &Path) -> Result<bool, Error> {
    let options = SqliteConnectOptions::new().filename(file).read_only(true);
    let mut db = SqliteConnection::connect_with(&options).await?;
    let ours = sqlx::query_scalar(
        "SELECT count(*) = 0 OR sum(name = '_sqlx_migrations') > 0 FROM sqlite_schema",
    )
    .fetch_one(&mut db)
    .await?;
    db.close().await?;
    Ok(ours)
}
