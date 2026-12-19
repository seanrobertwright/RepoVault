//! Who may sign in. The list names GitHub accounts by numeric ID or by login, and is kept
//! in `allowlist_entry`. Access always goes by ID: a login stands for the account that
//! first signs in with it, so renaming an account neither gains nor loses access.

use std::collections::BTreeSet;

use crate::{Database, Error};

/// The accounts that may sign in. Empty lets everyone in.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Allowlist(BTreeSet<Entry>);

/// One account on the allowlist.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Entry {
    /// A numeric GitHub ID.
    Id(i64),
    /// A GitHub login in lower case.
    Login(String),
}

impl Entry {
    /// Reads one entry: digits are a numeric GitHub ID, and anything else must be a login.
    fn parse(entry: &str) -> Option<Self> {
        if entry.bytes().all(|byte| byte.is_ascii_digit()) {
            return entry.parse().ok().filter(|id| *id > 0).map(Self::Id);
        }
        // GitHub logins are at most 39 letters, digits and hyphens, and don't start with
        // a hyphen.
        let is_login = entry.len() <= 39
            && !entry.starts_with('-')
            && entry
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-');
        is_login.then(|| Self::Login(entry.to_ascii_lowercase()))
    }

    /// The entry as `allowlist_entry.entry` holds it.
    fn stored(&self) -> String {
        match self {
            Self::Id(id) => id.to_string(),
            Self::Login(login) => login.clone(),
        }
    }

    /// The account the entry lets in, when that is known before anyone signs in.
    fn github_id(&self) -> Option<String> {
        match self {
            Self::Id(id) => Some(id.to_string()),
            Self::Login(_) => None,
        }
    }
}

/// An allowlist entry that is neither a GitHub login nor a numeric GitHub ID.
#[derive(Debug, thiserror::Error)]
#[error("{0:?} isn't a GitHub login or a numeric GitHub ID")]
pub struct InvalidEntry(pub String);

impl Allowlist {
    /// Reads entries separated by commas. An entry of digits is a numeric GitHub ID, and
    /// any other is a login, compared without case.
    pub fn parse(text: &str) -> Result<Self, InvalidEntry> {
        text.split(',')
            .map(str::trim)
            .filter(|entry| !entry.is_empty())
            .map(|entry| Entry::parse(entry).ok_or_else(|| InvalidEntry(entry.to_owned())))
            .collect::<Result<_, _>>()
            .map(Self)
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

/// Whether the list lets in any of the GitHub accounts that the SQL list `github_ids`
/// names, as an SQL condition. The one place that says who the allowlist lets in: an
/// empty list lets everyone in, and otherwise an entry must be bound to the account.
fn allows(github_ids: &str) -> String {
    format!(
        "(NOT EXISTS (SELECT 1 FROM allowlist_entry)
          OR EXISTS (SELECT 1 FROM allowlist_entry e WHERE e.github_id IN ({github_ids})))"
    )
}

/// Whether the list lets in the user whose ID is the SQL expression `user_id`, by any of
/// the GitHub IDs stored for them, as an SQL condition.
pub(crate) fn allows_user(user_id: &str) -> String {
    allows(&user_github_ids(user_id))
}

/// The GitHub IDs stored for the user whose ID is the SQL expression `user_id`, as an SQL
/// query: their `User.githubId` and the IDs of their linked GitHub accounts. The one place
/// that says which GitHub accounts a user stands for.
pub(crate) fn user_github_ids(user_id: &str) -> String {
    format!(
        r#"SELECT githubId FROM "User" WHERE id = {user_id}
           UNION ALL
           SELECT providerAccountId FROM Account WHERE userId = {user_id} AND provider = 'github'"#
    )
}

impl Database {
    /// Makes `allowlist` the list of who may sign in, and ends the sessions of everyone
    /// it doesn't let in, in one transaction. A login that stays on the list keeps the
    /// account it stands for. Returns how many sessions ended.
    pub async fn replace_allowlist(&self, allowlist: &Allowlist) -> Result<u64, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let ended = replace(&mut transaction, allowlist).await?;
        transaction.commit().await?;
        Ok(ended)
    }

    /// The entries on the allowlist, as they are stored: numeric GitHub IDs, and logins
    /// in lower case, in that order.
    pub async fn allowlist_entries(&self) -> Result<Vec<String>, Error> {
        let mut entries: Vec<String> = sqlx::query_scalar("SELECT entry FROM allowlist_entry")
            .fetch_all(self.pool())
            .await?;
        entries.sort_by_key(|entry| Entry::parse(entry));
        Ok(entries)
    }
}

/// [`Database::replace_allowlist`], inside a transaction that the caller commits.
pub(crate) async fn replace(
    connection: &mut sqlx::SqliteConnection,
    allowlist: &Allowlist,
) -> Result<u64, Error> {
    let entries: BTreeSet<String> = allowlist.0.iter().map(Entry::stored).collect();
    let stored: Vec<String> = sqlx::query_scalar("SELECT entry FROM allowlist_entry")
        .fetch_all(&mut *connection)
        .await?;
    for entry in stored.iter().filter(|entry| !entries.contains(*entry)) {
        sqlx::query("DELETE FROM allowlist_entry WHERE entry = ?")
            .bind(entry)
            .execute(&mut *connection)
            .await?;
    }
    for entry in &allowlist.0 {
        sqlx::query(
            "INSERT INTO allowlist_entry (entry, github_id) VALUES (?1, ?2)
             ON CONFLICT (entry) DO NOTHING",
        )
        .bind(entry.stored())
        .bind(entry.github_id())
        .execute(&mut *connection)
        .await?;
    }
    let ended = sqlx::query(sqlx::AssertSqlSafe(format!(
        "DELETE FROM auth_session WHERE NOT {}",
        allows_user("auth_session.user_id")
    )))
    .execute(&mut *connection)
    .await?
    .rows_affected();
    Ok(ended)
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
    let admitted = sqlx::query_scalar(sqlx::AssertSqlSafe(format!("SELECT {}", allows("?1"))))
        .bind(github_id)
        .fetch_one(&mut *connection)
        .await?;
    Ok(admitted)
}
