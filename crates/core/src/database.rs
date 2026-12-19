use std::{sync::Arc, time::Duration};

use sqlx::{
    SqlitePool,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous},
};

use crate::{DataDir, Error, FieldKey, OldFieldKey, migrations, work::Work};

/// An open database that has every migration.
#[derive(Clone, Debug)]
pub struct Database {
    pool: SqlitePool,
    /// Keeps the folder locked for as long as the database can be used.
    _data_dir: Arc<DataDir>,
    /// The work this process runs in the background, such as syncs.
    work: Work,
    /// Encrypts and decrypts the GitHub tokens.
    key: Arc<FieldKey>,
}

impl Database {
    /// Opens the folder's database, creating it if there is none, and runs the migrations
    /// it doesn't have yet, after a backup unless the database is empty. A database that
    /// Prisma made is adopted if it has the expected schema. One with any other schema is
    /// refused, and so is one that a newer version has used. The only change made to a
    /// refused database is to undo a write that a crash or a power cut ended.
    ///
    /// GitHub tokens that an older version stored as plain text are encrypted with `key`,
    /// which must be the same at every start.
    ///
    /// Work that a stopped process left running, such as a sync, is marked as failed, so
    /// that it can be retried. A classification it left is cleaned up, so that it can run
    /// again.
    pub async fn open(data_dir: DataDir, key: FieldKey) -> Result<Self, Error> {
        migrations::bring_up_to_date(&data_dir).await?;
        let options = SqliteConnectOptions::new()
            .filename(data_dir.database())
            .foreign_keys(true)
            .journal_mode(SqliteJournalMode::Wal)
            .synchronous(SqliteSynchronous::Normal)
            .busy_timeout(Duration::from_secs(5));
        let pool = SqlitePoolOptions::new().connect_with(options).await?;
        let database = Self {
            pool,
            _data_dir: Arc::new(data_dir),
            work: Work::default(),
            key: Arc::new(key),
        };
        let encrypted = database.encrypt_github_tokens().await?;
        if encrypted > 0 {
            tracing::info!(
                encrypted,
                "Encrypted the GitHub tokens stored as plain text"
            );
        }
        let ended = database.fail_unfinished_syncs().await?;
        if ended > 0 {
            tracing::info!(ended, "Marked syncs that a stopped process left as failed");
        }
        let ended = database.end_unfinished_classifications().await?;
        if ended > 0 {
            tracing::info!(
                ended,
                "Cleaned up classifications that a stopped process left"
            );
        }
        Ok(database)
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
        // A sole user's copy of the old key, from migration 0005.
        let rows: Vec<(String, String)> =
            sqlx::query_as("SELECT user_id, api_key FROM ai_settings WHERE api_key <> ''")
                .fetch_all(&self.pool)
                .await?;
        for (user_id, stored) in rows {
            if let Some(stored_again) = old_key.re_encrypt(&stored, key) {
                sqlx::query("UPDATE ai_settings SET api_key = ? WHERE user_id = ? AND api_key = ?")
                    .bind(stored_again)
                    .bind(user_id)
                    .bind(stored)
                    .execute(&self.pool)
                    .await?;
            }
        }
        Ok(())
    }

    pub(crate) fn pool(&self) -> &SqlitePool {
        &self.pool
    }

    /// The data folder.
    pub(crate) fn folder(&self) -> &std::path::Path {
        self._data_dir.path()
    }

    /// Where scans unpack the repos they download.
    pub(crate) fn scans_folder(&self) -> std::path::PathBuf {
        self._data_dir.scans()
    }

    /// The key of the GitHub tokens.
    pub(crate) fn key(&self) -> &FieldKey {
        &self.key
    }

    pub(crate) fn work(&self) -> &Work {
        &self.work
    }

    /// Finishes running queries and closes the file.
    pub async fn close(&self) {
        self.pool.close().await;
    }
}

/// Whether a write failed because a unique index already has the value.
pub(crate) fn is_unique_violation(error: &sqlx::Error) -> bool {
    error
        .as_database_error()
        .is_some_and(|error| error.is_unique_violation())
}
