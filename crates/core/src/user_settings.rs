//! A user's settings: how often their vault syncs, how the app looks, and the limits of
//! the pages and features that read them. Each user has their own row, made by their
//! first change. Until then they have the defaults, which are the columns' defaults.

use serde::Serialize;
use serde_json::{Map, Value};
use specta::Type;

use crate::{Database, Error, date::Timestamp, new_id};

/// What `GET` and `PUT /api/settings/sync` send.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct UserSettings {
    /// How often the vault syncs, in milliseconds.
    pub sync_interval: i32,
    pub glow_level: String,
    pub trending_repo_count: i32,
    pub recommended_repo_count: i32,
    pub scout_min_repos: i32,
    pub security_staleness_days: i32,
    pub security_default_preset: String,
    pub fork_staleness_threshold: i32,
    pub enable_ai_explanations: bool,
    pub ai_daily_cap_cents: i32,
    /// How old a commit graph may be before opening it syncs it again, in milliseconds.
    /// `0` never syncs it on opening.
    pub graph_staleness_ms: i32,
    /// When the vault was last synced, or `null` if never.
    pub last_synced_at: Option<Timestamp>,
}

impl Default for UserSettings {
    /// The columns' defaults.
    fn default() -> Self {
        Self {
            sync_interval: 86_400_000,
            glow_level: "medium".to_owned(),
            trending_repo_count: 10,
            recommended_repo_count: 10,
            scout_min_repos: 5,
            security_staleness_days: 30,
            security_default_preset: "full".to_owned(),
            fork_staleness_threshold: 10,
            enable_ai_explanations: false,
            ai_daily_cap_cents: 500,
            graph_staleness_ms: 300_000,
            last_synced_at: None,
        }
    }
}

/// What `PUT /api/settings/sync` takes. Each setting that is left out stays as it is,
/// and so does one whose value isn't among its choices, except the two that are refused.
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SettingsChange {
    pub sync_interval: Option<i32>,
    pub last_synced_at: Option<Timestamp>,
    /// `off`, `light`, `medium` or `heavy`.
    pub glow_level: Option<String>,
    /// 5, 10, 15, 20 or 100.
    pub trending_repo_count: Option<i32>,
    /// 5, 10, 15, 20 or 30.
    pub recommended_repo_count: Option<i32>,
    /// 3, 5, 10, 15 or 20.
    pub scout_min_repos: Option<i32>,
    pub security_staleness_days: Option<i32>,
    pub security_default_preset: Option<String>,
    /// 5, 10, 20 or 50.
    pub fork_staleness_threshold: Option<i32>,
    pub enable_ai_explanations: Option<bool>,
    /// A whole number from 0 to 100,000. Anything else is refused.
    pub ai_daily_cap_cents: Option<i32>,
    /// 0, 60000, 300000, 900000 or 3600000. Anything else is refused.
    pub graph_staleness_ms: Option<i32>,
}

/// Why a change to the settings was refused, in words for its `400`.
#[derive(Debug, PartialEq, Eq, thiserror::Error)]
#[error("{0}")]
pub struct InvalidSetting(String);

const GLOW_LEVELS: [&str; 4] = ["off", "light", "medium", "heavy"];
const TRENDING_REPO_COUNTS: [i32; 5] = [5, 10, 15, 20, 100];
const RECOMMENDED_REPO_COUNTS: [i32; 5] = [5, 10, 15, 20, 30];
const SCOUT_MIN_REPOS: [i32; 5] = [3, 5, 10, 15, 20];
const FORK_STALENESS_THRESHOLDS: [i32; 4] = [5, 10, 20, 50];
const GRAPH_STALENESS: [i32; 5] = [0, 60_000, 300_000, 900_000, 3_600_000];
const MOST_AI_DAILY_CAP_CENTS: i32 = 100_000;

/// A JSON number without a fraction, as `Number.isInteger` sees it, if an `i32` holds it.
fn whole(value: &Value) -> Option<i32> {
    let number = value.as_number()?;
    let whole = match number.as_i64() {
        Some(whole) => whole,
        None => {
            let float = number.as_f64()?;
            if float.fract() != 0.0 || float.abs() > f64::from(i32::MAX) + 1.0 {
                return None;
            }
            float as i64
        }
    };
    i32::try_from(whole).ok()
}

