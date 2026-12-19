//! AI keys that the TypeScript code saved with `AI_ENCRYPTION_KEY`.

use std::path::Path;

use repovault_core::{DataDir, Database, FieldKey, MasterKey, OldFieldKey};
use secrecy::ExposeSecret;
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;

/// `AI_ENCRYPTION_KEY`, a value, and what `encrypt` in the Next.js version's `src/lib/ai/encryption.ts` made of
/// them. It uses a key of 32 bytes as it is, and the SHA-256 hash of any other.
const MADE_BY_TYPESCRIPT: [(&str, &str, &str); 4] = [
    (
        "an old key that is 32 bytes long",
        "a plain API value",
        "eLH1iQW7hT7FwD5WgW1/vw==:v4ZZqOgouYiEsRajjUXxOw==:4tuQErVQ83tHhOJllePJ25g=",
    ),
    // 16 characters, but 32 bytes.
    (
        "éééééééééééééééé",
        "a plain API value",
        "kSe1zfKHHjTAoQ+MCi827g==:8G+mbLWp+iNzwRhuSjKqPw==:1amPmqbQp0GQ3UJF0FWWuOA=",
    ),
    (
        "an old key of another length",
        "a plain API value",
        "9AxZa4h3BQpL20Qaqj/lYA==:RXfjVk4sm8cE1JzeFc43hg==:PuHHK5sHh2sdcD+ouPz+bog=",
    ),
    // The form that `.env.example` suggests.
    (
        "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff", // gitleaks:allow
        "clé 🔑",
        "3+8F9ZjrNJ333FQSyKgJBQ==:o+kyDXjNv6A/dSQzmsWzcw==:Qq2S4fUSpT98",
    ),
];

/// A database with a user's AI settings in it, and the new key.
struct Saved {
    database: Database,
    key: FieldKey,
    folder: TempDir,
}

impl Saved {
    async fn new(api_key: &str) -> Self {
        let folder = tempfile::tempdir().unwrap();
        let database = Database::open(
            DataDir::open(folder.path()).unwrap(),
            repovault_core::FieldKey::new(
                &repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap(),
            ),
        )
        .await
        .unwrap();
        // Where an upgrade puts the key that the Next.js version shared, for its sole user.
        sqlx::raw_sql("INSERT INTO User (id) VALUES ('ada')")
            .execute(&mut connect(folder.path()).await)
            .await
            .unwrap();
        sqlx::query(
            "INSERT INTO ai_settings (user_id, api_key, updated_at) VALUES ('ada', ?, '2026-03-01')",
        )
        .bind(api_key)
        .execute(&mut connect(folder.path()).await)
        .await
        .unwrap();
        Self {
            database,
            key: FieldKey::new(&MasterKey::generate()),
            folder,
        }
    }

    async fn re_encrypt(&self, old_key: &str) {
        let old_key = OldFieldKey::new(old_key);
        self.database
            .re_encrypt_fields(&old_key, &self.key)
            .await
            .unwrap();
    }

    async fn api_key(&self) -> String {
        sqlx::query_scalar("SELECT api_key FROM ai_settings")
            .fetch_one(&mut connect(self.folder.path()).await)
            .await
            .unwrap()
    }
}

async fn connect(folder: &Path) -> SqliteConnection {
    let options = SqliteConnectOptions::new().filename(folder.join("dev.db"));
    SqliteConnection::connect_with(&options).await.unwrap()
}

#[tokio::test]
async fn a_value_read_with_the_old_key_is_stored_again_under_the_new_key() {
    for (old_key, value, stored) in MADE_BY_TYPESCRIPT {
        let saved = Saved::new(stored).await;
        saved.re_encrypt(old_key).await;

        let stored_again = saved.api_key().await;
        let read = saved.key.decrypt(&stored_again).expect(old_key);
        assert_eq!(read.expose_secret(), value);

        // The next start, with the old key still set.
        saved.re_encrypt(old_key).await;
        assert_eq!(saved.api_key().await, stored_again);
    }
}

#[tokio::test]
async fn a_value_neither_key_can_read_is_left_as_it_is() {
    let (_, _, stored) = MADE_BY_TYPESCRIPT[0];
    for stored in [stored, "", "not encrypted"] {
        let saved = Saved::new(stored).await;
        saved.re_encrypt("a wrong key").await;
        assert_eq!(saved.api_key().await, stored);
    }
}

#[test]
fn the_old_key_is_hidden_from_debug_output() {
    let old_key = OldFieldKey::new("an old key that is 32 bytes long");
    assert_eq!(format!("{old_key:?}"), "OldFieldKey(AesGcm { .. })");
}
