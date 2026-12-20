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

/// The credentials in the fixtures, none of which may be left as plain text anywhere in
/// the database.
const CREDENTIALS: [&str; 6] = [
    "ada-token",
    "grace-token",
    "ada-refresh-token",
    "ada-id-token",
    "ada-session",
    "ada-verification-token",
];

/// What upgrading does to each table that the last Node release had.
#[derive(Clone, Copy, Debug)]
enum Rule {
    /// Every row stays as it was.
    Kept,
    /// Every row stays, but these columns change, as the test for the table checks.
    KeptBut(&'static [&'static str]),
    /// Work that the stopped 1.x process left running ends.
    WorkLeftRunningEnds,
    /// The table is gone. Its rows were moved to a table of this version first, or
    /// deliberately left behind.
    Dropped,
}

/// The rule for each table, from the spec: user data is kept, tokens are encrypted, old
/// sessions are emptied so that everyone signs in once, and the shared AI tables and
/// GitHub cache are dropped once their rows have moved to each user's tables.
fn rule(table: &str) -> Option<Rule> {
    Some(match table {
        "User" => Rule::KeptBut(&["githubId"]),
        "Account" => Rule::KeptBut(&["access_token", "refresh_token", "id_token"]),
        "Repo"
        | "Tag"
        | "RepoTag"
        | "Collection"
        | "RepoCollection"
        | "ChatSession"
        | "ChatMessage"
        | "Comparison"
        | "RecommendationFeedback"
        | "DismissedRepo"
        | "Project"
        | "ProjectRepo"
        | "FollowedUser"
        | "UserSettings"
        | "SecurityReport"
        | "Commit"
        | "CommitParent"
        | "Branch"
        | "GitTag"
        | "PullRequest"
        | "PullRequestCommit"
        | "CommitLayout"
        | "SyncState" => Rule::Kept,
        "CommitClassification" | "ClassifierLock" | "SyncJob" => Rule::WorkLeftRunningEnds,
        "Session" | "VerificationToken" | "AISettings" | "AIUsage" | "Embedding"
        | "GithubCache" => Rule::Dropped,
        _ => return None,
    })
}

async fn texts(file: &Path, query: &str) -> Vec<String> {
    let mut db = connect(file).await;
    let found = sqlx::query_scalar(sqlx::AssertSqlSafe(query))
        .fetch_all(&mut db)
        .await
        .unwrap();
    db.close().await.unwrap();
    found
}

/// The tables of a database, without SQLite's own and the migration history.
async fn tables(file: &Path) -> Vec<String> {
    texts(
        file,
        r"SELECT name FROM sqlite_schema WHERE type = 'table'
          AND name NOT LIKE 'sqlite\_%' ESCAPE '\' AND name NOT LIKE '\_%' ESCAPE '\'
          ORDER BY name",
    )
    .await
}

/// Each row of a table as text, in the order they were added, without some columns.
async fn table_rows(file: &Path, table: &str, without: &[&str]) -> Vec<String> {
    let columns = texts(
        file,
        &format!("SELECT name FROM pragma_table_info('{table}') ORDER BY cid"),
    )
    .await;
    let values: Vec<_> = columns
        .iter()
        .filter(|column| !without.contains(&column.as_str()))
        .map(|column| format!("quote(\"{column}\")"))
        .collect();
    texts(
        file,
        &format!(
            "SELECT {} FROM \"{table}\" ORDER BY rowid",
            values.join(" || ', ' || ")
        ),
    )
    .await
}

