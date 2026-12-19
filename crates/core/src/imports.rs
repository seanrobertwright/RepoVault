//! Imports from GitHub: the user's starred, owned and forked repos with their topics as
//! tags, the latest release of each of their saved repos, the people they follow, and one
//! repo by its name. Bringing an old database into the desktop app is `import`, not this.
//!
//! A saved repo is unique for each user and GitHub repo, so an import inserts and lets
//! the database's unique index pick between a new entry and the user's own. Another
//! user's entry for the same repo is never read or changed, and two imports at once
//! can't save a repo twice. Every query names the user.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::{
    Database, Error,
    date::Timestamp,
    github::{Address, AsUser, GitHubError, Method},
    new_id, non_empty,
};

/// The colours that new tags made from topics take in turn, as the Next.js version gave them.
const TAG_COLORS: [&str; 8] = [
    "#00f0ff", "#ff2d95", "#b44dff", "#00ff88", "#ff6e27", "#f0c000", "#ff00ff", "#4488ff",
];

/// The repos a release import checks when the request names no limit.
pub const DEFAULT_RELEASE_LIMIT: u32 = 50;

/// Which of the user's lists of repos on GitHub an import reads.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RepoList {
    Starred,
    Owned,
    Forked,
}

impl RepoList {
    fn address(self) -> Address {
        let address = match self {
            Self::Starred => Address::new(&["user", "starred"]).with("per_page", 100),
            Self::Owned => Address::new(&["user", "repos"])
                .with("per_page", 100)
                .with("type", "owner"),
            Self::Forked => Address::new(&["user", "repos"])
                .with("per_page", 100)
                .with("type", "forks"),
        };
        address.with("sort", "updated").with("direction", "desc")
    }

    /// The saved repo's `source`.
    fn source(self) -> &'static str {
        match self {
            Self::Starred => "star",
            Self::Owned => "own",
            Self::Forked => "fork",
        }
    }
}

/// How many repos an import saved for the first time, refreshed, and how many tags it
/// made from their topics.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportStats {
    pub created: i32,
    pub updated: i32,
    pub tags_created: i32,
}

/// What `POST /api/import/stars`, `/owned` and `/forks` answer.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct ReposImported {
    pub success: bool,
    pub message: String,
    pub stats: ImportStats,
}

impl From<ImportStats> for ReposImported {
    fn from(stats: ImportStats) -> Self {
        Self {
            success: true,
            message: format!(
                "Sync complete. {} created, {} updated, {} new tags.",
                stats.created, stats.updated, stats.tags_created
            ),
            stats,
        }
    }
}

/// What `POST /api/import/releases` takes. Every field may be left out.
#[derive(Clone, Debug, Default, Deserialize, Type)]
pub struct ReleaseImport {
    /// How many repos to check, from 1. Text, `0` or `null` check the default, which is
    /// `DEFAULT_RELEASE_LIMIT` in the Rust core.
    #[specta(type = Option<i32>)]
    pub limit: Option<Value>,
}

/// How many saved repos a release import checked, how many got a release, and how many
/// GitHub didn't answer for.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Type)]
pub struct ReleaseStats {
    pub processed: i32,
    pub updated: i32,
    pub errors: i32,
}

/// What `POST /api/import/releases` answers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct ReleasesImported {
    pub success: bool,
    pub message: String,
    pub stats: ReleaseStats,
}

impl From<ReleaseStats> for ReleasesImported {
    fn from(stats: ReleaseStats) -> Self {
        Self {
            success: true,
            message: format!(
                "Release sync complete. {} updated, {} errors.",
                stats.updated, stats.errors
            ),
            stats,
        }
    }
}

/// What `POST /api/import/following` answers: how many people were saved for the first
/// time, of how many the user follows.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub struct FollowingImported {
    pub success: bool,
    pub imported: i32,
    pub total: i32,
}

