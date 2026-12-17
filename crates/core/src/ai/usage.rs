use serde::Serialize;
use specta::Type;

use crate::{Database, Error, date::Timestamp};

/// How many of the latest calls the usage list shows.
const RECORDS_SHOWN: i32 = 100;

/// Which calls to count. Either end can be open.
#[derive(Clone, Copy, Debug, Default)]
pub struct UsageRange {
    pub start: Option<Timestamp>,
    pub end: Option<Timestamp>,
}

/// One AI call.
#[derive(Clone, Debug, PartialEq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct UsageRecord {
    pub id: i32,
    pub feature: String,
    pub provider: String,
    pub model: String,
    pub input_tokens: i32,
    pub output_tokens: i32,
    /// In US dollars.
    pub cost_estimate: f64,
    pub created_at: Timestamp,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct UsageTotals {
    pub input_tokens: i32,
    pub output_tokens: i32,
    /// In US dollars.
    pub total_cost: f64,
    pub request_count: i32,
}

/// What `GET /api/settings/ai/usage` answers: the user's latest 100 calls in the range,
/// newest first, and the totals of all their calls in the range.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct UsageStats {
    pub records: Vec<UsageRecord>,
    pub totals: UsageTotals,
}

impl Database {
    /// The user's AI calls in the range. Calls made before usage had owners count for
    /// nobody.
    pub async fn ai_usage(&self, user_id: &str, range: UsageRange) -> Result<UsageStats, Error> {
        const IN_RANGE: &str = "user_id = ?1
            AND (?2 IS NULL OR created_at >= ?2)
            AND (?3 IS NULL OR created_at <= ?3)";
        let records: Vec<UsageRecord> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT id, feature, provider, model, input_tokens, output_tokens, cost_estimate,
                    created_at
             FROM ai_usage WHERE {IN_RANGE}
             ORDER BY created_at DESC, id DESC
             LIMIT {RECORDS_SHOWN}"
        )))
        .bind(user_id)
        .bind(range.start)
        .bind(range.end)
        .fetch_all(self.pool())
        .await?;
        let (input_tokens, output_tokens, total_cost, request_count): (i32, i32, f64, i32) =
            sqlx::query_as(sqlx::AssertSqlSafe(format!(
                "SELECT coalesce(sum(input_tokens), 0), coalesce(sum(output_tokens), 0),
                        coalesce(sum(cost_estimate), 0.0), count(*)
                 FROM ai_usage WHERE {IN_RANGE}"
            )))
            .bind(user_id)
            .bind(range.start)
            .bind(range.end)
            .fetch_one(self.pool())
            .await?;
        Ok(UsageStats {
            records,
            totals: UsageTotals {
                input_tokens,
                output_tokens,
                total_cost,
                request_count,
            },
        })
    }
}

/// What `GET /api/ai/spend` answers: what the user's AI calls cost in the last day, and
/// their daily limit.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Spend {
    /// In US cents, rounded.
    pub spend_cents: i32,
    pub cap_cents: i32,
    /// A day from now, when today's calls stop counting.
    pub resumes_at: Timestamp,
}

/// The limit of a user who hasn't set one.
const DEFAULT_CAP_CENTS: i32 = 500;

/// One AI call, before it's recorded.
#[derive(Clone, Debug)]
pub(crate) struct Call<'a> {
    pub feature: &'a str,
    pub provider: &'a str,
    pub model: &'a str,
    pub input_tokens: i32,
    pub output_tokens: i32,
}

/// US dollars for 1,000 input tokens and for 1,000 output tokens, as the Next.js version
/// estimated them.
fn rates(model: &str) -> (f64, f64) {
    match model {
        "claude-sonnet-4-20250514" => (0.003, 0.015),
        "claude-haiku-4-20250506" => (0.0008, 0.004),
        "claude-haiku-4-5-20251001" => (0.001, 0.005),
        "gpt-4o" => (0.0025, 0.01),
        "gpt-4o-mini" => (0.00015, 0.0006),
        _ => (0.001, 0.002),
    }
}

/// What a call cost, in US dollars.
pub(crate) fn estimate_cost(model: &str, input_tokens: i32, output_tokens: i32) -> f64 {
    let (input, output) = rates(model);
    f64::from(input_tokens) / 1000.0 * input + f64::from(output_tokens) / 1000.0 * output
}

impl Database {
    /// Records a call that the user made, whoever's key it used.
    pub(crate) async fn record_ai_call(&self, user_id: &str, call: &Call<'_>) -> Result<(), Error> {
        sqlx::query(
            "INSERT INTO ai_usage (user_id, feature, provider, model, input_tokens,
                                   output_tokens, cost_estimate, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(user_id)
        .bind(call.feature)
        .bind(call.provider)
        .bind(call.model)
        .bind(call.input_tokens)
        .bind(call.output_tokens)
        .bind(estimate_cost(
            call.model,
            call.input_tokens,
            call.output_tokens,
        ))
        .bind(Timestamp::now())
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// What the user's own AI calls cost in the day before `now`, and their daily limit.
    pub async fn ai_spend(&self, user_id: &str, now: Timestamp) -> Result<Spend, Error> {
        let day = chrono::TimeDelta::hours(24);
        let spent: f64 = sqlx::query_scalar(
            "SELECT coalesce(sum(cost_estimate), 0.0) FROM ai_usage
             WHERE user_id = ? AND created_at >= ?",
        )
        .bind(user_id)
        .bind(now.plus(-day))
        .fetch_one(self.pool())
        .await?;
        let cap: Option<i32> =
            sqlx::query_scalar("SELECT aiDailyCapCents FROM UserSettings WHERE userId = ?")
                .bind(user_id)
                .fetch_optional(self.pool())
                .await?;
        Ok(Spend {
            // A day's spend is far below the largest i32 in cents.
            spend_cents: (spent * 100.0).round() as i32,
            cap_cents: cap.unwrap_or(DEFAULT_CAP_CENTS),
            resumes_at: now.plus(day),
        })
    }
}
