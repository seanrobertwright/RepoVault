//! Who is signed in. A session is a row in `auth_session` that holds the SHA-256 hash of
//! a random token. Only the browser has the token itself, in a cookie.

use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use chrono::{Duration, TimeDelta};
use secrecy::{ExposeSecret, SecretString};
use sha2::{Digest, Sha256};

use crate::{
    Database, Error,
    allowlist::{admit, allows_user},
    date::Timestamp,
    fields::is_encrypted,
    new_id,
};

/// How long a session lasts after it was started or last renewed.
pub const SESSION_LIFETIME: TimeDelta = Duration::days(30);

/// A session is renewed at most this often, so that it isn't written on every request.
const RENEW_AFTER: TimeDelta = Duration::days(1);

/// How long the code that finishes a desktop sign-in works.
pub const SIGN_IN_CODE_LIFETIME: TimeDelta = Duration::seconds(60);

/// The value of a session cookie.
#[derive(Debug)]
pub struct SessionToken(SecretString);

impl SessionToken {
    /// 256 random bits.
    fn generate() -> Self {
        Self(random_text(32).into())
    }

    pub fn expose(&self) -> &str {
        self.0.expose_secret()
    }

    /// What `auth_session` stores in place of the token.
    fn hash(token: &str) -> String {
        hex::encode(Sha256::digest(token.as_bytes()))
    }
}

/// `bytes` random bytes, as text that fits in a cookie or an address.
pub fn random_text(bytes: usize) -> String {
    let mut random = vec![0; bytes];
    getrandom::fill(&mut random).expect("the system has random numbers");
    BASE64_URL_SAFE_NO_PAD.encode(random)
}

/// A signed-in user, as a session finds them.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SignedIn {
    pub user_id: String,
    pub name: Option<String>,
    pub email: Option<String>,
    pub image: Option<String>,
    pub expires: Timestamp,
    /// Whether this request moved the expiry, which the cookie must then repeat.
    pub renewed: bool,
    /// Whether GitHub refused the stored token, or there is none, so that the user must
    /// sign in with GitHub again to use what needs it.
    pub github_reauth_required: bool,
}

/// What GitHub says about the person who signed in.
#[derive(Clone, Debug)]
pub struct GitHubUser {
    /// The numeric ID, which never changes.
    pub id: i64,
    pub login: String,
    pub name: Option<String>,
    pub email: Option<String>,
    pub avatar_url: Option<String>,
}

impl Database {
    /// Starts a session for the user, and returns its token and when it ends. Returns
    /// `None` when the allowlist doesn't let the user in, which the same statement checks,
    /// so that a session never outlives a change to the list.
    pub async fn start_session(
        &self,
        user_id: &str,
    ) -> Result<Option<(SessionToken, Timestamp)>, Error> {
        start_session(&mut *self.pool().acquire().await?, user_id).await
    }

    /// Makes the one-time code that finishes the desktop sign-in `login_id` for the user,
    /// and forgets the codes of every other sign-in. The code works for
    /// [`SIGN_IN_CODE_LIFETIME`].
    pub async fn issue_sign_in_code(
        &self,
        login_id: &str,
        user_id: &str,
    ) -> Result<SessionToken, Error> {
        let code = SessionToken::generate();
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        sqlx::query("DELETE FROM desktop_sign_in_code")
            .execute(&mut *transaction)
            .await?;
        sqlx::query(
            "INSERT INTO desktop_sign_in_code (code_hash, login_id, user_id, expires_at)
             VALUES (?, ?, ?, ?)",
        )
        .bind(SessionToken::hash(code.expose()))
        .bind(login_id)
        .bind(user_id)
        .bind(Timestamp::now().plus(SIGN_IN_CODE_LIFETIME))
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(code)
    }