/// What `POST /api/repos/import-single` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SingleImport {
    /// `owner/name`.
    #[specta(type = Option<String>)]
    pub full_name: Option<Value>,
    /// Whether to star the repo on GitHub too. Any value JavaScript counts as true does.
    #[specta(type = Option<bool>)]
    pub star: Option<Value>,
}

/// What `POST /api/repos/import-single` answers: the user's saved repo.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ImportedRepo {
    pub id: String,
    #[sqlx(rename = "fullName")]
    pub full_name: String,
    pub name: String,
    pub owner: String,
}

/// The columns of `Repo` that an [`ImportedRepo`] reads.
const IMPORTED_REPO_COLUMNS: &str = "id, fullName, name, owner";

/// Whether a single import saved the repo now or found the user's own entry.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SingleImported {
    Saved(ImportedRepo),
    AlreadySaved(ImportedRepo),
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Owner {
    login: String,
}

/// A repo as GitHub lists or describes it, with the fields an import saves.
#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubRepo {
    id: i64,
    full_name: String,
    name: String,
    owner: Owner,
    description: Option<String>,
    html_url: String,
    homepage: Option<String>,
    language: Option<String>,
    stargazers_count: i64,
    forks_count: i64,
    open_issues_count: i64,
    archived: bool,
    fork: bool,
    pushed_at: Option<String>,
    topics: Option<Vec<String>>,
    default_branch: Option<String>,
    parent: Option<Parent>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Parent {
    full_name: Option<String>,
    default_branch: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Comparison {
    behind_by: Option<i64>,
    ahead_by: Option<i64>,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    published_at: Option<String>,
}

#[derive(Deserialize)]
struct Person {
    login: String,
}

/// A repo from one of the user's lists, as saved: the ID of the user's entry, whether it
/// is new, and how many tags its topics made.
struct ListedRepoSaved {
    id: String,
    created: bool,
    tags_created: i32,
}

/// One of the user's saved repos whose latest release an import checks.
#[derive(sqlx::FromRow)]
struct RepoToCheck {
    id: String,
    owner: String,
    name: String,
}

/// How far a fork is from its parent.
struct Freshness {
    parent_full_name: String,
    behind_by: i32,
    ahead_by: i32,
}

/// A number that GitHub sent, kept within what the database's `INTEGER` columns of 32
/// bits and the generated TypeScript hold.
fn clamp_to_i32(number: i64) -> i32 {
    i32::try_from(number).unwrap_or(if number < 0 { i32::MIN } else { i32::MAX })
}

/// How many items a list holds, kept within an `i32` as [`clamp_to_i32`] keeps a number.
fn length_as_i32(length: usize) -> i32 {
    i32::try_from(length).unwrap_or(i32::MAX)
}

/// A time that GitHub sent, or `None` when it sent none it can read.
fn parse_github_time(text: Option<&str>) -> Option<Timestamp> {
    text.and_then(|text| text.parse().ok())
}

/// The fields of a repo that every way of saving it writes.
struct RepoRow<'a> {
    repo: &'a GitHubRepo,
    /// `homepage || null` for a listed repo, and `homepage ?? null` for one by its name.
    homepage: Option<&'a str>,
    source: &'a str,
    /// The topics column: only a repo saved by its name fills it, as the Next.js version did.
    topics: Option<String>,
}