impl SettingsChange {
    /// Reads a request's JSON as the Next.js handler did: a setting of the wrong type, or
    /// outside its choices, is left out. The daily AI cap and the graph staleness are
    /// refused instead, and so are a number that isn't a whole one that the database can
    /// hold and a date that can't be read.
    pub fn read(body: &Value) -> Result<Self, InvalidSetting> {
        let empty = Map::new();
        let body = body.as_object().unwrap_or(&empty);
        let number = |name: &str| -> Result<Option<i32>, InvalidSetting> {
            match body.get(name) {
                Some(value @ Value::Number(_)) => whole(value).map(Some).ok_or_else(|| {
                    InvalidSetting(format!("{name} must be a whole number the app can store"))
                }),
                _ => Ok(None),
            }
        };
        let text = |name: &str| match body.get(name) {
            Some(Value::String(text)) => Some(text.clone()),
            _ => None,
        };
        let choice = |name: &str, choices: &[i32]| -> Result<Option<i32>, InvalidSetting> {
            Ok(number(name)
                .unwrap_or(None)
                .filter(|value| choices.contains(value)))
        };

        let ai_daily_cap_cents = match body.get("aiDailyCapCents") {
            None => None,
            Some(value) => Some(
                whole(value)
                    .filter(|cents| (0..=MOST_AI_DAILY_CAP_CENTS).contains(cents))
                    .ok_or_else(|| {
                        InvalidSetting(format!(
                            "aiDailyCapCents must be an integer in [0, {MOST_AI_DAILY_CAP_CENTS}]"
                        ))
                    })?,
            ),
        };
        let graph_staleness_ms = match body.get("graphStalenessMs") {
            None => None,
            Some(value) => Some(
                whole(value)
                    .filter(|ms| GRAPH_STALENESS.contains(ms))
                    .ok_or_else(|| {
                        let choices = GRAPH_STALENESS.map(|ms| ms.to_string()).join(", ");
                        InvalidSetting(format!("graphStalenessMs must be one of {choices}"))
                    })?,
            ),
        };
        let last_synced_at = text("lastSyncedAt")
            .map(|date| {
                date.parse()
                    .map_err(|_| InvalidSetting("lastSyncedAt must be a date".into()))
            })
            .transpose()?;

        Ok(Self {
            sync_interval: number("syncInterval")?,
            last_synced_at,
            glow_level: text("glowLevel").filter(|level| GLOW_LEVELS.contains(&level.as_str())),
            trending_repo_count: choice("trendingRepoCount", &TRENDING_REPO_COUNTS)?,
            recommended_repo_count: choice("recommendedRepoCount", &RECOMMENDED_REPO_COUNTS)?,
            scout_min_repos: choice("scoutMinRepos", &SCOUT_MIN_REPOS)?,
            security_staleness_days: number("securityStalenessDays")?,
            security_default_preset: text("securityDefaultPreset"),
            fork_staleness_threshold: choice("forkStalenessThreshold", &FORK_STALENESS_THRESHOLDS)?,
            enable_ai_explanations: body.get("enableAiExplanations").and_then(Value::as_bool),
            ai_daily_cap_cents,
            graph_staleness_ms,
        })
    }
}

/// The columns, in the order of [`UserSettings`].
const COLUMNS: &str = "syncInterval AS sync_interval, glowLevel AS glow_level, \
     trendingRepoCount AS trending_repo_count, recommendedRepoCount AS recommended_repo_count, \
     scoutMinRepos AS scout_min_repos, securityStalenessDays AS security_staleness_days, \
     securityDefaultPreset AS security_default_preset, \
     forkStalenessThreshold AS fork_staleness_threshold, \
     enableAiExplanations AS enable_ai_explanations, aiDailyCapCents AS ai_daily_cap_cents, \
     graphStalenessMs AS graph_staleness_ms, lastSyncedAt AS last_synced_at";

