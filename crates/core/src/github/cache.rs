//! GitHub's answers, kept for the user who asked, in memory and in the database.
//!
//! The same address can show one user a private repo and another nothing, so every entry
//! belongs to one user and is only ever given to them.

use std::collections::HashMap;

use chrono::TimeDelta;
use serde_json::Value;

use super::{AsUser, GitHubError, Refusal};
use crate::{Database, Error, date::Timestamp, non_empty};

/// How long an answer is used without asking GitHub.
const FRESH: TimeDelta = TimeDelta::minutes(5);
/// How long an answer is kept in the database, to be sent again with its `ETag`.
const KEPT: TimeDelta = TimeDelta::minutes(20);
/// The most answers kept in memory. The least recently used one goes first.
const IN_MEMORY: usize = 1000;

/// An answer of GitHub's, as a cached request returns it.
#[derive(Clone, Debug, PartialEq)]
pub struct Cached {
    pub data: Value,
    /// GitHub's `x-ratelimit-remaining`, or -1 without one.
    pub rate_limit_remaining: i64,
    /// GitHub's `x-ratelimit-reset`, in seconds since 1970, or 0 without one.
    pub rate_limit_reset: i64,
    /// Whether the `Link` header names a next page.
    pub has_more: bool,
    pub link: Option<String>,
}

#[derive(Clone, Debug)]
struct Entry {
    etag: Option<String>,
    fetched_at: Timestamp,
    answer: Cached,
}

/// The user's ID and the address.
type Key = (String, String);

/// The answers kept in memory, with when each was last used.
#[derive(Default)]
pub(super) struct Memory {
    entries: HashMap<Key, (Entry, u64)>,
    clock: u64,
}

impl Memory {
    fn get(&mut self, key: &Key) -> Option<Entry> {
        self.clock += 1;
        let (entry, used) = self.entries.get_mut(key)?;
        *used = self.clock;
        Some(entry.clone())
    }

    fn put(&mut self, key: Key, entry: Entry) {
        self.clock += 1;
        if self.entries.len() >= IN_MEMORY && !self.entries.contains_key(&key) {
            let oldest = self
                .entries
                .iter()
                .min_by_key(|(_, (_, used))| *used)
                .map(|(key, _)| key.clone());
            if let Some(oldest) = oldest {
                self.entries.remove(&oldest);
            }
        }
        self.entries.insert(key, (entry, self.clock));
    }
}