/// Imports one of the user's lists of repos: saves each one, or refreshes the user's own
/// entry for it, and puts the user's tags named after its topics on it. For forks, also
/// keeps how far each one is from its parent.
pub async fn import_repos(
    database: &Database,
    github: &AsUser<'_>,
    user_id: &str,
    list: RepoList,
) -> Result<ImportStats, GitHubError> {
    let repos = github.get_all_pages(&list.address()).await?;
    let mut stats = ImportStats::default();
    for repo in repos {
        let repo: GitHubRepo = serde_json::from_value(repo).map_err(|error| {
            GitHubError::Failed(format!("GitHub listed a repo that can't be read: {error}"))
        })?;
        if list == RepoList::Forked && !repo.fork {
            continue;
        }
        let topics = repo.topics.clone().unwrap_or_default();
        let row = RepoRow {
            repo: &repo,
            homepage: non_empty(repo.homepage.as_deref()),
            source: list.source(),
            topics: None,
        };
        let saved = database.save_listed_repo(user_id, &row, &topics).await?;
        if saved.created {
            stats.created += 1;
        } else {
            stats.updated += 1;
        }
        stats.tags_created += saved.tags_created;
        if list == RepoList::Forked {
            let freshness = github.freshness(&repo).await;
            database
                .keep_freshness(user_id, &saved.id, freshness.as_ref())
                .await?;
        }
    }
    Ok(stats)
}

/// Checks the latest release of up to `limit` of the user's saved repos: those never
/// checked first, then those checked longest ago. A repo without releases is marked as
/// checked at the start of 1970, as the Next.js version marked it, so the next import
/// checks it again after the repos never checked and before those with a release.
pub async fn import_releases(
    database: &Database,
    github: &AsUser<'_>,
    user_id: &str,
    limit: u32,
) -> Result<ReleaseStats, Error> {
    let repos = database.repos_to_check_for_releases(user_id, limit).await?;
    let mut stats = ReleaseStats {
        processed: length_as_i32(repos.len()),
        ..ReleaseStats::default()
    };
    // One at a time, to be kind to GitHub's rate limits.
    for RepoToCheck { id, owner, name } in repos {
        let address = Address::new(&["repos", &owner, &name, "releases", "latest"]);
        match github.get_json::<Release>(&address).await {
            Ok(release) => {
                let published = parse_github_time(release.published_at.as_deref())
                    .unwrap_or_else(Timestamp::now);
                database
                    .keep_release(user_id, &id, Some(&release.tag_name), published)
                    .await?;
                stats.updated += 1;
            }
            Err(failure) if failure.refusal(404).is_some() => {
                // No release. The start of 1970 says that it was checked.
                let checked = Timestamp::from_unix_seconds(0).unwrap_or_else(Timestamp::now);
                database.keep_release(user_id, &id, None, checked).await?;
            }
            Err(GitHubError::Database(failure)) => return Err(failure),
            Err(failure) => {
                tracing::warn!(%failure, owner, name, "GitHub didn't give a repo's latest release");
                stats.errors += 1;
            }
        }
    }
    Ok(stats)
}

/// Saves the people the user follows on GitHub, and answers how many were saved for the
/// first time, and how many the user follows.
pub async fn import_following(
    database: &Database,
    github: &AsUser<'_>,
    user_id: &str,
) -> Result<FollowingImported, GitHubError> {
    let address = Address::new(&["user", "following"]).with("per_page", 100);
    let mut logins = Vec::new();
    for person in github.get_all_pages(&address).await? {
        let person: Person = serde_json::from_value(person).map_err(|error| {
            GitHubError::Failed(format!(
                "GitHub listed a person that can't be read: {error}"
            ))
        })?;
        logins.push(person.login);
    }
    let total = length_as_i32(logins.len());
    let imported = database.save_followed_users(user_id, &logins).await?;
    Ok(FollowingImported {
        success: true,
        imported,
        total,
    })
}