impl Database {
    /// The user's settings, or the defaults if they haven't changed any.
    pub async fn user_settings(&self, user_id: &str) -> Result<UserSettings, Error> {
        let settings: Option<UserSettings> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {COLUMNS} FROM UserSettings WHERE userId = ?"
        )))
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?;
        Ok(settings.unwrap_or_default())
    }

    /// Changes the settings that `change` has, making the user's row if they have none.
    /// Returns all of them. A change of nothing doesn't touch an existing row.
    pub async fn change_user_settings(
        &self,
        user_id: &str,
        change: &SettingsChange,
    ) -> Result<UserSettings, Error> {
        let now = Timestamp::now();
        let mut transaction = self.pool().begin().await?;
        sqlx::query(
            "INSERT INTO UserSettings (id, userId, updatedAt) VALUES (?, ?, ?) \
             ON CONFLICT (userId) DO NOTHING",
        )
        .bind(new_id())
        .bind(user_id)
        .bind(now)
        .execute(&mut *transaction)
        .await?;
        // A change of nothing leaves the row as it is, update time and all.
        if *change == SettingsChange::default() {
            let settings = sqlx::query_as(sqlx::AssertSqlSafe(format!(
                "SELECT {COLUMNS} FROM UserSettings WHERE userId = ?"
            )))
            .bind(user_id)
            .fetch_one(&mut *transaction)
            .await?;
            transaction.commit().await?;
            return Ok(settings);
        }
        let settings = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "UPDATE UserSettings SET \
                 syncInterval = coalesce(?, syncInterval), \
                 lastSyncedAt = coalesce(?, lastSyncedAt), \
                 glowLevel = coalesce(?, glowLevel), \
                 trendingRepoCount = coalesce(?, trendingRepoCount), \
                 recommendedRepoCount = coalesce(?, recommendedRepoCount), \
                 scoutMinRepos = coalesce(?, scoutMinRepos), \
                 securityStalenessDays = coalesce(?, securityStalenessDays), \
                 securityDefaultPreset = coalesce(?, securityDefaultPreset), \
                 forkStalenessThreshold = coalesce(?, forkStalenessThreshold), \
                 enableAiExplanations = coalesce(?, enableAiExplanations), \
                 aiDailyCapCents = coalesce(?, aiDailyCapCents), \
                 graphStalenessMs = coalesce(?, graphStalenessMs), \
                 updatedAt = ? \
             WHERE userId = ? RETURNING {COLUMNS}"
        )))
        .bind(change.sync_interval)
        .bind(change.last_synced_at)
        .bind(&change.glow_level)
        .bind(change.trending_repo_count)
        .bind(change.recommended_repo_count)
        .bind(change.scout_min_repos)
        .bind(change.security_staleness_days)
        .bind(&change.security_default_preset)
        .bind(change.fork_staleness_threshold)
        .bind(change.enable_ai_explanations)
        .bind(change.ai_daily_cap_cents)
        .bind(change.graph_staleness_ms)
        .bind(now)
        .bind(user_id)
        .fetch_one(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(settings)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn leaves_out_a_setting_of_the_wrong_type_or_outside_its_choices() {
        let change = SettingsChange::read(&json!({
            "glowLevel": "blinding",
            "trendingRepoCount": 7,
            "recommendedRepoCount": "ten",
            "enableAiExplanations": "yes",
            "syncInterval": "daily",
        }))
        .unwrap();
        assert_eq!(change, SettingsChange::default());
    }

    #[test]
    fn refuses_a_daily_cap_or_a_graph_staleness_outside_its_range() {
        for body in [
            json!({ "aiDailyCapCents": -1 }),
            json!({ "aiDailyCapCents": 100_001 }),
            json!({ "aiDailyCapCents": 1.5 }),
            json!({ "aiDailyCapCents": "5" }),
            json!({ "aiDailyCapCents": null }),
            json!({ "graphStalenessMs": 12345 }),
            json!({ "graphStalenessMs": "0" }),
        ] {
            assert!(SettingsChange::read(&body).is_err(), "{body}");
        }
    }

    #[test]
    fn says_which_values_the_daily_cap_and_the_graph_staleness_allow() {
        let refusal = |body| SettingsChange::read(&body).unwrap_err().to_string();
        assert_eq!(
            refusal(json!({ "aiDailyCapCents": -1 })),
            "aiDailyCapCents must be an integer in [0, 100000]"
        );
        assert_eq!(
            refusal(json!({ "graphStalenessMs": 12345 })),
            "graphStalenessMs must be one of 0, 60000, 300000, 900000, 3600000"
        );
    }

    #[test]
    fn refuses_a_number_that_the_database_cant_hold_and_a_date_it_cant_read() {
        for body in [
            json!({ "syncInterval": 1.5 }),
            json!({ "securityStalenessDays": 3_000_000_000_i64 }),
            json!({ "lastSyncedAt": "yesterday" }),
        ] {
            assert!(SettingsChange::read(&body).is_err(), "{body}");
        }
    }

    #[test]
    fn reads_a_whole_number_written_with_a_fraction_of_zero() {
        let change = SettingsChange::read(&json!({ "aiDailyCapCents": 250.0 })).unwrap();
        assert_eq!(change.ai_daily_cap_cents, Some(250));
    }

    #[test]
    fn a_body_that_isnt_an_object_changes_nothing() {
        assert_eq!(
            SettingsChange::read(&json!([1, 2])).unwrap(),
            SettingsChange::default()
        );
    }
}
