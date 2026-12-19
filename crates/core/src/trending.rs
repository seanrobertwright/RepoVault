//! The trending page: GitHub's trending repos, the ones the user's AI provider recommends
//! from them, and the rest ranked by how well they match the user's own repos, tags,
//! feedback and what they looked at lately. Repos the user dismissed are left out.
//!
//! Each user's answer is kept for five minutes, as the Next.js version kept it. Without a
//! working AI provider, or past the user's daily AI limit, the recommendations are ranked
//! by relevance instead, and the answer says why.

use std::{
    collections::{HashMap, HashSet},
    sync::Mutex,
};

use chrono::TimeDelta;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::{
    Ai, Database, Error,
    ai::{Message, Question, QuestionOptions, Role},
    date::Timestamp,
    github::{Address, AsUser, GitHubError},
};

/// How long a user's answer is kept.
pub const TRENDING_KEPT_FOR: TimeDelta = TimeDelta::minutes(5);

/// The repos GitHub is asked for at least, so that there are enough to recommend from.
const LEAST_FETCHED: u32 = 50;

/// The most of the user's saved repos that the AI is shown: the ones saved last. The
/// ranking without AI reads them all, but a prompt grows with each one, and so does what
/// it costs.
pub const MOST_REPOS_IN_PROMPT: usize = 200;

/// How far back a repo may have been created to count as trending.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum TimeWindow {
    Day,
    #[default]
    Week,
    Month,
}

impl TimeWindow {
    fn days(self) -> i64 {
        match self {
            Self::Day => 1,
            Self::Week => 7,
            Self::Month => 30,
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Day => "day",
            Self::Week => "week",
            Self::Month => "month",
        }
    }
}

/// How the page orders what it shows. The answer only passes it back.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum TrendingSort {
    #[default]
    Personalized,
    Trending,
}

/// What `GET /api/trending` asks for, read from its query parameters.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TrendingQuery {
    pub window: TimeWindow,
    pub language: Option<String>,
    pub sort: TrendingSort,
    /// Ask GitHub and the AI again instead of using the kept answer.
    pub refresh: bool,
    /// How many trending repos to show, from 5 to 100.
    pub limit: u32,
    /// How many repos to recommend, from 5 to 100.
    pub recommended_limit: u32,
    /// The repos the user looked at lately, as `owner/name`, which rank their kind higher.
    pub recently_viewed: Vec<String>,
}

/// Why the query parameters can't be used. Its text is the answer's message.
#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub enum InvalidTrendingQuery {
    #[error("Invalid window parameter. Use day, week, or month.")]
    Window,
    #[error("Invalid sort parameter. Use personalized or trending.")]
    Sort,
    #[error("{0} must be a whole number")]
    NotANumber(&'static str),
}

impl TrendingQuery {
    /// Reads the query parameters as the Next.js version did, except that a sort or a
    /// count that isn't one is refused. A missing or empty parameter takes its default.
    pub fn read(parameters: &HashMap<String, String>) -> Result<Self, InvalidTrendingQuery> {
        let given = |name: &str| {
            parameters
                .get(name)
                .map(String::as_str)
                .filter(|value| !value.is_empty())
        };
        let window = match given("window") {
            None | Some("week") => TimeWindow::Week,
            Some("day") => TimeWindow::Day,
            Some("month") => TimeWindow::Month,
            Some(_) => return Err(InvalidTrendingQuery::Window),
        };
        let sort = match given("sort") {
            None | Some("personalized") => TrendingSort::Personalized,
            Some("trending") => TrendingSort::Trending,
            Some(_) => return Err(InvalidTrendingQuery::Sort),
        };
        let count = |name: &'static str, default: i64| -> Result<u32, InvalidTrendingQuery> {
            let Some(text) = given(name) else {
                return Ok(default as u32);
            };
            let number: i64 = text
                .parse()
                .map_err(|_| InvalidTrendingQuery::NotANumber(name))?;
            // As before, 0 means the default.
            let number = if number == 0 { default } else { number };
            Ok(number.clamp(5, 100) as u32)
        };
        Ok(Self {
            window,
            language: given("language").map(str::to_owned),
            sort,
            refresh: given("refresh") == Some("true"),
            limit: count("limit", 50)?,
            recommended_limit: count("recommendedLimit", 10)?,
            recently_viewed: given("recentlyViewed")
                .map(|list| {
                    list.split(',')
                        .filter(|name| !name.is_empty())
                        .map(str::to_owned)
                        .collect()
                })
                .unwrap_or_default(),
        })
    }

    /// The key of the kept answer. The sort and the recently viewed repos aren't in it,
    /// as they weren't in the Next.js version.
    fn key(&self, user_id: &str) -> String {
        format!(
            "{user_id}:{}:{}:{}:{}",
            self.window.name(),
            self.language.as_deref().unwrap_or("all"),
            self.limit,
            self.recommended_limit
        )
    }
}