/// Saves the repo `owner/name` for the user, unless they saved it already, and stars it
/// on GitHub when asked to. Starring is best effort.
pub async fn import_single(
    database: &Database,
    github: &AsUser<'_>,
    user_id: &str,
    (owner, name): (&str, &str),
    star: bool,
) -> Result<SingleImported, GitHubError> {
    let full_name = format!("{owner}/{name}");
    if let Some(saved) = database.saved_repo_named(user_id, &full_name).await? {
        return Ok(SingleImported::AlreadySaved(saved));
    }
    let repo: GitHubRepo = github
        .get_json(&Address::new(&["repos", owner, name]))
        .await?;
    if star {
        let address = Address::new(&["user", "starred", owner, name]);
        if let Err(failure) = github.change(Method::PUT, &address, None::<&Value>).await {
            tracing::info!(%failure, owner, name, "GitHub didn't star a repo being saved");
        }
    }
    let row = RepoRow {
        repo: &repo,
        homepage: repo.homepage.as_deref(),
        source: "star",
        topics: repo.topics.as_ref().map(|topics| topics.join(",")),
    };
    Ok(database.save_named_repo(user_id, &row).await?)
}

impl AsUser<'_> {
    /// How far a fork is from its parent, or `None` when GitHub can't say, as for a
    /// parent that is private or deleted.
    async fn freshness(&self, fork: &GitHubRepo) -> Option<Freshness> {
        let (owner, name) = fork.full_name.split_once('/')?;
        let details: GitHubRepo = match self.get_json(&Address::new(&["repos", owner, name])).await
        {
            Ok(details) => details,
            Err(failure) => {
                tracing::info!(%failure, fork = fork.full_name, "GitHub didn't describe a fork");
                return None;
            }
        };
        let parent = details.parent?;
        let parent_full_name = non_empty(parent.full_name)?;
        let (parent_owner, parent_name) = parent_full_name.split_once('/')?;
        let base = non_empty(parent.default_branch).unwrap_or_else(|| "main".to_owned());
        let head = non_empty(details.default_branch).unwrap_or_else(|| "main".to_owned());
        let address = Address::new(&["repos", parent_owner, parent_name, "compare"])
            .and_comparison(&base, owner, &head);
        match self.get_json::<Comparison>(&address).await {
            Ok(comparison) => Some(Freshness {
                behind_by: clamp_to_i32(comparison.behind_by.unwrap_or(0)),
                ahead_by: clamp_to_i32(comparison.ahead_by.unwrap_or(0)),
                parent_full_name,
            }),
            Err(failure) => {
                tracing::info!(%failure, fork = fork.full_name, "GitHub didn't compare a fork with its parent");
                None
            }
        }
    }
}

