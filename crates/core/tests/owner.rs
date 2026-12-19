//! The desktop app's owner: the first GitHub account that signs in to it.

use std::path::Path;

use repovault_core::{DataDir, Database, GitHubUser};
use secrecy::SecretString;
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;

fn folder() -> TempDir {
    tempfile::tempdir().unwrap()
}

/// Opens the database file the way another program would.
async fn connect(file: &Path) -> SqliteConnection {
    let options = SqliteConnectOptions::new().filename(file);
    SqliteConnection::connect_with(&options).await.unwrap()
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

async fn open(folder: &TempDir) -> Database {
    Database::open(
        DataDir::open(folder.path()).unwrap(),
        repovault_core::FieldKey::new(&repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap()),
    )
    .await
    .unwrap()
}

#[tokio::test]
async fn the_first_account_becomes_the_owner_and_others_are_refused() {
    let folder = folder();
    let database = open(&folder).await;
    let token: SecretString = "gho_token".to_owned().into();

    let ada = database
        .sign_in_owner(&account(101, "ada"), &token, "repo")
        .await
        .unwrap();
    assert!(ada.is_some());
    // The owner signs in again as often as she likes.
    let again = database
        .sign_in_owner(&account(101, "ada"), &token, "repo")
        .await
        .unwrap();
    assert_eq!(again, ada);

    let grace = database
        .sign_in_owner(&account(202, "grace"), &token, "repo")
        .await
        .unwrap();
    assert_eq!(grace, None);
    database.close().await;

    // Nothing was saved for the refused account.
    let mut db = connect(&folder.path().join("dev.db")).await;
    let users: i64 = sqlx::query_scalar(r#"SELECT count(*) FROM "User""#)
        .fetch_one(&mut db)
        .await
        .unwrap();
    assert_eq!(users, 1);
    db.close().await.unwrap();
}

#[tokio::test]
async fn simultaneous_sign_ins_of_two_accounts_make_only_one_owner() {
    let folder = folder();
    let database = open(&folder).await;
    let token: SecretString = "gho_token".to_owned().into();
    let (ada, grace) = (account(101, "ada"), account(202, "grace"));
    for round in 0..10 {
        let mut db = connect(&folder.path().join("dev.db")).await;
        sqlx::raw_sql(r#"DELETE FROM desktop_owner; DELETE FROM Account; DELETE FROM "User";"#)
            .execute(&mut db)
            .await
            .unwrap();
        db.close().await.unwrap();
        let (first, second) = tokio::join!(
            database.sign_in_owner(&ada, &token, "repo"),
            database.sign_in_owner(&grace, &token, "repo"),
        );
        let admitted = [first.unwrap(), second.unwrap()]
            .iter()
            .filter(|user| user.is_some())
            .count();
        assert_eq!(admitted, 1, "round {round}");
    }
}

#[tokio::test]
async fn the_database_holds_only_one_owner() {
    let folder = folder();
    open(&folder).await.close().await;
    let mut db = connect(&folder.path().join("dev.db")).await;
    sqlx::query("INSERT INTO desktop_owner (github_id) VALUES ('101')")
        .execute(&mut db)
        .await
        .unwrap();
    let second = sqlx::query("INSERT INTO desktop_owner (github_id) VALUES ('202')")
        .execute(&mut db)
        .await;
    assert!(second.is_err());
}
