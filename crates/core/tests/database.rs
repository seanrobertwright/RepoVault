//! Each test has its own data folder, so each has its own database file.

mod common;

use std::fs;

use common::{apply_prisma_migrations, connect, folder, schema};
use repovault_core::{DataDir, Database};
use sqlx::Connection;

/// Tables, triggers and indexes that migrations after the Prisma schema add. The
/// TypeScript code doesn't use the tables through Prisma.
const ADDED_LATER: [&str; 18] = [
    "auth_session",
    "allowlist_entry",
    "github_response_cache",
    "desktop_owner",
    "desktop_sign_in_code",
    "desktop_import",
    "ai_settings",
    "ai_usage",
    "ai_embedding",
    "SecurityReport_at_most_two_running",
    "instance_setting",
    "repo_user_id_stargazers_count_idx",
    "repo_user_id_last_activity_at_idx",
    "SyncJob_one_unfinished_per_repo",
    "Repo_userId_githubId_key",
    "cli_version_check",
    "notification_setting",
    "agy_session",
];

/// Indexes of the Prisma schema that later migrations replace. A saved repo was unique by
/// its GitHub ID across the whole instance, and is now unique for each user.
const REPLACED: [&str; 1] = ["Repo_githubId_key"];

/// Tables of the Prisma schema that a later migration drops, with their indexes: the
/// Auth.js sessions, the AI tables that everyone shared and the GitHub cache.
const DROPPED: [&str; 6] = [
    "Session",
    "VerificationToken",
    "AISettings",
    "AIUsage",
    "Embedding",
    "GithubCache",
];

/// Whether a line of [`schema`] is about a table that a later migration drops.
fn is_dropped(line: &str) -> bool {
    line.split(" | ").any(|part| {
        DROPPED.iter().any(|table| {
            part == *table
                || part.starts_with(&format!("{table}_"))
                || part.starts_with(&format!("sqlite_autoindex_{table}_"))
        })
    })
}

#[tokio::test]
async fn a_new_database_has_the_schema_the_prisma_migrations_make_and_more() {
    let ours = folder();
    let database = Database::open(DataDir::open(ours.path()).unwrap(), common::field_key())
        .await
        .unwrap();
    database.close().await;

    let prisma = folder();
    apply_prisma_migrations(&prisma.path().join("prisma.db"), usize::MAX).await;

    let mut expected = schema(&prisma.path().join("prisma.db")).await;
    expected.retain(|line| !REPLACED.iter().any(|index| line.contains(index)));
    expected.retain(|line| !is_dropped(line));
    assert!(
        expected
            .iter()
            .any(|line| line.starts_with("column | Repo"))
    );
    let (added, same): (Vec<_>, Vec<_>) = schema(&ours.path().join("dev.db"))
        .await
        .into_iter()
        .partition(|line| ADDED_LATER.iter().any(|table| line.contains(table)));
    assert_eq!(same, expected);
    assert!(
        added
            .iter()
            .any(|line| line.starts_with("column | auth_session"))
    );
    assert!(
        added
            .iter()
            .any(|line| line.starts_with("object | trigger | SecurityReport_at_most_two_running"))
    );
    assert!(
        added
            .iter()
            .any(|line| line == "index | Repo | Repo_userId_githubId_key | 1 | c | 0")
    );
}

#[tokio::test]
async fn opening_it_again_keeps_what_is_in_it() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    let open =
        async || Database::open(DataDir::open(folder.path()).unwrap(), common::field_key()).await;

    open().await.unwrap().close().await;
    let mut db = connect(&file).await;
    sqlx::raw_sql("INSERT INTO User (id) VALUES ('kept')")
        .execute(&mut db)
        .await
        .unwrap();
    db.close().await.unwrap();

    open().await.unwrap().close().await;
    let users: Vec<String> = sqlx::query_scalar("SELECT id FROM User")
        .fetch_all(&mut connect(&file).await)
        .await
        .unwrap();
    assert_eq!(users, ["kept"]);
}

#[tokio::test]
async fn a_folder_in_use_is_refused_until_it_is_released() {
    let folder = folder();
    let database = Database::open(DataDir::open(folder.path()).unwrap(), common::field_key())
        .await
        .unwrap();

    let error = DataDir::open(folder.path()).unwrap_err();
    assert!(error.to_string().contains("another RepoVault"), "{error}");

    drop(database);
    DataDir::open(folder.path()).unwrap();
}

#[test]
fn a_missing_folder_is_created() {
    let folder = folder();
    let path = folder.path().join("new/data");
    DataDir::open(&path).unwrap();
    assert!(path.is_dir());
}

#[test]
fn a_path_that_cannot_be_a_folder_is_refused() {
    let folder = folder();
    let path = folder.path().join("file");
    fs::write(&path, "").unwrap();

    let error = DataDir::open(&path).unwrap_err().to_string();
    assert!(error.contains("can't be written to"), "{error}");
    assert!(error.contains(&path.display().to_string()), "{error}");
}

/// Not even root can write to `/proc`.
#[cfg(target_os = "linux")]
#[test]
fn a_read_only_folder_is_refused() {
    let error = DataDir::open(std::path::Path::new("/proc"))
        .unwrap_err()
        .to_string();
    assert!(error.contains("can't be written to"), "{error}");
}
