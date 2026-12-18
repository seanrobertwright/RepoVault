//! Each user's AI settings and usage, and how a database from before they had owners is
//! shared out.

use std::path::Path;

use repovault_core::{DataDir, Database, FieldKey, MasterKey, OldFieldKey, UsageRange};
use secrecy::ExposeSecret;
use sqlx::{AssertSqlSafe, Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;

const DB_PUSH: &str = include_str!("fixtures/db-push.sql");
const ONE_USER: &str = include_str!("fixtures/one-user.sql");
const SEVERAL_USERS: &str = concat!(
    include_str!("fixtures/one-user.sql"),
    include_str!("fixtures/several-users.sql")
);

/// `AI_ENCRYPTION_KEY`, a key, and what `encrypt` in `src/lib/ai/encryption.ts` made of
/// them. The same example is in `old_fields.rs`.
const OLD_KEY: &str = "an old key that is 32 bytes long";
const PLAIN: &str = "a plain API value";
const MADE_BY_TYPESCRIPT: &str =
    "eLH1iQW7hT7FwD5WgW1/vw==:v4ZZqOgouYiEsRajjUXxOw==:4tuQErVQ83tHhOJllePJ25g=";

async fn connect(file: &Path) -> SqliteConnection {
    let options = SqliteConnectOptions::new()
        .filename(file)
        .create_if_missing(true);
    SqliteConnection::connect_with(&options).await.unwrap()
}

async fn run_sql(file: &Path, sql: &str) {
    let mut db = connect(file).await;
    sqlx::raw_sql(AssertSqlSafe(format!("BEGIN;{sql}COMMIT;")))
        .execute(&mut db)
        .await
        .unwrap_or_else(|error| panic!("{error}"));
    db.close().await.unwrap();
}

/// A database that the last Node release left, opened by this program with the old key
/// set, as the server does at every start.
struct Adopted {
    database: Database,
    key: FieldKey,
    _folder: TempDir,
}

async fn adopt(rows: &str) -> Adopted {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("dev.db");
    run_sql(&file, DB_PUSH).await;
    run_sql(&file, rows).await;
    let database = Database::open(DataDir::open(folder.path()).unwrap())
        .await
        .unwrap();
    let key = FieldKey::new(&MasterKey::generate());
    database
        .re_encrypt_fields(&OldFieldKey::new(OLD_KEY), &key)
        .await
        .unwrap();
    Adopted {
        database,
        key,
        _folder: folder,
    }
}

fn with_saved_key(rows: &str) -> String {
    format!(
        "{rows}UPDATE AISettings SET apiKey = '{MADE_BY_TYPESCRIPT}', endpointUrl = 'https://llm.example.com/v1', model = 'a-model', features = '{{\"prSummary\":false}}';"
    )
}

#[tokio::test]
async fn with_one_user_the_old_settings_and_usage_become_theirs() {
    let adopted = adopt(&with_saved_key(ONE_USER)).await;

    let settings = adopted
        .database
        .ai_settings("ada", &adopted.key)
        .await
        .unwrap();
    assert_eq!(settings.provider, "openai");
    assert_eq!(settings.model, "a-model");
    assert_eq!(settings.endpoint_url, "https://llm.example.com/v1");
    assert_eq!(settings.features.get("prSummary"), Some(&false));
    assert_eq!(settings.api_key.unwrap().expose_secret(), PLAIN);
    assert!(!settings.moved_from_gemini_cli);

    let usage = adopted
        .database
        .ai_usage("ada", UsageRange::default())
        .await
        .unwrap();
    assert_eq!(usage.records.len(), 1);
    assert_eq!(usage.records[0].id, 7);
    assert_eq!(usage.records[0].feature, "chat");
    assert_eq!(usage.totals.request_count, 1);
    assert_eq!(usage.totals.input_tokens, 10);
    assert_eq!(usage.totals.output_tokens, 20);
    assert!((usage.totals.total_cost - 0.1).abs() < 1e-9);
}

#[tokio::test]
async fn with_several_users_nobody_gets_the_shared_key_or_the_old_usage() {
    let adopted = adopt(&with_saved_key(SEVERAL_USERS)).await;

    for user in ["ada", "grace", "not-linked"] {
        let settings = adopted
            .database
            .ai_settings(user, &adopted.key)
            .await
            .unwrap();
        assert!(settings.api_key.is_none(), "{user}");
        // The choice of provider isn't secret, so each person only has to add a key.
        assert_eq!(settings.provider, "openai", "{user}");
        let usage = adopted
            .database
            .ai_usage(user, UsageRange::default())
            .await
            .unwrap();
        assert!(usage.records.is_empty(), "{user}");
        assert_eq!(usage.totals.request_count, 0, "{user}");
    }

    // The old usage is kept, without an owner.
    let mut db = connect(&adopted._folder.path().join("dev.db")).await;
    let owners: Vec<Option<String>> = sqlx::query_scalar("SELECT user_id FROM ai_usage")
        .fetch_all(&mut db)
        .await
        .unwrap();
    assert_eq!(owners, [None]);
}

#[tokio::test]
async fn gemini_cli_users_move_to_gemini_by_key_and_are_asked_for_one() {
    let rows = format!(
        "{ONE_USER}UPDATE AISettings SET provider = 'gemini-cli', model = 'gemini-2.5-pro';"
    );
    let adopted = adopt(&rows).await;

    let settings = adopted
        .database
        .ai_settings("ada", &adopted.key)
        .await
        .unwrap();
    assert_eq!(settings.provider, "gemini");
    assert_eq!(settings.model, "gemini-2.5-pro");
    assert!(settings.api_key.is_none());
    assert!(settings.moved_from_gemini_cli);
}

#[tokio::test]
async fn a_user_without_saved_settings_has_none() {
    let adopted = adopt("INSERT INTO User (id) VALUES ('ada');").await;

    let settings = adopted
        .database
        .ai_settings("ada", &adopted.key)
        .await
        .unwrap();
    assert_eq!(settings.provider, "none");
    assert_eq!(settings.model, "");
    assert!(settings.api_key.is_none());
    assert!(settings.features.is_empty());
}