/// A repo the AI or the ranking recommends to the user.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RecommendedTrendingRepo {
    #[specta(type = i32)]
    pub github_id: i64,
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub description: Option<String>,
    pub url: String,
    pub language: Option<String>,
    #[specta(type = i32)]
    pub stargazers_count: i64,
    #[specta(type = i32)]
    pub forks_count: i64,
    /// Why it's recommended.
    pub reason: String,
    pub topics: Vec<String>,
    /// How well it matches the user, from 0 to 10.
    pub personal_score: i32,
    pub why_trending: String,
}

/// A trending repo that isn't among the recommendations.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TrendingRepo {
    #[specta(type = i32)]
    pub github_id: i64,
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub description: Option<String>,
    pub url: String,
    pub language: Option<String>,
    #[specta(type = i32)]
    pub stargazers_count: i64,
    #[specta(type = i32)]
    pub forks_count: i64,
    pub topics: Vec<String>,
    pub why_trending: String,
}

/// The filters the answer is for.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TrendingFilters {
    pub time_window: TimeWindow,
    pub language: Option<String>,
    pub sort: TrendingSort,
}

/// Who ranked the recommendations.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "kebab-case")]
pub enum RankedBy {
    /// The user's AI provider.
    AiAgent,
    /// The relevance ranking, without AI.
    Fallback,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TrendingMeta {
    pub source: RankedBy,
    /// The AI model that ranked them.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub model: Option<String>,
    /// When the kept answer was made, if this is one.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub cached_at: Option<Timestamp>,
    pub refreshed_at: Timestamp,
    /// Why the AI didn't rank them, in words for the user, when it didn't.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub ai_unavailable: Option<String>,
}

/// The trending page's repos.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TrendingRepos {
    pub for_you: Vec<RecommendedTrendingRepo>,
    pub explore: Vec<TrendingRepo>,
    pub filters: TrendingFilters,
    pub meta: TrendingMeta,
}

/// What `GET /api/trending` answers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(untagged)]
pub enum TrendingAnswer {
    Repos(TrendingRepos),
    /// GitHub's search rate limit stopped it.
    #[serde(rename_all = "camelCase")]
    RateLimited {
        rate_limited: bool,
        /// When the limit ends, in seconds since 1970, if GitHub said.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[specta(type = Option<i32>, optional)]
        reset_at: Option<i64>,
    },
}

/// Each user's answers of the last five minutes, by what they asked for.
#[derive(Debug, Default)]
pub struct TrendingCache(Mutex<HashMap<String, Kept>>);

#[derive(Clone, Debug)]
struct Kept {
    repos: TrendingRepos,
    until: Timestamp,
}

impl TrendingCache {
    /// The answer kept for `key` at `now`, marked as kept.
    fn get(&self, key: &str, sort: TrendingSort, now: Timestamp) -> Option<TrendingRepos> {
        let kept = self
            .lock()
            .get(key)
            .filter(|kept| kept.until > now)?
            .clone();
        let mut repos = kept.repos;
        repos.filters.sort = sort;
        repos.meta.cached_at = Some(kept.until.plus(-TRENDING_KEPT_FOR));
        Some(repos)
    }

    fn forget(&self, key: &str) {
        self.lock().remove(key);
    }

