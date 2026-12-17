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

/// What `GET /api/settings/ai/usage` answers: the user's latest calls, newest first,
/// and the totals of all their calls in the range.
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
