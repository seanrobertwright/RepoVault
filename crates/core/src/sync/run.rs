//! One sync, from GitHub's answers to the rows it stores.
//!
//! It asks GitHub with the user's token. A rate limit pauses the sync until the limit
//! ends, however long that is, and the sync then asks for the same page again, so a
//! limit never ends a list early. While it waits, the job's `lastError` says when it
//! goes on.

use std::{collections::HashSet, future::Future, sync::Arc, time::Duration};

use chrono::TimeDelta;
use serde::Deserialize;
use serde_json::{Value, json};

use super::store::{NewBranch, NewCommit, NewPullRequest, NewTag, ParentLink};
use crate::{
    Ai, Database, Error,
    date::Timestamp,
    github::{Address, AsUser, Cached, GitHub, GitHubError},
    work::{EndedWork, Outcome, WorkEnded},
};

/// The most commits one sync stores, newest first.
const MOST_COMMITS: usize = 2000;
/// GitHub's longest page.
const PER_PAGE: usize = 100;
/// The most pages of branches or tags, so that a list that never ends can't hold a sync.
const MOST_LIST_PAGES: usize = 200;
/// How often one request may meet a rate limit in a row before the sync fails.
const MOST_RATE_LIMIT_WAITS: u32 = 10;
/// The longest wait for one rate limit. GitHub's primary limit ends within the hour.
const LONGEST_WAIT: TimeDelta = TimeDelta::minutes(61);
/// The wait for a rate limit that doesn't say when it ends.
const UNKNOWN_WAIT: TimeDelta = TimeDelta::seconds(60);

/// The pull request that brought in a commit, if any. The query text is the one the
/// Next.js version sent.
const PULL_REQUEST_OF_COMMIT: &str = r"
query CommitPR($owner: String!, $name: String!, $oid: GitObjectID!) {
  rateLimit { cost remaining resetAt nodeCount }
  repository(owner: $owner, name: $name) {
    object(oid: $oid) {
      ... on Commit {
        oid
        associatedPullRequests(first: 1, orderBy: {field: UPDATED_AT, direction: DESC}) {
          nodes {
            number title state url
            author { login }
            baseRefName headRefName
            mergedAt closedAt createdAt updatedAt
            mergeCommit { oid }
          }
        }
      }
    }
  }
}";

/// The sync a job records, of the user's repo `owner/name`.
pub(crate) struct Job {
    pub(crate) id: String,
    pub(crate) user_id: String,
    pub(crate) repo_id: String,
    pub(crate) owner: String,
    pub(crate) name: String,
    /// Classifies the commits that a sync brought.
    pub(crate) ai: Ai,
    pub(crate) started_at: Timestamp,
}

impl Job {
    /// That the sync ended this way now.
    fn ended(&self, outcome: Outcome) -> WorkEnded {
        WorkEnded {
            user_id: self.user_id.clone(),
            repo: format!("{}/{}", self.owner, self.name),
            work: EndedWork::Sync,
            outcome,
            started_at: self.started_at,
            ended_at: Timestamp::now(),
        }
    }
}