    /// Exchanges a code from [`Database::issue_sign_in_code`] for a session, as
    /// [`Database::start_session`] starts one. Returns `None` for a code that isn't the
    /// one of the sign-in `login_id`, has expired, or was used before. The code is deleted
    /// in the same transaction, so it works once.
    pub async fn start_session_with_code(
        &self,
        login_id: &str,
        code: &str,
    ) -> Result<Option<(SessionToken, Timestamp)>, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let found: Option<(String, Timestamp)> = sqlx::query_as(
            "DELETE FROM desktop_sign_in_code WHERE code_hash = ? AND login_id = ?
             RETURNING user_id, expires_at",
        )
        .bind(SessionToken::hash(code))
        .bind(login_id)
        .fetch_optional(&mut *transaction)
        .await?;
        let started = match found {
            Some((user_id, expires)) if Timestamp::now() < expires => {
                start_session(&mut transaction, &user_id).await?
            }
            _ => None,
        };
        transaction.commit().await?;
        Ok(started)
    }

    /// Finds the user that a token signs in, and renews the session if it was last
    /// renewed a day or more ago. An expired session is deleted.
    pub async fn find_session(&self, token: &str) -> Result<Option<SignedIn>, Error> {
        let hash = SessionToken::hash(token);
        let found: Option<SessionRow> = sqlx::query_as(
            r#"SELECT s.user_id, s.expires_at, s.last_seen_at, u.name, u.email, u.image,
                      coalesce((SELECT a.access_token IS NULL OR a.access_token = ''
                                FROM Account a
                                WHERE a.userId = u.id AND a.provider = 'github'
                                ORDER BY a.rowid LIMIT 1), 1) AS reauth
               FROM auth_session s JOIN "User" u ON u.id = s.user_id
               WHERE s.token_hash = ?"#,
        )
        .bind(&hash)
        .fetch_optional(self.pool())
        .await?;
        let Some(row) = found else {
            return Ok(None);
        };
        let now = Timestamp::now();
        if row.expires_at <= now {
            self.end_session(token).await?;
            return Ok(None);
        }
        let mut expires = row.expires_at;
        let renewed = row.last_seen_at.plus(RENEW_AFTER) <= now;
        if renewed {
            expires = now.plus(SESSION_LIFETIME);
            sqlx::query(
                "UPDATE auth_session SET expires_at = ?, last_seen_at = ? WHERE token_hash = ?",
            )
            .bind(expires)
            .bind(now)
            .bind(&hash)
            .execute(self.pool())
            .await?;
        }
        Ok(Some(SignedIn {
            user_id: row.user_id,
            name: row.name,
            email: row.email,
            image: row.image,
            expires,
            renewed,
            github_reauth_required: row.reauth,
        }))
    }

    /// The ID of the user that a token signs in, if its session hasn't ended. Only reads,
    /// so that a `GET` changes nothing: `GET /api/auth/session` renews sessions.
    pub async fn signed_in_user(&self, token: &str) -> Result<Option<String>, Error> {
        let found: Option<(String, Timestamp)> =
            sqlx::query_as("SELECT user_id, expires_at FROM auth_session WHERE token_hash = ?")
                .bind(SessionToken::hash(token))
                .fetch_optional(self.pool())
                .await?;
        Ok(found
            .filter(|(_, expires_at)| *expires_at > Timestamp::now())
            .map(|(user_id, _)| user_id))
    }

    /// Ends a session. A token without one changes nothing.
    pub async fn end_session(&self, token: &str) -> Result<(), Error> {
        sqlx::query("DELETE FROM auth_session WHERE token_hash = ?")
            .bind(SessionToken::hash(token))
            .execute(self.pool())
            .await?;
        Ok(())
    }

    /// Finds the user with this GitHub account, or creates one, and stores the token and
    /// scopes that GitHub just gave. Returns the user's ID, or `None` when the allowlist
    /// doesn't let the account in, which then changes nothing.
    ///
    /// An existing user is found by their numeric GitHub ID, in `User.githubId` or in
    /// their linked account, so that a renamed GitHub account keeps its data. A login on
    /// the allowlist that nobody has signed in with yet becomes this account's.
    pub async fn sign_in_with_github(
        &self,
        github: &GitHubUser,
        access_token: &SecretString,
        scope: &str,
    ) -> Result<Option<String>, Error> {
        let github_id = github.id.to_string();
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        if !admit(&mut transaction, &github_id, &github.login).await? {
            transaction.rollback().await?;
            return Ok(None);
        }
        let access_token = self
            .github_token_key()
            .encrypt(access_token.expose_secret());
        let user_id = link_github_account(&mut transaction, github, &access_token, scope).await?;
        transaction.commit().await?;
        Ok(Some(user_id))
    }

    /// Signs in to the desktop app, which belongs to the first GitHub account that signs
    /// in to it. Finds or creates the user as [`Database::sign_in_with_github`] does, and
    /// returns their ID, or `None` for any account other than the owner, which then
    /// changes nothing. `desktop_owner` holds one row at most, so two accounts that sign
    /// in at the same time can't both become the owner. While an imported web database
    /// waits, only its GitHub account can become the owner, and it finds its imported
    /// user.
    pub async fn sign_in_owner(
        &self,
        github: &GitHubUser,
        access_token: &SecretString,
        scope: &str,
    ) -> Result<Option<String>, Error> {
        let github_id = github.id.to_string();
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        // While an imported database waits for its account, no other may become the owner.
        sqlx::query(
            "INSERT INTO desktop_owner (github_id)
             SELECT ?1 WHERE NOT EXISTS (SELECT 1 FROM desktop_import WHERE github_id <> ?1)
             ON CONFLICT DO NOTHING",
        )
        .bind(&github_id)
        .execute(&mut *transaction)
        .await?;
        let owner: Option<String> = sqlx::query_scalar("SELECT github_id FROM desktop_owner")
            .fetch_optional(&mut *transaction)
            .await?;
        if owner.as_ref() != Some(&github_id) {
            transaction.rollback().await?;
            return Ok(None);
        }
        // The imported data is now the owner's.
        sqlx::query("DELETE FROM desktop_import")
            .execute(&mut *transaction)
            .await?;
        let access_token = self
            .github_token_key()
            .encrypt(access_token.expose_secret());
        let user_id = link_github_account(&mut transaction, github, &access_token, scope).await?;
        transaction.commit().await?;
        Ok(Some(user_id))
    }

    /// The user's GitHub token, or `None` when they must sign in with GitHub again.
    pub async fn github_token(&self, user_id: &str) -> Result<Option<SecretString>, Error> {
        let stored = self.stored_github_token(self.pool(), user_id).await?;
        Ok(stored.and_then(|stored| self.github_token_key().read_credential(&stored)))
    }

    /// The text that stores the user's GitHub token, if there is any.
    async fn stored_github_token<'c>(
        &self,
        connection: impl sqlx::SqliteExecutor<'c>,
        user_id: &str,
    ) -> Result<Option<String>, Error> {
        let stored: Option<Option<String>> = sqlx::query_scalar(
            "SELECT access_token FROM Account WHERE userId = ? AND provider = 'github'
             ORDER BY rowid LIMIT 1",
        )
        .bind(user_id)
        .fetch_optional(connection)
        .await?;
        Ok(stored.flatten())
    }

    /// Forgets a GitHub token that GitHub refused with a `401`. The user keeps their data
    /// and their session, and signs in with GitHub again to get a new token. A token that
    /// has been replaced since `token` was read is kept.
    pub async fn forget_github_token(&self, user_id: &str, token: &str) -> Result<(), Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let stored = self.stored_github_token(&mut *transaction, user_id).await?;
        let Some(stored) = stored.filter(|stored| {
            self.github_token_key()
                .read_credential(stored)
                .is_some_and(|read| read.expose_secret() == token)
        }) else {
            return Ok(());
        };
        sqlx::query(
            "UPDATE Account SET access_token = NULL
             WHERE userId = ? AND provider = 'github' AND access_token = ?",
        )
        .bind(user_id)
        .bind(stored)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(())
    }

    /// Encrypts every token of a linked account that an older version stored as plain
    /// text, and leaves those already encrypted as they are, so a start that stops part
    /// of the way through is finished by the next. Returns how many it encrypted.
    pub(crate) async fn encrypt_github_tokens(&self) -> Result<u64, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let mut encrypted = 0;
        for column in ["access_token", "refresh_token", "id_token"] {
            let rows: Vec<(String, String)> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
                "SELECT id, {column} FROM Account WHERE {column} <> ''"
            )))
            .fetch_all(&mut *transaction)
            .await?;
            for (id, stored) in rows.into_iter().filter(|(_, stored)| !is_encrypted(stored)) {
                encrypted += sqlx::query(sqlx::AssertSqlSafe(format!(
                    "UPDATE Account SET {column} = ? WHERE id = ? AND {column} = ?"
                )))
                .bind(self.github_token_key().encrypt(&stored))
                .bind(id)
                .bind(&stored)
                .execute(&mut *transaction)
                .await?
                .rows_affected();
            }
        }
        transaction.commit().await?;
        Ok(encrypted)
    }
}

