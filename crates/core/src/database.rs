use std::{sync::Arc, time::Duration};

use sqlx::{
    SqlitePool,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous},
};

use crate::{DataDir, Error, migrations};

/// An open database that has every migration.
#[derive(Clone, Debug)]
pub struct Database {
    pool: SqlitePool,
    /// Keeps the folder locked for as long as the database can be used.
    _data_dir: Arc<DataDir>,
}

impl Database {
    /// Opens the folder's database, creating it if there is none, and runs the migrations
    /// it doesn't have yet, after a backup unless the database is empty. A database that
    /// Prisma made is adopted if it has the expected schema. One with any other schema is
    /// refused, and so is one that a newer version has used. The only change made to a
    /// refused database is to undo a write that a crash or a power cut ended.
    pub async fn open(data_dir: DataDir) -> Result<Self, Error> {
        migrations::bring_up_to_date(&data_dir).await?;
        let options = SqliteConnectOptions::new()
            .filename(data_dir.database())
            .foreign_keys(true)
            .journal_mode(SqliteJournalMode::Wal)
            .synchronous(SqliteSynchronous::Normal)
            .busy_timeout(Duration::from_secs(5));
        let pool = SqlitePoolOptions::new().connect_with(options).await?;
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

    /// Finishes running queries and closes the file.
    pub async fn close(&self) {
        self.pool.close().await;
    }
}