impl Database {
    /// Saves a repo from one of the user's lists, or refreshes their own entry for it, and
    /// puts on it the user's tags named after its topics, making those they lack.
    async fn save_listed_repo(
        &self,
        user_id: &str,
        row: &RepoRow<'_>,
        topics: &[String],
    ) -> Result<ListedRepoSaved, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let (id, created) = upsert_repo(&mut transaction, user_id, row, true).await?;
        let mut tags_created = 0;
        for topic in topics {
            let (tag_id, made) = tag_named(&mut transaction, user_id, topic, tags_created).await?;
            if made {
                tags_created += 1;
            }
            sqlx::query(
                "INSERT INTO RepoTag (id, repoId, tagId) VALUES (?, ?, ?)
                 ON CONFLICT (repoId, tagId) DO NOTHING",
            )
            .bind(new_id())
            .bind(&id)
            .bind(&tag_id)
            .execute(&mut *transaction)
            .await?;
        }
        transaction.commit().await?;
        Ok(ListedRepoSaved {
            id,
            created,
            tags_created,
        })
    }

    /// Saves a repo found by its name, unless the user saved it already.
    async fn save_named_repo(
        &self,
        user_id: &str,
        row: &RepoRow<'_>,
    ) -> Result<SingleImported, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let (id, created) = upsert_repo(&mut transaction, user_id, row, false).await?;
        let repo: ImportedRepo = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {IMPORTED_REPO_COLUMNS} FROM Repo WHERE id = ? AND userId = ?"
        )))
        .bind(&id)
        .bind(user_id)
        .fetch_one(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(if created {
            SingleImported::Saved(repo)
        } else {
            SingleImported::AlreadySaved(repo)
        })
    }

    /// The user's saved repo with this GitHub name, if they have one.
    async fn saved_repo_named(
        &self,
        user_id: &str,
        full_name: &str,
    ) -> Result<Option<ImportedRepo>, Error> {
        Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {IMPORTED_REPO_COLUMNS} FROM Repo WHERE fullName = ? AND userId = ?
             ORDER BY createdAt LIMIT 1"
        )))
        .bind(full_name)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?)
    }

    /// Keeps how far one of the user's forks is from its parent, or that GitHub couldn't
    /// say, and when it was checked.
    async fn keep_freshness(
        &self,
        user_id: &str,
        id: &str,
        freshness: Option<&Freshness>,
    ) -> Result<(), Error> {
        let now = Timestamp::now();
        sqlx::query(
            "UPDATE Repo SET parentFullName = ?, behindBy = ?, aheadBy = ?, forkCheckedAt = ?,
                             updatedAt = ?
             WHERE id = ? AND userId = ?",
        )
        .bind(freshness.map(|found| found.parent_full_name.as_str()))
        .bind(freshness.map(|found| found.behind_by))
        .bind(freshness.map(|found| found.ahead_by))
        .bind(now)
        .bind(now)
        .bind(id)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// Up to `limit` of the user's saved repos: those whose release was never checked
    /// first, then the one checked longest ago, then the one changed longest ago.
    async fn repos_to_check_for_releases(
        &self,
        user_id: &str,
        limit: u32,
    ) -> Result<Vec<RepoToCheck>, Error> {
        Ok(sqlx::query_as(
            "SELECT id, owner, name FROM Repo WHERE userId = ?
             ORDER BY latestReleaseAt IS NOT NULL, latestReleaseAt, updatedAt
             LIMIT ?",
        )
        .bind(user_id)
        .bind(limit)
        .fetch_all(self.pool())
        .await?)
    }

    /// Keeps the latest release of one of the user's repos, or when it was found to have
    /// none.
    async fn keep_release(
        &self,
        user_id: &str,
        id: &str,
        tag: Option<&str>,
        at: Timestamp,
    ) -> Result<(), Error> {
        let query = if tag.is_some() {
            "UPDATE Repo SET latestRelease = ?1, latestReleaseAt = ?2, updatedAt = ?3
             WHERE id = ?4 AND userId = ?5"
        } else {
            "UPDATE Repo SET latestReleaseAt = ?2, updatedAt = ?3 WHERE id = ?4 AND userId = ?5"
        };
        sqlx::query(query)
            .bind(tag)
            .bind(at)
            .bind(Timestamp::now())
            .bind(id)
            .bind(user_id)
            .execute(self.pool())
            .await?;
        Ok(())
    }

    /// Saves each login on the user's list of people, unless it is there already, and
    /// returns how many were saved now. The unique index on the user and login decides.
    async fn save_followed_users(&self, user_id: &str, logins: &[String]) -> Result<i32, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        let mut saved = 0;
        for login in logins {
            let inserted = sqlx::query(
                "INSERT INTO FollowedUser (id, userId, login, followedAt) VALUES (?, ?, ?, ?)
                 ON CONFLICT (userId, login) DO NOTHING",
            )
            .bind(new_id())
            .bind(user_id)
            .bind(login)
            .bind(Timestamp::now())
            .execute(&mut *transaction)
            .await?;
            if inserted.rows_affected() > 0 {
                saved += 1;
            }
        }
        transaction.commit().await?;
        Ok(saved)
    }
}