pub(super) async fn get(user: &AsUser<'_>, url: &str) -> Result<Cached, GitHubError> {
    let key = (user.user_id.to_owned(), url.to_owned());
    let now = Timestamp::now();
    let mut entry = user.github.memory.lock().expect("not poisoned").get(&key);
    if entry.is_none() {
        entry = match user
            .database
            .cached_github_answer(user.user_id, url, now)
            .await
        {
            Ok(found) => found,
            Err(failure) => {
                tracing::warn!(%failure, "The GitHub cache couldn't be read");
                None
            }
        };
    }
    if let Some(entry) = &entry
        && now.since(&entry.fetched_at) < FRESH
    {
        user.github
            .memory
            .lock()
            .expect("not poisoned")
            .put(key, entry.clone());
        return Ok(entry.answer.clone());
    }

    let etag = entry.as_ref().and_then(|entry| entry.etag.as_deref());
    let answer = user
        .send(&super::Request {
            etag,
            ..super::Request::get(url)
        })
        .await?;
    let number = |name: &str, default: i64| {
        answer
            .header(name)
            .and_then(|text| text.trim().parse().ok())
            .unwrap_or(default)
    };
    let rate_limit_remaining = number("x-ratelimit-remaining", -1);
    let rate_limit_reset = number("x-ratelimit-reset", 0);

    let fresh = match entry {
        // Unchanged since it was kept, which doesn't count against the rate limit.
        Some(mut entry) if answer.status == 304 => {
            entry.fetched_at = Timestamp::now();
            entry.answer.rate_limit_remaining = rate_limit_remaining;
            entry.answer.rate_limit_reset = rate_limit_reset;
            entry
        }
        _ if !(200..300).contains(&answer.status) => {
            return Err(GitHubError::Refused(Refusal::from_answer(
                answer.status,
                &answer.headers,
                &answer.body,
            )));
        }
        _ => {
            let link = answer.header("link").map(str::to_owned);
            Entry {
                etag: non_empty(answer.header("etag").map(str::to_owned)),
                fetched_at: Timestamp::now(),
                answer: Cached {
                    data: answer.json()?,
                    rate_limit_remaining,
                    rate_limit_reset,
                    has_more: link
                        .as_deref()
                        .is_some_and(|link| link.contains(r#"rel="next""#)),
                    link,
                },
            }
        }
    };
    if let Err(failure) = user
        .database
        .keep_github_answer(user.user_id, url, &fresh)
        .await
    {
        tracing::warn!(%failure, "The GitHub cache couldn't be written");
    }
    let cached = fresh.answer.clone();
    user.github
        .memory
        .lock()
        .expect("not poisoned")
        .put(key, fresh);
    Ok(cached)
}

#[derive(sqlx::FromRow)]
struct Row {
    etag: Option<String>,
    data: String,
    fetched_at: Timestamp,
    has_more: bool,
    link: Option<String>,
    rate_limit_remaining: i64,
    rate_limit_reset: i64,
}

impl Database {
    /// The user's kept answer for `url`, unless it expired before `now`.
    async fn cached_github_answer(
        &self,
        user_id: &str,
        url: &str,
        now: Timestamp,
    ) -> Result<Option<Entry>, Error> {
        let row: Option<Row> = sqlx::query_as(
            "SELECT etag, data, fetched_at, has_more, link, rate_limit_remaining, rate_limit_reset
             FROM github_response_cache WHERE user_id = ? AND url = ? AND expires_at > ?",
        )
        .bind(user_id)
        .bind(url)
        .bind(now)
        .fetch_optional(self.pool())
        .await?;
        let Some(row) = row else { return Ok(None) };
        // An entry that can't be read is as good as none.
        let Ok(data) = serde_json::from_str(&row.data) else {
            return Ok(None);
        };
        Ok(Some(Entry {
            etag: row.etag,
            fetched_at: row.fetched_at,
            answer: Cached {
                data,
                rate_limit_remaining: row.rate_limit_remaining,
                rate_limit_reset: row.rate_limit_reset,
                has_more: row.has_more,
                link: row.link,
            },
        }))
    }

    /// Keeps the user's answer for `url`, and drops their answers that have expired.
    async fn keep_github_answer(
        &self,
        user_id: &str,
        url: &str,
        entry: &Entry,
    ) -> Result<(), Error> {
        let mut transaction = self.pool().begin().await?;
        sqlx::query("DELETE FROM github_response_cache WHERE user_id = ? AND expires_at <= ?")
            .bind(user_id)
            .bind(Timestamp::now())
            .execute(&mut *transaction)
            .await?;
        sqlx::query(
            "INSERT INTO github_response_cache (user_id, url, etag, data, fetched_at, expires_at,
                 has_more, link, rate_limit_remaining, rate_limit_reset)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (user_id, url) DO UPDATE SET etag = excluded.etag, data = excluded.data,
                 fetched_at = excluded.fetched_at, expires_at = excluded.expires_at,
                 has_more = excluded.has_more, link = excluded.link,
                 rate_limit_remaining = excluded.rate_limit_remaining,
                 rate_limit_reset = excluded.rate_limit_reset",
        )
        .bind(user_id)
        .bind(url)
        .bind(&entry.etag)
        .bind(entry.answer.data.to_string())
        .bind(entry.fetched_at)
        .bind(entry.fetched_at.plus(KEPT))
        .bind(entry.answer.has_more)
        .bind(&entry.answer.link)
        .bind(entry.answer.rate_limit_remaining)
        .bind(entry.answer.rate_limit_reset)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(())
    }
}