/// Finds the user with this GitHub account, or creates one, and stores the token, which
/// must be encrypted, and the scopes that GitHub just gave, inside a transaction that
/// signs the account in. Returns the user's ID.
///
/// An existing user is found by their numeric GitHub ID, in `User.githubId` or in their
/// linked account, so that a renamed GitHub account keeps its data.
async fn link_github_account(
    connection: &mut sqlx::SqliteConnection,
    github: &GitHubUser,
    access_token: &str,
    scope: &str,
) -> Result<String, Error> {
    let github_id = github.id.to_string();
    let existing: Option<String> = sqlx::query_scalar(
        r#"SELECT id FROM "User" WHERE githubId = ?1
               UNION ALL
               SELECT userId FROM Account WHERE provider = 'github' AND providerAccountId = ?1
               LIMIT 1"#,
    )
    .bind(&github_id)
    .fetch_optional(&mut *connection)
    .await?;

    let user_id = match existing {
        Some(id) => {
            // Fills an ID that Auth.js left empty, unless another user has it.
            sqlx::query(
                r#"UPDATE "User" SET githubId = ?1
                       WHERE id = ?2 AND githubId IS NULL
                         AND NOT EXISTS (SELECT 1 FROM "User" WHERE githubId = ?1)"#,
            )
            .bind(&github_id)
            .bind(&id)
            .execute(&mut *connection)
            .await?;
            id
        }
        None => {
            let id = new_id();
            // The email column is unique. An address that another user already has
            // is left out rather than refusing the sign-in.
            sqlx::query(
                r#"INSERT INTO "User" (id, name, email, image, githubId)
                       VALUES (?1, ?2,
                               CASE WHEN EXISTS (SELECT 1 FROM "User" WHERE email = ?3)
                                    THEN NULL ELSE ?3 END,
                               ?4, ?5)"#,
            )
            .bind(&id)
            .bind(github.name.as_deref().unwrap_or(&github.login))
            .bind(&github.email)
            .bind(&github.avatar_url)
            .bind(&github_id)
            .execute(&mut *connection)
            .await?;
            id
        }
    };

    sqlx::query(
        r#"INSERT INTO Account (id, userId, type, provider, providerAccountId, access_token,
                                    token_type, scope)
               VALUES (?1, ?2, 'oauth', 'github', ?3, ?4, 'bearer', ?5)
               ON CONFLICT (provider, providerAccountId)
               DO UPDATE SET access_token = excluded.access_token, scope = excluded.scope"#,
    )
    .bind(new_id())
    .bind(&user_id)
    .bind(&github_id)
    .bind(access_token)
    .bind(scope)
    .execute(&mut *connection)
    .await?;
    Ok(user_id)
}

/// Starts a session for the user, unless the allowlist doesn't let them in.
async fn start_session(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
) -> Result<Option<(SessionToken, Timestamp)>, Error> {
    let token = SessionToken::generate();
    let now = Timestamp::now();
    let expires = now.plus(SESSION_LIFETIME);
    let started = sqlx::query(sqlx::AssertSqlSafe(format!(
        "INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at)
         SELECT ?2, ?1, ?3, ?4 WHERE {}",
        allows_user("?1")
    )))
    .bind(user_id)
    .bind(SessionToken::hash(token.expose()))
    .bind(expires)
    .bind(now)
    .execute(&mut *connection)
    .await?
    .rows_affected();
    Ok((started == 1).then_some((token, expires)))
}

#[derive(sqlx::FromRow)]
struct SessionRow {
    user_id: String,
    expires_at: Timestamp,
    last_seen_at: Timestamp,
    name: Option<String>,
    email: Option<String>,
    image: Option<String>,
    reauth: bool,
}