    /// Keeps `repos` for five minutes from `now`, and forgets the answers that ended.
    fn keep(&self, key: String, repos: &TrendingRepos, now: Timestamp) {
        let mut entries = self.lock();
        entries.retain(|_, kept| kept.until > now);
        entries.insert(
            key,
            Kept {
                repos: repos.clone(),
                until: now.plus(TRENDING_KEPT_FOR),
            },
        );
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, Kept>> {
        // A panic while holding the lock leaves nothing half-written: each step replaces
        // whole entries.
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

/// A repo as GitHub's repository search lists it.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
struct Found {
    id: i64,
    full_name: String,
    name: String,
    owner: FoundOwner,
    description: Option<String>,
    html_url: String,
    language: Option<String>,
    stargazers_count: i64,
    forks_count: i64,
    pushed_at: Option<String>,
    topics: Option<Vec<String>>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
struct FoundOwner {
    login: String,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Search {
    items: Option<Vec<Found>>,
}

/// A trending repo, as the ranking reads it.
#[derive(Clone, Debug)]
struct Candidate {
    found: Found,
    topics: Vec<String>,
    /// When it was last pushed to.
    pushed: Option<Timestamp>,
}

impl Candidate {
    fn new(found: Found) -> Self {
        Self {
            topics: found.topics.clone().unwrap_or_default(),
            pushed: found.pushed_at.as_deref().and_then(|at| at.parse().ok()),
            found,
        }
    }

    /// Days since it was last pushed to, which is negative for a time to come.
    fn days_since_push(&self, now: Timestamp) -> Option<f64> {
        self.pushed
            .map(|pushed| now.since(&pushed).num_milliseconds() as f64 / 86_400_000.0)
    }
}

/// What the ranking knows about the user.
#[derive(Clone, Debug, Default)]
struct Interests {
    /// In the order the user saved them.
    repos: Vec<OwnRepo>,
    /// Thumbs up (`true`) or down, by `owner/name`.
    feedback: HashMap<String, bool>,
    recently_viewed: Vec<String>,
}

/// One of the user's saved repos, with the user's own tags on it.
#[derive(Clone, Debug, Default, Serialize)]
struct OwnRepo {
    #[serde(rename = "name")]
    full_name: String,
    description: Option<String>,
    language: Option<String>,
    tags: Vec<String>,
}

impl Database {
    /// The user's saved repos with their own tags, and their feedback on recommendations.
    async fn interests(&self, user_id: &str) -> Result<Interests, Error> {
        let rows: Vec<(String, String, Option<String>, Option<String>)> = sqlx::query_as(
            "SELECT id, fullName, description, language FROM Repo WHERE userId = ? ORDER BY rowid",
        )
        .bind(user_id)
        .fetch_all(self.pool())
        .await?;
        let tags: Vec<(String, String)> = sqlx::query_as(
            "SELECT RepoTag.repoId, Tag.name FROM RepoTag
             JOIN Tag ON Tag.id = RepoTag.tagId
             JOIN Repo ON Repo.id = RepoTag.repoId
             WHERE Repo.userId = ? AND Tag.userId = ?
             ORDER BY RepoTag.rowid",
        )
        .bind(user_id)
        .bind(user_id)
        .fetch_all(self.pool())
        .await?;
        let feedback: Vec<(String, String)> = sqlx::query_as(
            "SELECT repoFullName, feedback FROM RecommendationFeedback WHERE userId = ?",
        )
        .bind(user_id)
        .fetch_all(self.pool())
        .await?;
        let mut tags_of: HashMap<String, Vec<String>> = HashMap::new();
        for (repo_id, tag) in tags {
            tags_of.entry(repo_id).or_default().push(tag);
        }
        Ok(Interests {
            repos: rows
                .into_iter()
                .map(|(id, full_name, description, language)| OwnRepo {
                    tags: tags_of.remove(&id).unwrap_or_default(),
                    full_name,
                    description,
                    language,
                })
                .collect(),
            feedback: feedback
                .into_iter()
                .map(|(repo, feedback)| (repo, feedback == "up"))
                .collect(),
            recently_viewed: Vec::new(),
        })
    }

    /// The repos the user dismissed from recommendations, as `owner/name`.
    async fn dismissed(&self, user_id: &str) -> Result<HashSet<String>, Error> {
        let names: Vec<String> =
            sqlx::query_scalar("SELECT repoFullName FROM DismissedRepo WHERE userId = ?")
                .bind(user_id)
                .fetch_all(self.pool())
                .await?;
        Ok(names.into_iter().collect())
    }
}

/// Everything `trending` needs.
pub struct TrendingSources<'a> {
    pub database: &'a Database,
    pub ai: &'a Ai,
    pub github: &'a AsUser<'a>,
    pub cache: &'a TrendingCache,
}

/// The user's trending page at `now`: the answer kept for what they asked, unless they
/// asked to refresh, or else GitHub's trending repos ranked for them.
pub async fn trending(
    sources: &TrendingSources<'_>,
    user_id: &str,
    query: &TrendingQuery,
    now: Timestamp,
) -> Result<TrendingAnswer, GitHubError> {
    let key = query.key(user_id);
    if query.refresh {
        sources.cache.forget(&key);
    } else if let Some(kept) = sources.cache.get(&key, query.sort, now) {
        return Ok(TrendingAnswer::Repos(kept));
    }

    let mut interests = sources.database.interests(user_id).await?;
    interests.recently_viewed = query.recently_viewed.clone();
    let dismissed = sources.database.dismissed(user_id).await?;

    let fetched = query.limit.max(query.recommended_limit).max(LEAST_FETCHED);
    let created_after = now
        .plus(-TimeDelta::days(query.window.days()))
        .iso_utc_day();
    let mut search = format!("created:>{created_after} stars:>50");
    if let Some(language) = &query.language {
        search.push_str(&format!(" language:{language}"));
    }
    let address = Address::new(&["search", "repositories"])
        .with("q", &search)
        .with("sort", "stars")
        .with("order", "desc")
        .with("per_page", fetched);
    let candidates: Vec<Candidate> = match sources.github.get_json::<Search>(&address).await {
        Ok(found) => found
            .items
            .unwrap_or_default()
            .into_iter()
            .map(Candidate::new)
            .collect(),
        Err(GitHubError::Refused(refusal)) if matches!(refusal.status, 403 | 429) => {
            return Ok(TrendingAnswer::RateLimited {
                rate_limited: true,
                reset_at: refusal.reset(),
            });
        }
        Err(failure) => return Err(failure),
    };

    let recommended =
        match ai_recommendations(sources, user_id, &interests, &candidates, query, now).await? {
            Ok(Recommended { picks, model }) => {
                let picked: HashSet<&str> = picks
                    .iter()
                    .map(|(candidate, _)| candidate.found.full_name.as_str())
                    .collect();
                let missing = (query.recommended_limit as usize).saturating_sub(picks.len());
                let filled = by_relevance(
                    candidates
                        .iter()
                        .filter(|candidate| !picked.contains(candidate.found.full_name.as_str())),
                    &interests,
                    now,
                )
                .into_iter()
                .take(missing);
                let mut picks = picks;
                picks.extend(filled);
                Ranking {
                    picks,
                    source: RankedBy::AiAgent,
                    model: Some(model),
                    unavailable: None,
                }
            }
            Err(why) => Ranking {
                picks: by_relevance(candidates.iter(), &interests, now)
                    .into_iter()
                    .take(query.recommended_limit as usize)
                    .collect(),
                source: RankedBy::Fallback,
                model: None,
                unavailable: Some(why),
            },
        };

    let signals = Signals::of(&interests);
    let picked_ids: HashSet<i64> = recommended
        .picks
        .iter()
        .map(|(candidate, _)| candidate.found.id)
        .collect();
    let for_you = recommended
        .picks
        .iter()
        .filter(|(candidate, _)| !dismissed.contains(&candidate.found.full_name))
        .take(query.recommended_limit as usize)
        .map(|(candidate, reason)| {
            let found = &candidate.found;
            RecommendedTrendingRepo {
                github_id: found.id,
                full_name: found.full_name.clone(),
                name: found.name.clone(),
                owner: found.owner.login.clone(),
                description: found.description.clone(),
                url: found.html_url.clone(),
                language: found.language.clone(),
                stargazers_count: found.stargazers_count,
                forks_count: found.forks_count,
                reason: reason.clone(),
                topics: candidate.topics.clone(),
                personal_score: signals.personal_score(candidate, now),
                why_trending: signals.why_trending(candidate, true, now),
            }
        })
        .collect();
    let explore = candidates
        .iter()
        .filter(|candidate| !picked_ids.contains(&candidate.found.id))
        .filter(|candidate| !dismissed.contains(&candidate.found.full_name))
        .take(query.limit as usize)
        .map(|candidate| {
            let found = &candidate.found;
            TrendingRepo {
                github_id: found.id,
                full_name: found.full_name.clone(),
                name: found.name.clone(),
                owner: found.owner.login.clone(),
                description: found.description.clone(),
                url: found.html_url.clone(),
                language: found.language.clone(),
                stargazers_count: found.stargazers_count,
                forks_count: found.forks_count,
                topics: candidate.topics.clone(),
                why_trending: signals.why_trending(candidate, false, now),
            }
        })
        .collect();
    let repos = TrendingRepos {
        for_you,
        explore,
        filters: TrendingFilters {
            time_window: query.window,
            language: query.language.clone(),
            sort: query.sort,
        },
        meta: TrendingMeta {
            source: recommended.source,
            model: recommended.model,
            cached_at: None,
            refreshed_at: now,
            ai_unavailable: recommended.unavailable,
        },
    };
    sources.cache.keep(key, &repos, now);
    Ok(TrendingAnswer::Repos(repos))
}

/// The recommendations, each with its reason, and who ranked them.
struct Ranking<'a> {
    picks: Vec<(&'a Candidate, String)>,
    source: RankedBy,
    model: Option<String>,
    unavailable: Option<String>,
}

/// What the AI recommended, in its order.
struct Recommended<'a> {
    picks: Vec<(&'a Candidate, String)>,
    model: String,
}

/// The message for a user past their daily AI limit.
pub const DAILY_LIMIT_REACHED: &str = "You've reached your daily AI spending limit, so these are ranked by relevance. Raise the limit in Settings > AI Features, or wait for it to reset.";

/// The message for an AI answer that isn't the JSON asked for.
const UNREADABLE: &str =
    "The AI provider's answer couldn't be read, so these are ranked by relevance.";

/// Asks the user's AI provider to recommend from the candidates, within their daily
/// limit. The inner `Err` says, for the user, why the AI didn't.
async fn ai_recommendations<'a>(
    sources: &TrendingSources<'_>,
    user_id: &str,
    interests: &Interests,
    candidates: &'a [Candidate],
    query: &TrendingQuery,
    now: Timestamp,
) -> Result<Result<Recommended<'a>, String>, Error> {
    let spend = sources.database.ai_spend(user_id, now).await?;
    if spend.spend_cents >= spend.cap_cents {
        return Ok(Err(DAILY_LIMIT_REACHED.to_owned()));
    }
    let question = Question {
        feature: Some("recommendations".to_owned()),
        messages: Some(prompt(interests, candidates, query.recommended_limit)),
        options: Some(QuestionOptions {
            max_tokens: Some(4096),
            temperature: Some(0.3),
        }),
    };
    let answer = match sources.ai.answer(user_id, &question).await {
        Ok(answer) => answer,
        Err(crate::AnswerError::Database(failure)) => return Err(failure),
        Err(why) => return Ok(Err(why.to_string())),
    };
    let Some(recommendations) = read_recommendations(&answer.content) else {
        return Ok(Err(UNREADABLE.to_owned()));
    };
    let picks = recommendations
        .into_iter()
        .filter_map(|(full_name, reason)| {
            let candidate = candidates
                .iter()
                .find(|candidate| candidate.found.full_name == full_name)?;
            let reason = reason
                .filter(|reason| !reason.is_empty())
                .unwrap_or_else(|| "Recommended by AI analysis.".to_owned());
            Some((candidate, reason))
        })
        .collect();
    Ok(Ok(Recommended {
        picks,
        model: answer.model,
    }))
}

/// The messages that ask for `limit` recommendations, as the Next.js version wrote them,
/// with at most [`MOST_REPOS_IN_PROMPT`] of the user's repos.
fn prompt(interests: &Interests, candidates: &[Candidate], limit: u32) -> Vec<Message> {
    #[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    struct Offered<'a> {
        full_name: &'a str,
        description: &'a Option<String>,
        language: &'a Option<String>,
    }
    let offered: Vec<Offered> = candidates
        .iter()
        .map(|candidate| Offered {
            full_name: &candidate.found.full_name,
            description: &candidate.found.description,
            language: &candidate.found.language,
        })
        .collect();
    let latest = &interests.repos[interests.repos.len().saturating_sub(MOST_REPOS_IN_PROMPT)..];
    vec![
        Message {
            role: Role::System,
            content: format!(
                "You are a JSON API that recommends GitHub repositories. You MUST respond with ONLY valid JSON, no other text.

OUTPUT FORMAT:
{{\"recommendations\": [{{\"fullName\": \"owner/repo\", \"reason\": \"A personalized 2-sentence explanation.\"}}]}}

RULES:
- Recommend exactly {limit} repositories from the TRENDING list
- Each \"fullName\" must exactly match one from the trending list
- Each \"reason\" should reference the user's interests and explain relevance
- Respond with ONLY the JSON object — no markdown, no explanation"
            ),
        },
        Message {
            role: Role::User,
            content: format!(
                "MY REPOSITORIES:\n{}\n\nTRENDING REPOSITORIES TO CHOOSE FROM:\n{}",
                pretty(&latest),
                pretty(&offered),
            ),
        },
    ]
}

/// JSON written with two spaces, as `JSON.stringify(value, null, 2)` writes it.
fn pretty(value: &impl Serialize) -> String {
    serde_json::to_string_pretty(value).unwrap_or_else(|_| "[]".to_owned())
}

/// The recommendations in an AI answer, as `owner/name` and reason: the JSON object in it,
/// with or without a code fence around it. `None` when there is none to read.
fn read_recommendations(text: &str) -> Option<Vec<(String, Option<String>)>> {
    let mut cleaned = text.trim();
    if let Some(rest) = cleaned.strip_prefix("```json") {
        cleaned = rest;
    } else if let Some(rest) = cleaned.strip_prefix("```") {
        cleaned = rest;
    }
    if let Some(rest) = cleaned.strip_suffix("```") {
        cleaned = rest;
    }
    let cleaned = cleaned.trim();
    let parsed = serde_json::from_str::<Value>(cleaned).ok().or_else(|| {
        let start = cleaned.find('{')?;
        let end = cleaned.rfind('}')?;
        (start < end)
            .then(|| serde_json::from_str::<Value>(&cleaned[start..=end]).ok())
            .flatten()
    })?;
    let list = match parsed.get("recommendations") {
        None | Some(Value::Null) | Some(Value::Bool(false)) => return Some(Vec::new()),
        Some(Value::Array(list)) => list,
        Some(_) => return None,
    };
    Some(
        list.iter()
            .map(|item| {
                let text = |name: &str| item.get(name).and_then(Value::as_str).map(str::to_owned);
                (text("fullName").unwrap_or_default(), text("reason"))
            })
            .collect(),
    )
}

/// The candidates by relevance to the user, the most relevant first, each with its reason.
/// Candidates as relevant as each other keep their order.
fn by_relevance<'a>(
    candidates: impl Iterator<Item = &'a Candidate>,
    interests: &Interests,
    now: Timestamp,
) -> Vec<(&'a Candidate, String)> {
    let mut scored: Vec<(i32, &Candidate, String)> = candidates
        .map(|candidate| {
            let (score, reason) = relevance(candidate, interests, now);
            (score, candidate, reason)
        })
        .collect();
    scored.sort_by_key(|(score, _, _)| std::cmp::Reverse(*score));
    scored
        .into_iter()
        .map(|(_, candidate, reason)| (candidate, reason))
        .collect()
}

/// How relevant a candidate is to the user, from 0 to 10, and why in words.
fn relevance(candidate: &Candidate, interests: &Interests, now: Timestamp) -> (i32, String) {
    let found = &candidate.found;
    let mut score = 0;
    let mut reasons: Vec<String> = Vec::new();
    let lowercase = |text: &str| text.to_lowercase();

    let languages: HashSet<String> = interests
        .repos
        .iter()
        .filter_map(|repo| repo.language.as_deref().filter(|l| !l.is_empty()))
        .map(lowercase)
        .collect();
    if let Some(language) = found.language.as_deref().filter(|l| !l.is_empty())
        && languages.contains(&lowercase(language))
    {
        score += 3;
        reasons.push(format!(
            "Written in {language}, which matches your collection"
        ));
    }

    let tags: HashSet<String> = interests
        .repos
        .iter()
        .flat_map(|repo| &repo.tags)
        .map(|tag| lowercase(tag))
        .collect();
    let topics: Vec<String> = candidate.topics.iter().map(|t| lowercase(t)).collect();
    let overlap: Vec<&String> = topics
        .iter()
        .filter(|topic| tags.contains(*topic))
        .collect();
    if !overlap.is_empty() {
        score += (overlap.len() as i32 * 2).min(4);
        let named: Vec<&str> = overlap.iter().take(3).map(|topic| topic.as_str()).collect();
        reasons.push(format!(
            "Topics overlap with your interests: {}",
            named.join(", ")
        ));
    }

    if found.stargazers_count > 1000 {
        score += 2;
        reasons.push(format!(
            "Popular project with {} stars",
            with_thousands(found.stargazers_count)
        ));
    } else if found.stargazers_count > 100 {
        score += 1;
    }

    if candidate
        .days_since_push(now)
        .is_some_and(|days| days < 7.0)
    {
        score += 1;
        reasons.push("Recently active".to_owned());
    }

    if !interests.recently_viewed.is_empty() {
        let recent: Vec<&OwnRepo> = interests
            .repos
            .iter()
            .filter(|repo| interests.recently_viewed.contains(&repo.full_name))
            .collect();
        let recent_languages: HashSet<String> = recent
            .iter()
            .filter_map(|repo| repo.language.as_deref().filter(|l| !l.is_empty()))
            .map(lowercase)
            .collect();
        let recent_tags: HashSet<String> = recent
            .iter()
            .flat_map(|repo| &repo.tags)
            .map(|tag| lowercase(tag))
            .collect();
        let mut boost = 0;
        if let Some(language) = found.language.as_deref().filter(|l| !l.is_empty())
            && recent_languages.contains(&lowercase(language))
        {
            boost += 1;
        }
        if topics.iter().any(|topic| recent_tags.contains(topic)) {
            boost += 1;
        }
        if boost > 0 {
            score += boost;
            reasons.push("Matches your recent activity".to_owned());
        }
    }

    if let Some(up) = interests.feedback.get(&found.full_name) {
        score += if *up { 2 } else { -3 };
    }

    let reason = if reasons.is_empty() {
        format!(
            "Trending {} project.",
            found
                .language
                .as_deref()
                .filter(|l| !l.is_empty())
                .unwrap_or("open-source")
        )
    } else {
        format!("{}.", reasons.join(". "))
    };
    (score.clamp(0, 10), reason)
}

/// The user's languages and tags, lowercase, for the personal score and why a repo trends.
struct Signals {
    languages: HashSet<String>,
    topics: HashSet<String>,
}

impl Signals {
    fn of(interests: &Interests) -> Self {
        Self {
            languages: interests
                .repos
                .iter()
                .filter_map(|repo| repo.language.as_deref().filter(|l| !l.is_empty()))
                .map(str::to_lowercase)
                .collect(),
            topics: interests
                .repos
                .iter()
                .flat_map(|repo| &repo.tags)
                .map(|tag| tag.to_lowercase())
                .collect(),
        }
    }

    fn speaks(&self, language: Option<&str>) -> bool {
        language.is_some_and(|language| self.languages.contains(&language.to_lowercase()))
    }

    /// How well a candidate matches the user, from 0 to 10.
    fn personal_score(&self, candidate: &Candidate, now: Timestamp) -> i32 {
        let mut score = 0;
        if self.speaks(
            candidate
                .found
                .language
                .as_deref()
                .filter(|l| !l.is_empty()),
        ) {
            score += 3;
        }
        let overlap = candidate
            .topics
            .iter()
            .filter(|topic| self.topics.contains(&topic.to_lowercase()))
            .count();
        score += overlap.min(3) as i32;
        if candidate.found.stargazers_count > 5000 {
            score += 2;
        } else if candidate.found.stargazers_count > 500 {
            score += 1;
        }
        match candidate.days_since_push(now) {
            Some(days) if days < 7.0 => score += 2,
            Some(days) if days < 30.0 => score += 1,
            _ => {}
        }
        score.min(10)
    }

    /// The strongest reason a candidate is on the page, in words.
    fn why_trending(&self, candidate: &Candidate, personal: bool, now: Timestamp) -> String {
        let found = &candidate.found;
        let mut signals: Vec<String> = Vec::new();
        if found.stargazers_count > 1000 {
            signals.push(format!("{} stars", with_thousands(found.stargazers_count)));
        }
        if let Some(language) = found.language.as_deref().filter(|l| !l.is_empty()) {
            if personal && self.speaks(Some(language)) {
                signals.push(format!("Matches your {language} repos"));
            } else {
                signals.push(format!("Trending in {language}"));
            }
        }
        let matched: Vec<&str> = candidate
            .topics
            .iter()
            .filter(|topic| self.topics.contains(&topic.to_lowercase()))
            .map(String::as_str)
            .collect();
        if !matched.is_empty() {
            signals.push(format!(
                "Matches your interests: {}",
                matched[..matched.len().min(2)].join(", ")
            ));
        }
        if candidate
            .days_since_push(now)
            .is_some_and(|days| days < 3.0)
        {
            signals.push("Active in last 3 days".to_owned());
        }
        signals
            .into_iter()
            .next()
            .unwrap_or_else(|| "Trending on GitHub".to_owned())
    }
}

/// A whole number with a comma between each group of three digits, as
/// `toLocaleString()` writes it in English.
fn with_thousands(number: i64) -> String {
    let digits = number.unsigned_abs().to_string();
    let mut text = String::with_capacity(digits.len() + digits.len() / 3 + 1);
    if number < 0 {
        text.push('-');
    }
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            text.push(',');
        }
        text.push(digit);
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    fn repos(sort: TrendingSort, at: Timestamp) -> TrendingRepos {
        TrendingRepos {
            for_you: Vec::new(),
            explore: Vec::new(),
            filters: TrendingFilters {
                time_window: TimeWindow::Week,
                language: None,
                sort,
            },
            meta: TrendingMeta {
                source: RankedBy::Fallback,
                model: None,
                cached_at: None,
                refreshed_at: at,
                ai_unavailable: None,
            },
        }
    }

    #[test]
    fn a_kept_answer_ends_five_minutes_after_it_was_made() {
        let cache = TrendingCache::default();
        let made: Timestamp = "2026-03-01T09:00:00.000Z".parse().unwrap();
        cache.keep(
            "ada".to_owned(),
            &repos(TrendingSort::Personalized, made),
            made,
        );

        let just_before = made.plus(TimeDelta::minutes(5) - TimeDelta::milliseconds(1));
        let kept = cache
            .get("ada", TrendingSort::Trending, just_before)
            .expect("kept for five minutes");
        assert_eq!(kept.meta.cached_at, Some(made));
        assert_eq!(kept.filters.sort, TrendingSort::Trending);
        assert_eq!(kept.meta.refreshed_at, made);

        assert_eq!(
            cache.get(
                "ada",
                TrendingSort::Trending,
                made.plus(TimeDelta::minutes(5))
            ),
            None
        );
        assert_eq!(cache.get("bob", TrendingSort::Personalized, made), None);
    }

    #[test]
    fn keeping_an_answer_forgets_the_ones_that_ended() {
        let cache = TrendingCache::default();
        let made: Timestamp = "2026-03-01T09:00:00.000Z".parse().unwrap();
        cache.keep(
            "ada".to_owned(),
            &repos(TrendingSort::Personalized, made),
            made,
        );
        let later = made.plus(TimeDelta::minutes(6));
        cache.keep(
            "bob".to_owned(),
            &repos(TrendingSort::Personalized, later),
            later,
        );

        assert_eq!(cache.lock().len(), 1);
    }
}