/// Why a sync failed, in the words its job records.
#[derive(Debug, thiserror::Error)]
enum Failure {
    #[error("No GitHub account linked")]
    NoToken,
    #[error("{}", describe(.0))]
    GitHub(#[from] GitHubError),
    #[error("{0}")]
    Database(#[from] Error),
    #[error("GitHub's answer isn't what was expected: {0}")]
    Unexpected(String),
}

/// What went wrong with GitHub, as the Next.js version worded it.
fn describe(error: &GitHubError) -> String {
    match error {
        GitHubError::TokenRefused => "GitHub request returned 401".to_owned(),
        GitHubError::Refused(refusal) if refusal.is_rate_limit() => {
            "GitHub API rate limit exceeded".to_owned()
        }
        GitHubError::Refused(refusal) if refusal.status == 404 => "Not found".to_owned(),
        GitHubError::Refused(refusal) => format!(
            "GitHub API error: {} {}",
            refusal.status,
            reqwest::StatusCode::from_u16(refusal.status)
                .ok()
                .and_then(|status| status.canonical_reason())
                .unwrap_or_default()
        ),
        GitHubError::Failed(text) => text.clone(),
        GitHubError::Database(error) => error.to_string(),
    }
}

fn read<T: serde::de::DeserializeOwned>(value: Value) -> Result<T, Failure> {
    serde_json::from_value(value).map_err(|error| Failure::Unexpected(error.to_string()))
}

/// What a sync that didn't fail did.
#[derive(Debug, PartialEq, Eq)]
enum Synced {
    /// Nothing was pushed since the last sync, so nothing changed.
    UpToDate,
    /// It stored what GitHub has, so the graph needs laying out again.
    Changed,
}

/// Runs the sync and records how it ended. A sync that changed the history then lays
/// out the graph again. As in Next.js, the job is already `completed` by then, and a
/// layout that fails is only logged: the graph keeps its old layout until the next sync.
/// It then classifies the new commits in the background, unless the repo's commits are
/// being classified already. The sync ends, as a [`WorkEnded`], when it fails, or else
/// when that classification ends, or now if none started.
pub(crate) async fn run(database: Database, github: Arc<GitHub>, job: Job) {
    let (synced, failure) = match sync(&database, &github, &job).await {
        Ok(synced) => (synced, None),
        Err(failure) => {
            tracing::warn!(job = job.id, %failure, "A sync failed");
            (Synced::UpToDate, Some(failure.to_string()))
        }
    };
    if let Err(error) = database.finish_sync(&job, failure.as_deref()).await {
        tracing::error!(job = job.id, %error, "A sync's end couldn't be recorded");
    }
    if failure.is_some() {
        database.work().ended(job.ended(Outcome::Failed));
        return;
    }
    if synced == Synced::Changed
        && let Err(error) = database.store_layout(&job.user_id, &job.repo_id).await
    {
        tracing::error!(job = job.id, %error, "A synced repo couldn't be laid out");
    }
    if synced == Synced::Changed {
        let classifying = database
            .classify_after_sync(
                job.ai.clone(),
                github,
                &job.user_id,
                &job.repo_id,
                job.started_at,
            )
            .await;
        match classifying {
            // It ends as the sync, when it ends.
            Ok(true) => return,
            Ok(false) => {}
            Err(error) => {
                tracing::error!(job = job.id, %error, "A synced repo's commits couldn't be classified");
            }
        }
    }
    database.work().ended(job.ended(Outcome::Finished));
}

#[derive(Deserialize)]
struct RepoAnswer {
    default_branch: String,
    pushed_at: Option<String>,
}

#[derive(Deserialize)]
struct CommitAnswer {
    sha: String,
    commit: CommitDetails,
    author: Option<Login>,
    parents: Vec<Sha>,
    stats: Option<Stats>,
    files: Option<Vec<Value>>,
}

#[derive(Deserialize)]
struct CommitDetails {
    author: Person,
    committer: Person,
    message: String,
}

#[derive(Deserialize)]
struct Person {
    name: String,
    email: String,
    date: String,
}

#[derive(Deserialize)]
struct Login {
    login: String,
}

#[derive(Deserialize)]
struct Sha {
    sha: String,
}

#[derive(Deserialize)]
struct Stats {
    additions: i32,
    deletions: i32,
}

#[derive(Deserialize)]
struct RefAnswer {
    name: String,
    commit: Sha,
    #[serde(default)]
    protected: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PullRequestAnswer {
    number: i32,
    title: String,
    state: String,
    url: String,
    author: Option<Login>,
    base_ref_name: String,
    head_ref_name: String,
    created_at: String,
    updated_at: String,
    merged_at: Option<String>,
    closed_at: Option<String>,
    merge_commit: Option<Oid>,
}

#[derive(Deserialize)]
struct Oid {
    oid: String,
}

fn date(text: &str) -> Result<Timestamp, Failure> {
    text.parse()
        .map_err(|_| Failure::Unexpected(format!("{text:?} is not a date")))
}

/// The first line of a message, cut to 300 UTF-16 units as JavaScript's `slice` cuts it.
fn subject(message: &str) -> String {
    let line = message.split('\n').next().unwrap_or_default();
    let mut units = 0;
    line.chars()
        .take_while(|c| {
            units += c.len_utf16();
            units <= 300
        })
        .collect()
}

async fn sync(database: &Database, github: &GitHub, job: &Job) -> Result<Synced, Failure> {
    database.mark_sync_running(job).await?;
    let Some(user) = github.as_user(database, &job.user_id).await? else {
        return Err(Failure::NoToken);
    };
    let pace = Pace { database, job };
    let repo_address = Address::new(&["repos", &job.owner, &job.name]);

    let repo: RepoAnswer = read(pace.ask(|| user.get_cached(&repo_address)).await?.data)?;
    let last = database.last_sync(job).await?;
    let pushed_at = repo.pushed_at.as_deref().map(date).transpose()?;
    if let Some((_, Some(last_synced))) = &last
        && pushed_at.is_some_and(|pushed| pushed <= *last_synced)
    {
        // Nothing was pushed since the last sync.
        return Ok(Synced::UpToDate);
    }
    let old_tip = last.and_then(|(tip, _)| tip);

    let (fresh, links) = sync_commits(&user, &pace, job, &repo.default_branch).await?;
    database.link_parents(job, &links).await?;

    let branches: Vec<RefAnswer> = read(Value::Array(
        all_pages(&user, &pace, &repo_address.clone().and("branches")).await?,
    ))?;
    let tags: Vec<RefAnswer> = read(Value::Array(
        all_pages(&user, &pace, &repo_address.clone().and("tags")).await?,
    ))?;
    let branches: Vec<NewBranch> = branches
        .into_iter()
        .map(|branch| NewBranch {
            is_default: branch.name == repo.default_branch,
            name: branch.name,
            head_sha: branch.commit.sha,
            is_protected: branch.protected,
        })
        .collect();
    database.replace_branches(job, &branches).await?;
    let tags: Vec<NewTag> = tags
        .into_iter()
        .map(|tag| NewTag {
            name: tag.name,
            target_sha: tag.commit.sha,
        })
        .collect();
    database.replace_tags(job, &tags).await?;

    for sha in &fresh {
        let data = pace
            .ask(|| {
                user.graphql_data(
                    PULL_REQUEST_OF_COMMIT,
                    json!({ "owner": job.owner, "name": job.name, "oid": sha }),
                )
            })
            .await?;
        let nodes = data
            .pointer("/repository/object/associatedPullRequests/nodes")
            .cloned()
            .unwrap_or(Value::Array(Vec::new()));
        for pull in read::<Vec<PullRequestAnswer>>(nodes)? {
            let pull = NewPullRequest {
                number: pull.number,
                title: pull.title,
                state: pull.state.to_lowercase(),
                author_login: pull.author.map(|author| author.login),
                base_branch: pull.base_ref_name,
                head_branch: pull.head_ref_name,
                merge_commit_sha: pull.merge_commit.map(|commit| commit.oid),
                url: pull.url,
                created_at: date(&pull.created_at)?,
                updated_at: date(&pull.updated_at)?,
                closed_at: pull.closed_at.as_deref().map(date).transpose()?,
                merged_at: pull.merged_at.as_deref().map(date).transpose()?,
            };
            database.store_pull_request(job, sha, &pull).await?;
        }
        // A GraphQL rate limit is in the answer, not its headers.
        let remaining = data.pointer("/rateLimit/remaining").and_then(Value::as_i64);
        if remaining == Some(0) {
            let ends = data
                .pointer("/rateLimit/resetAt")
                .and_then(Value::as_str)
                .and_then(|text| text.parse().ok());
            pace.wait(ends).await?;
        }
    }

    let new_tip = fresh.first().map(String::as_str);
    if let Some(new_tip) = new_tip
        && let Some(old_tip) = old_tip.as_deref()
        && old_tip != new_tip
    {
        database.mark_reachable(job, old_tip, new_tip).await?;
    }

    // With one commit a page, the number of the last page is the number of commits.
    let count_address = repo_address
        .and("commits")
        .with("per_page", 1)
        .with("sha", &repo.default_branch);
    let counted = pace.ask(|| user.get_cached(&count_address)).await?;
    let commit_count = counted.link.as_deref().and_then(last_page);
    let count = commit_count.unwrap_or(i32::try_from(fresh.len()).unwrap_or(i32::MAX));
    database
        .save_sync_state(job, new_tip.or(old_tip.as_deref()), count, branches.len())
        .await?;
    Ok(Synced::Changed)
}

/// The default branch's commits, newest first, stored a page at a time. Returns their
/// SHAs and the links to their parents, which are stored once every page is in.
async fn sync_commits(
    user: &AsUser<'_>,
    pace: &Pace<'_>,
    job: &Job,
    branch: &str,
) -> Result<(Vec<String>, Vec<ParentLink>), Failure> {
    let mut fresh = Vec::new();
    let mut links = Vec::new();
    let mut seen = HashSet::new();
    let mut page = 1;
    while fresh.len() < MOST_COMMITS {
        let address = Address::new(&["repos", &job.owner, &job.name, "commits"])
            .with("sha", branch)
            .with("per_page", PER_PAGE)
            .with("page", page);
        let answer = pace.ask(|| user.get_cached(&address)).await?;
        let (has_more, remaining, reset) = (
            answer.has_more,
            answer.rate_limit_remaining,
            answer.rate_limit_reset,
        );
        let mut commits: Vec<CommitAnswer> = read(answer.data)?;
        if commits.is_empty() {
            break;
        }
        let cut = commits.len() > MOST_COMMITS - fresh.len();
        commits.truncate(MOST_COMMITS - fresh.len());

        let mut rows = Vec::with_capacity(commits.len());
        for commit in commits {
            for (index, parent) in commit.parents.iter().enumerate() {
                links.push(ParentLink {
                    child_sha: commit.sha.clone(),
                    parent_sha: parent.sha.clone(),
                    parent_index: i32::try_from(index).unwrap_or(i32::MAX),
                });
            }
            if seen.insert(commit.sha.clone()) {
                fresh.push(commit.sha.clone());
            }
            rows.push(NewCommit {
                subject: subject(&commit.commit.message),
                sha: commit.sha,
                author_name: commit.commit.author.name,
                author_email: commit.commit.author.email,
                author_login: commit.author.map(|author| author.login),
                authored_at: date(&commit.commit.author.date)?,
                committer_name: commit.commit.committer.name,
                committer_email: commit.commit.committer.email,
                committed_at: date(&commit.commit.committer.date)?,
                message: commit.commit.message,
                additions: commit.stats.as_ref().map(|stats| stats.additions),
                deletions: commit.stats.as_ref().map(|stats| stats.deletions),
                changed_files: commit
                    .files
                    .as_ref()
                    .map(|files| i32::try_from(files.len()).unwrap_or(i32::MAX)),
            });
        }
        pace.database.store_commits(job, &rows).await?;

        if remaining == 0 {
            pace.wait(Timestamp::from_unix_seconds(reset)).await?;
        }
        if !has_more || cut {
            break;
        }
        page += 1;
    }
    Ok((fresh, links))
}

/// Every item of a list of branches or tags, a page at a time.
async fn all_pages(
    user: &AsUser<'_>,
    pace: &Pace<'_>,
    address: &Address,
) -> Result<Vec<Value>, Failure> {
    let mut items = Vec::new();
    for page in 1..=MOST_LIST_PAGES {
        let address = address
            .clone()
            .with("per_page", PER_PAGE)
            .with("page", page);
        let answer: Cached = pace.ask(|| user.get_cached(&address)).await?;
        let has_more = answer.has_more;
        let Value::Array(page) = answer.data else {
            return Err(Failure::Unexpected("a list isn't a list".to_owned()));
        };
        if page.is_empty() {
            break;
        }
        items.extend(page);
        if !has_more {
            break;
        }
    }
    Ok(items)
}

/// The page number of the `rel="last"` address in a `Link` header.
fn last_page(link: &str) -> Option<i32> {
    link.split(',').find_map(|part| {
        let (url, params) = part.split_once(';')?;
        if !params.replace(' ', "").contains(r#"rel="last""#) {
            return None;
        }
        let url = url::Url::parse(url.trim().strip_prefix('<')?.strip_suffix('>')?).ok()?;
        let page = url
            .query_pairs()
            .find(|(name, _)| name == "page")?
            .1
            .parse()
            .ok()?;
        Some(page)
    })
}

/// Waits out GitHub's rate limits for one sync, and tells its job while it waits.
struct Pace<'a> {
    database: &'a Database,
    job: &'a Job,
}

impl Pace<'_> {
    /// Asks GitHub with `ask`, again after each rate limit ends.
    async fn ask<T, F, A>(&self, ask: F) -> Result<T, Failure>
    where
        F: Fn() -> A,
        A: Future<Output = Result<T, GitHubError>>,
    {
        let mut waits = 0;
        loop {
            match ask().await {
                Err(GitHubError::Refused(refusal))
                    if refusal.is_rate_limit() && waits < MOST_RATE_LIMIT_WAITS =>
                {
                    self.wait(refusal.ends_at()).await?;
                    waits += 1;
                }
                answer => return Ok(answer?),
            }
        }
    }

    /// Waits until `ends`, when a rate limit ends.
    async fn wait(&self, ends: Option<Timestamp>) -> Result<(), Error> {
        let now = Timestamp::now();
        let wait = wait_for(ends, now);
        let resumes = now.plus(TimeDelta::from_std(wait).unwrap_or(LONGEST_WAIT));
        tracing::info!(
            job = self.job.id,
            ?wait,
            "A sync waits for GitHub's rate limit"
        );
        self.database
            .pause_sync(
                self.job,
                &format!("Rate limited, resuming at {}", resumes.local_time_of_day()),
            )
            .await?;
        tokio::time::sleep(wait).await;
        self.database.resume_sync(self.job).await
    }
}

/// How long to wait for a rate limit that ends at `ends`, if it says. It is never cut to
/// a minute, because a sync runs in the background and its history mustn't end early.
fn wait_for(ends: Option<Timestamp>, now: Timestamp) -> Duration {
    let wait = ends.map_or(UNKNOWN_WAIT, |ends| ends.since(&now));
    wait.min(LONGEST_WAIT).to_std().unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waits_as_long_as_the_rate_limit_lasts_up_to_an_hour() {
        let now: Timestamp = "2026-01-01T10:00:00Z".parse().unwrap();
        let in_ten_minutes = now.plus(TimeDelta::minutes(10));
        assert_eq!(
            wait_for(Some(in_ten_minutes), now),
            Duration::from_secs(600)
        );
        let tomorrow = now.plus(TimeDelta::days(1));
        assert_eq!(wait_for(Some(tomorrow), now), Duration::from_secs(61 * 60));
        let ended = now.plus(TimeDelta::seconds(-5));
        assert_eq!(wait_for(Some(ended), now), Duration::ZERO);
        assert_eq!(wait_for(None, now), Duration::from_secs(60));
    }

    #[test]
    fn cuts_the_first_line_of_a_message_as_javascript_does() {
        assert_eq!(subject("Fix it\n\nBecause"), "Fix it");
        let long = "a".repeat(301);
        assert_eq!(subject(&long).len(), 300);
        // An emoji takes two UTF-16 units, so the 150th fills the 300.
        let emoji = "😀".repeat(151);
        assert_eq!(subject(&emoji).chars().count(), 150);
    }

    #[test]
    fn reads_the_number_of_the_last_page() {
        let link = r#"<https://api.github.com/repositories/1/commits?per_page=1&sha=main&page=2>; rel="next", <https://api.github.com/repositories/1/commits?per_page=1&sha=main&page=57>; rel="last""#;
        assert_eq!(last_page(link), Some(57));
        assert_eq!(
            last_page(r#"<https://api.github.com/x?page=2>; rel="next""#),
            None
        );
    }
}
