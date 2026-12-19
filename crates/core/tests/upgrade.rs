//! Upgrading a database that the last Node release (`1.x`) used for everything, in one
//! start of this program.

mod common;

use std::path::Path;

use common::{DB_PUSH, connect, field_key, folder, run_sql};
use repovault_core::{DataDir, Database, GitHubUser};
use secrecy::ExposeSecret;
use sqlx::Connection;
use tempfile::TempDir;

const ONE_USER: &str = concat!(
    include_str!("fixtures/one-user.sql"),
    include_str!("fixtures/every-table.sql")
);
const SEVERAL_USERS: &str = concat!(
    include_str!("fixtures/one-user.sql"),
    include_str!("fixtures/every-table.sql"),
    include_str!("fixtures/several-users.sql"),
    "UPDATE Account SET access_token = 'grace-token' WHERE id = 'grace-github';"
);

/// A database that the last Node release left with these rows, started once.
async fn upgrade(rows: &str) -> (Database, TempDir) {
    let folder = folder();
    let file = folder.path().join("dev.db");
    run_sql(&file, DB_PUSH).await;
    run_sql(&file, rows).await;
    let database = Database::open(DataDir::open(folder.path()).unwrap(), field_key())
        .await
        .unwrap();
    (database, folder)
}

async fn text(file: &Path, query: &str) -> Option<String> {
    let mut db = connect(file).await;
    let found = sqlx::query_scalar(sqlx::AssertSqlSafe(query))
        .fetch_optional(&mut db)
        .await
        .unwrap()
        .flatten();
    db.close().await.unwrap();
    found
}

#[tokio::test]
async fn github_tokens_are_encrypted_at_the_first_start_and_still_read() {
    for (users, rows) in [("one user", ONE_USER), ("several users", SEVERAL_USERS)] {
        let (database, folder) = upgrade(rows).await;
        let file = folder.path().join("dev.db");

        let token = database.github_token("ada").await.unwrap();
        assert_eq!(token.unwrap().expose_secret(), "ada-token", "{users}");
        let stored = text(
            &file,
            "SELECT access_token FROM Account WHERE id = 'ada-github'",
        )
        .await
        .unwrap();
        assert_ne!(stored, "ada-token", "{users}");
        assert_eq!(
            field_key().decrypt(&stored).unwrap().expose_secret(),
            "ada-token",
            "{users}"
        );
        database.close().await;
    }
}

#[tokio::test]
async fn a_start_cut_short_is_finished_by_the_next() {
    // The last start encrypted Ada's token, and stopped before Grace's.
    let rows = format!(
        "{SEVERAL_USERS}UPDATE Account SET access_token = '{}' WHERE id = 'ada-github';",
        field_key().encrypt("ada-token")
    );
    let (database, folder) = upgrade(&rows).await;
    let file = folder.path().join("dev.db");

    for (user, token) in [("ada", "ada-token"), ("grace", "grace-token")] {
        let read = database.github_token(user).await.unwrap();
        assert_eq!(read.unwrap().expose_secret(), token);
        let stored = text(
            &file,
            &format!(
                "SELECT access_token FROM Account WHERE userId = '{user}' AND provider = 'github'"
            ),
        )
        .await
        .unwrap();
        // Encrypted once, not twice.
        assert_eq!(field_key().decrypt(&stored).unwrap().expose_secret(), token);
    }
    database.close().await;
}

#[tokio::test]
async fn a_token_from_a_sign_in_after_the_upgrade_is_stored_encrypted() {
    let (database, folder) = upgrade(ONE_USER).await;
    let ada = GitHubUser {
        id: 1001,
        login: "ada".to_owned(),
        name: Some("Ada".to_owned()),
        email: None,
        avatar_url: None,
    };

    let user = database
        .sign_in_with_github(&ada, &"new-ada-token".to_owned().into(), "repo")
        .await
        .unwrap();

    assert_eq!(user.as_deref(), Some("ada"));
    let read = database.github_token("ada").await.unwrap();
    assert_eq!(read.unwrap().expose_secret(), "new-ada-token");
    let file = folder.path().join("dev.db");
    let stored = text(
        &file,
        "SELECT access_token FROM Account WHERE id = 'ada-github'",
    )
    .await
    .unwrap();
    assert_eq!(
        field_key().decrypt(&stored).unwrap().expose_secret(),
        "new-ada-token"
    );
    database.close().await;
}