/// Saves a repo for the user, or with `refresh` brings their own entry for it up to date.
/// The unique index on the user and the GitHub ID decides which. Returns the ID of the
/// user's entry and whether it is new.
async fn upsert_repo(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    row: &RepoRow<'_>,
    refresh: bool,
) -> Result<(String, bool), Error> {
    let repo = row.repo;
    let new = new_id();
    let now = Timestamp::now();
    let conflict = if refresh {
        "DO UPDATE SET name = excluded.name, fullName = excluded.fullName,
             owner = excluded.owner, description = excluded.description, url = excluded.url,
             homepage = excluded.homepage, language = excluded.language,
             stargazersCount = excluded.stargazersCount, forksCount = excluded.forksCount,
             openIssuesCount = excluded.openIssuesCount, isArchived = excluded.isArchived,
             isFork = excluded.isFork, lastActivityAt = excluded.lastActivityAt,
             source = excluded.source, updatedAt = excluded.updatedAt"
    } else {
        "DO NOTHING"
    };
    let inserted: Option<String> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "INSERT INTO Repo (id, githubId, fullName, name, owner, description, url, homepage,
                           language, stargazersCount, forksCount, openIssuesCount, isArchived,
                           isFork, lastActivityAt, source, topics, userId, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (userId, githubId) {conflict}
         RETURNING id"
    )))
    .bind(&new)
    .bind(repo.id)
    .bind(&repo.full_name)
    .bind(&repo.name)
    .bind(&repo.owner.login)
    .bind(repo.description.as_deref())
    .bind(&repo.html_url)
    .bind(row.homepage)
    .bind(repo.language.as_deref())
    .bind(clamp_to_i32(repo.stargazers_count))
    .bind(clamp_to_i32(repo.forks_count))
    .bind(clamp_to_i32(repo.open_issues_count))
    .bind(repo.archived)
    .bind(repo.fork)
    .bind(parse_github_time(repo.pushed_at.as_deref()))
    .bind(row.source)
    .bind(row.topics.as_deref())
    .bind(user_id)
    .bind(now)
    .bind(now)
    .fetch_optional(&mut *connection)
    .await?;
    match inserted {
        Some(id) => {
            let created = id == new;
            Ok((id, created))
        }
        None => {
            let id = sqlx::query_scalar("SELECT id FROM Repo WHERE userId = ? AND githubId = ?")
                .bind(user_id)
                .bind(repo.id)
                .fetch_one(&mut *connection)
                .await?;
            Ok((id, false))
        }
    }
}

/// The ID of the user's tag named `topic`, whatever its case, made when they have none,
/// and whether it was made. A new tag takes the next colour after the `made` ones this
/// repo's topics made already.
async fn tag_named(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    topic: &str,
    made: i32,
) -> Result<(String, bool), Error> {
    let find = || {
        sqlx::query_scalar(
            "SELECT id FROM Tag WHERE userId = ? AND lower(name) = lower(?)
             ORDER BY rowid DESC LIMIT 1",
        )
        .bind(user_id)
        .bind(topic)
    };
    if let Some(id) = find().fetch_optional(&mut *connection).await? {
        return Ok((id, false));
    }
    let color = TAG_COLORS[usize::try_from(made).unwrap_or(0) % TAG_COLORS.len()];
    let inserted: Option<String> = sqlx::query_scalar(
        "INSERT INTO Tag (id, name, color, userId, createdAt) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (name, userId) DO NOTHING RETURNING id",
    )
    .bind(new_id())
    .bind(topic)
    .bind(color)
    .bind(user_id)
    .bind(Timestamp::now())
    .fetch_optional(&mut *connection)
    .await?;
    match inserted {
        Some(id) => Ok((id, true)),
        None => Ok((find().fetch_one(&mut *connection).await?, false)),
    }
}

/// What `POST /api/import/following` answers, with `502`, when GitHub refuses the list.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FollowingRefused {
    pub error: String,
    /// GitHub's status.
    pub github_status: i32,
}

impl FollowingRefused {
    pub fn new(status: u16) -> Self {
        Self {
            error: format!(
                "GitHub API returned {status}. You may need to log out and log back in to grant the required 'user:follow' scope."
            ),
            github_status: i32::from(status),
        }
    }
}