/// The columns of the database that hold `secret` anywhere in a text or a blob.
async fn columns_holding(file: &Path, secret: &str) -> Vec<String> {
    let mut found = Vec::new();
    for table in tables(file).await {
        let columns = texts(
            file,
            &format!("SELECT name FROM pragma_table_info('{table}')"),
        )
        .await;
        for column in columns {
            let query = format!(
                "SELECT '{table}.{column}' FROM \"{table}\"
                 WHERE instr(CAST(\"{column}\" AS BLOB), CAST('{secret}' AS BLOB)) > 0"
            );
            found.extend(texts(file, &query).await);
        }
    }
    found
}

#[tokio::test]
async fn every_table_of_a_full_1x_database_is_upgraded_by_its_rule_in_one_start() {
    for (users, rows, several) in [
        ("one user", ONE_USER, false),
        ("several users", SEVERAL_USERS, true),
    ] {
        let folder = folder();
        let file = folder.path().join("dev.db");
        run_sql(&file, DB_PUSH).await;
        run_sql(&file, rows).await;
        let old_tables = tables(&file).await;
        let mut before = Vec::new();
        for table in &old_tables {
            let rule = rule(table).unwrap_or_else(|| panic!("table {table} has no rule"));
            let without = match rule {
                Rule::KeptBut(columns) => columns,
                _ => &[],
            };
            let rows = table_rows(&file, table, without).await;
            assert!(
                !rows.is_empty(),
                "{users}: the fixture has no row in {table}"
            );
            before.push((table.clone(), rule, rows));
        }

        let database = Database::open(DataDir::open(folder.path()).unwrap(), field_key())
            .await
            .unwrap();
        database.close().await;
        drop(database);

        let new_tables = tables(&file).await;
        for (table, rule, rows) in before {
            match rule {
                Rule::Kept | Rule::KeptBut(_) => {
                    let without = match rule {
                        Rule::KeptBut(columns) => columns,
                        _ => &[],
                    };
                    assert_eq!(
                        table_rows(&file, &table, without).await,
                        rows,
                        "{users}: {table}"
                    );
                }
                Rule::WorkLeftRunningEnds => {
                    assert!(new_tables.contains(&table), "{users}: {table}");
                }
                Rule::Dropped => {
                    assert!(
                        !new_tables.contains(&table),
                        "{users}: {table} is still there"
                    );
                }
            }
        }

        // User: the GitHub ID comes from the linked account.
        let github_ids = texts(
            &file,
            "SELECT githubId FROM User WHERE githubId IS NOT NULL ORDER BY id",
        )
        .await;
        let expected: &[&str] = if several {
            &["1001", "2002"]
        } else {
            &["1001"]
        };
        assert_eq!(github_ids, expected, "{users}");

        // Account: every token is encrypted, and reads as it was.
        for (id, column, token) in [
            ("ada-github", "access_token", "ada-token"),
            ("ada-other", "refresh_token", "ada-refresh-token"),
            ("ada-other", "id_token", "ada-id-token"),
        ] {
            let stored = text(
                &file,
                &format!("SELECT {column} FROM Account WHERE id = '{id}'"),
            )
            .await
            .unwrap();
            let read = field_key().decrypt(&stored);
            assert_eq!(
                read.unwrap().expose_secret(),
                token,
                "{users}: {id}.{column}"
            );
        }

        // Work that the stopped process left: the classification's lock and its unfinished
        // batch are cleaned up, and the running sync failed.
        assert_eq!(
            texts(&file, "SELECT commitSha FROM CommitClassification").await,
            ["aaa"],
            "{users}"
        );
        assert!(
            texts(&file, "SELECT repoId FROM ClassifierLock")
                .await
                .is_empty()
        );
        assert_eq!(
            texts(&file, "SELECT id || ' ' || status FROM SyncJob ORDER BY id").await,
            ["j1 completed", "j2 failed"],
            "{users}"
        );

        // The old sessions are gone, so everyone signs in once.
        assert!(
            texts(&file, "SELECT user_id FROM auth_session")
                .await
                .is_empty()
        );

        // AISettings moved to each user's settings. Only a sole user gets the shared key,
        // because nothing shows whose it was.
        let settings = texts(
            &file,
            "SELECT user_id || ' ' || provider || ' ' || api_key FROM ai_settings ORDER BY user_id",
        )
        .await;
        let expected: &[&str] = if several {
            &[
                "ada openai ",
                "grace openai ",
                "linked-elsewhere openai ",
                "not-linked openai ",
            ]
        } else {
            &["ada openai encrypted-key"]
        };
        assert_eq!(settings, expected, "{users}");

        // AIUsage moved to a sole user, and to nobody when there are several.
        let usage = texts(
            &file,
            "SELECT id || ' ' || coalesce(user_id, 'nobody') FROM ai_usage",
        )
        .await;
        let expected = if several { "7 nobody" } else { "7 ada" };
        assert_eq!(usage, [expected], "{users}");

        // Embedding moved to a sole user. With several, they're dropped: they can be made
        // again.
        let embeddings = texts(&file, "SELECT user_id FROM ai_embedding").await;
        let expected: &[&str] = if several { &[] } else { &["ada"] };
        assert_eq!(embeddings, expected, "{users}");

        // GithubCache is dropped, not moved, because it's only a cache.
        assert!(
            texts(&file, "SELECT url FROM github_response_cache")
                .await
                .is_empty()
        );

        // No credential is left as plain text.
        for credential in CREDENTIALS {
            let holding = columns_holding(&file, credential).await;
            assert!(
                holding.is_empty(),
                "{users}: {credential} is in {holding:?}"
            );
        }
    }
}
