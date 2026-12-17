//! Who may sign in. The list names GitHub accounts by numeric ID or by login, and is kept
//! in `allowlist_entry`. Access always goes by ID: a login stands for the account that
//! first signs in with it, so renaming an account neither gains nor loses access.

use std::collections::BTreeSet;

use crate::{Database, Error};

/// The accounts that may sign in. Empty lets everyone in.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Allowlist(BTreeSet<String>);

/// An allowlist entry that is neither a GitHub login nor a numeric GitHub ID.
#[derive(Debug, thiserror::Error)]
#[error("{0:?} isn't a GitHub login or a numeric GitHub ID")]
pub struct InvalidEntry(pub String);

impl Allowlist {
    /// Reads entries separated by commas. An entry of digits is a numeric GitHub ID, and
    /// any other is a login, compared without case.
    pub fn parse(text: &str) -> Result<Self, InvalidEntry> {
        let mut entries = BTreeSet::new();
        for entry in text
            .split(',')
            .map(str::trim)
            .filter(|entry| !entry.is_empty())
        {
            let is_id = entry.bytes().all(|byte| byte.is_ascii_digit());
            // GitHub logins are at most 39 letters, digits and hyphens, and don't start
            // with a hyphen.
            let is_login = entry.len() <= 39
                && !entry.starts_with('-')
                && entry
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-');
            let valid = if is_id {
                entry.parse::<i64>().is_ok_and(|id| id > 0)
            } else {
                is_login
            };
            if !valid {
                return Err(InvalidEntry(entry.to_owned()));
            }
            let entry = if is_id {
                entry.parse::<i64>().expect("checked").to_string()
            } else {
                entry.to_ascii_lowercase()
            };
            entries.insert(entry);
        }
        Ok(Self(entries))
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

/// Whether the user `?1` is on the allowlist, as an SQL condition.
pub(crate) const ALLOWS_USER: &str = r#"(
    NOT EXISTS (SELECT 1 FROM allowlist_entry)
    OR EXISTS (
        SELECT 1 FROM allowlist_entry e
        WHERE e.github_id IN (
            SELECT githubId FROM "User" WHERE id = ?1
            UNION ALL
            SELECT providerAccountId FROM Account WHERE userId = ?1 AND provider = 'github'
        )
    )
)"#;

impl Database {
    /// Makes `allowlist` the list of who may sign in, and ends the sessions of everyone
    /// it doesn't let in, in one transaction. A login that stays on the list keeps the
    /// account it stands for. Returns how many sessions ended.
    pub async fn replace_allowlist(&self, allowlist: &Allowlist) -> Result<u64, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let stored: Vec<String> = sqlx::query_scalar("SELECT entry FROM allowlist_entry")
            .fetch_all(&mut *transaction)
            .await?;
        for entry in stored.iter().filter(|entry| !allowlist.0.contains(*entry)) {
            sqlx::query("DELETE FROM allowlist_entry WHERE entry = ?")
                .bind(entry)
                .execute(&mut *transaction)
                .await?;
        }
        for entry in &allowlist.0 {
            let is_id = entry.bytes().all(|byte| byte.is_ascii_digit());
            sqlx::query(
                "INSERT INTO allowlist_entry (entry, github_id) VALUES (?1, ?2)
                 ON CONFLICT (entry) DO NOTHING",
            )
            .bind(entry)
            .bind(is_id.then_some(entry))
            .execute(&mut *transaction)
            .await?;
        }
        // The same condition as `ALLOWS_USER`, for each session's user.
        let ended = sqlx::query(
            r#"DELETE FROM auth_session
               WHERE EXISTS (SELECT 1 FROM allowlist_entry)
                 AND NOT EXISTS (
                     SELECT 1 FROM allowlist_entry e
                     WHERE e.github_id IN (
                         SELECT githubId FROM "User" WHERE id = auth_session.user_id
                         UNION ALL
                         SELECT providerAccountId FROM Account
                         WHERE userId = auth_session.user_id AND provider = 'github'
                     )
                 )"#,
        )
        .execute(&mut *transaction)
        .await?
        .rows_affected();
        transaction.commit().await?;
        Ok(ended)
    }
}

/// Lets in the GitHub account `github_id` with this `login`, inside a transaction that
/// signs it in. A login on the list that no account has signed in with yet becomes this
/// account's. Returns whether the account may sign in.
pub(crate) async fn admit(
    connection: &mut sqlx::SqliteConnection,
    github_id: &str,
    login: &str,
) -> Result<bool, Error> {
    sqlx::query("UPDATE allowlist_entry SET github_id = ?1 WHERE entry = ?2 AND github_id IS NULL")
        .bind(github_id)
        .bind(login.to_ascii_lowercase())
        .execute(&mut *connection)
        .await?;
    let admitted = sqlx::query_scalar(
        "SELECT NOT EXISTS (SELECT 1 FROM allowlist_entry)
                OR EXISTS (SELECT 1 FROM allowlist_entry WHERE github_id = ?)",
    )
    .bind(github_id)
    .fetch_one(&mut *connection)
    .await?;
    Ok(admitted)
}
