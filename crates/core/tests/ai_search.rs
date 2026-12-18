//! Each user's embeddings for AI search, and how a database from before they had owners
//! is shared out.

use std::path::Path;

use repovault_core::{AiSearchResult, DataDir, Database, EmbeddingSearch};
use sqlx::{AssertSqlSafe, Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;

const DB_PUSH: &str = include_str!("fixtures/db-push.sql");
const ONE_USER: &str = include_str!("fixtures/one-user.sql");
const SEVERAL_USERS: &str = concat!(
    include_str!("fixtures/one-user.sql"),
    include_str!("fixtures/several-users.sql")
);

/// Two embeddings as `serializeEmbedding` in `src/lib/ai/embeddings.ts` stored them, for
/// [0.5, -0.3, 0.8] and [0.1, 0.7, -0.6]: Float32 numbers, least significant byte first.
const MADE_BY_TYPESCRIPT: &str =
    "INSERT INTO Embedding (repoFullName, contentType, contentId, embedding, model) VALUES
    ('ada/vault', 'readme', 'README.md', x'0000003f9a9999becdcc4c3f', 'a-model'),
    ('ada/vault', 'issue', '12', x'cdcccc3d3333333f9a9919bf', 'a-model');";

/// The query, and what `cosineSimilarity` in `src/lib/ai/embeddings.ts` gave for each
/// embedding above.
const QUERY: [f64; 3] = [0.9, -0.2, 0.4];
const README_SIMILARITY: f64 = 0.8342656651783329;
const ISSUE_SIMILARITY: f64 = -0.3111631153680572;

async fn run_sql(file: &Path, sql: &str) {
    let options = SqliteConnectOptions::new()
        .filename(file)
        .create_if_missing(true);
    let mut db = SqliteConnection::connect_with(&options).await.unwrap();
    sqlx::raw_sql(AssertSqlSafe(format!("BEGIN;{sql}COMMIT;")))
        .execute(&mut db)
        .await
        .unwrap_or_else(|error| panic!("{error}"));
    db.close().await.unwrap();
}

/// A database that the last Node release left, opened by this program.
async fn adopt(rows: &str) -> (Database, TempDir) {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("dev.db");
    run_sql(&file, DB_PUSH).await;
    run_sql(&file, rows).await;
    let database = Database::open(DataDir::open(folder.path()).unwrap())
        .await
        .unwrap();
    (database, folder)
}

fn everything() -> EmbeddingSearch<'static> {
    EmbeddingSearch {
        query: &QUERY,
        repo_full_name: None,
        content_type: None,
        limit: 20,
    }
}

fn result(content_type: &str, content_id: &str, similarity: f64) -> AiSearchResult {
    AiSearchResult {
        content_type: content_type.to_owned(),
        content_id: content_id.to_owned(),
        repo_full_name: "ada/vault".to_owned(),
        similarity,
    }
}

#[tokio::test]
async fn with_one_user_the_old_embeddings_become_theirs_and_read_as_typescript_wrote_them() {
    let (database, _folder) = adopt(&format!("{ONE_USER}{MADE_BY_TYPESCRIPT}")).await;

    let found = database
        .search_embeddings(
            "ada",
            &EmbeddingSearch {
                repo_full_name: Some("ada/vault"),
                ..everything()
            },
        )
        .await
        .unwrap();

    assert_eq!(
        found,
        [
            result("readme", "README.md", README_SIMILARITY),
            result("issue", "12", ISSUE_SIMILARITY),
        ]
    );
    // The fixture's own embedding, of ada/engine, is theirs too.
    let all = database
        .search_embeddings("ada", &everything())
        .await
        .unwrap();
    assert_eq!(all.len(), 3);
}

#[tokio::test]
async fn with_several_users_the_old_embeddings_are_dropped() {
    let (database, _folder) = adopt(&format!("{SEVERAL_USERS}{MADE_BY_TYPESCRIPT}")).await;

    for user in ["ada", "grace", "not-linked"] {
        let found = database
            .search_embeddings(user, &everything())
            .await
            .unwrap();
        assert!(found.is_empty(), "{user}: {found:?}");
    }
}

#[tokio::test]
async fn a_search_can_be_kept_to_one_kind_of_content_and_a_number_of_results() {
    let (database, _folder) = adopt(&format!("{ONE_USER}{MADE_BY_TYPESCRIPT}")).await;

    let issues = database
        .search_embeddings(
            "ada",
            &EmbeddingSearch {
                content_type: Some("issue"),
                ..everything()
            },
        )
        .await
        .unwrap();
    assert_eq!(issues, [result("issue", "12", ISSUE_SIMILARITY)]);

    let best = database
        .search_embeddings(
            "ada",
            &EmbeddingSearch {
                limit: 1,
                repo_full_name: Some("ada/vault"),
                ..everything()
            },
        )
        .await
        .unwrap();
    assert_eq!(best, [result("readme", "README.md", README_SIMILARITY)]);
}
