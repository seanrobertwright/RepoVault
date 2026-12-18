//! Browsing a repo's code on GitHub and searching GitHub, as the user sees them with their
//! own token. Where an answer holds GitHub's own objects, they are passed on as GitHub
//! sent them.

use std::{
    cmp::Ordering,
    collections::{BTreeMap, HashSet},
};

use base64::{
    Engine, alphabet,
    engine::{DecodePaddingMode, GeneralPurpose, GeneralPurposeConfig},
};
use futures_util::future::join_all;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::github::{Address, AsUser, GitHubError};

/// GitHub's own JSON, passed on as GitHub sent it. Only its TypeScript form uses this
/// type: the fields that hold it are `serde_json::Value`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(untagged)]
pub enum GitHubJson {
    Null(()),
    Bool(bool),
    Number(i32),
    String(String),
    Array(Vec<GitHubJson>),
    Object(BTreeMap<String, GitHubJson>),
}

/// GitHub's numbers as the API sends them. The generated TypeScript has no 64-bit integers.
fn count(number: i64) -> i32 {
    i32::try_from(number).unwrap_or(if number < 0 { i32::MIN } else { i32::MAX })
}

/// Text that GitHub sent in base64, as UTF-8. Line breaks are allowed, and bytes that
/// aren't UTF-8 become U+FFFD, as Node's `Buffer` reads it.
fn from_base64(text: &str) -> Option<String> {
    const LENIENT: GeneralPurpose = GeneralPurpose::new(
        &alphabet::STANDARD,
        GeneralPurposeConfig::new()
            .with_decode_padding_mode(DecodePaddingMode::Indifferent)
            .with_decode_allow_trailing_bits(true),
    );
    let compact: String = text.chars().filter(|c| !c.is_ascii_whitespace()).collect();
    let bytes = LENIENT.decode(compact.trim_end_matches('=')).ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

/// Text that is missing when it is empty, as `||` treats it in JavaScript.
fn non_empty(text: Option<String>) -> Option<String> {
    text.filter(|text| !text.is_empty())
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Login {
    login: String,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubRepo {
    name: String,
    full_name: String,
    owner: Login,
    description: Option<String>,
    language: Option<String>,
    stargazers_count: i64,
    forks_count: i64,
    open_issues_count: i64,
    subscribers_count: i64,
    archived: bool,
    fork: bool,
    default_branch: Option<String>,
    html_url: String,
    homepage: Option<String>,
    pushed_at: Option<String>,
    created_at: Option<String>,
    parent: Option<Parent>,
    license: Option<License>,
    topics: Option<Vec<String>>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Parent {
    name: String,
    full_name: String,
    owner: Login,
    default_branch: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct License {
    name: Option<String>,
}

fn repo_address(owner: &str, repo: &str) -> Address {
    Address::new(&["repos", owner, repo])
}

/// A GitHub repo, from `GET /api/github/repo`, in the shape of a saved repo's card.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoDetails {
    /// `github:<owner>/<name>`, because the repo may not be saved.
    pub id: String,
    pub name: String,
    pub owner: String,
    pub full_name: String,
    pub description: Option<String>,
    pub language: Option<String>,
    pub stargazers_count: i32,
    pub forks_count: i32,
    pub open_issues_count: i32,
    pub is_archived: bool,
    pub is_fork: bool,
    pub parent_full_name: Option<String>,
    pub default_branch: String,
    /// For a fork, how many commits its default branch is behind its parent's, when
    /// GitHub can compare them.
    pub behind_by: Option<i32>,
    /// Always `github`.
    pub source: String,
    pub url: String,
    pub homepage: Option<String>,
    pub last_activity_at: Option<String>,
    /// Always null: a repo on GitHub has no release loaded here.
    pub latest_release: Option<String>,
    pub latest_release_at: Option<String>,
    pub created_at: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Comparison {
    behind_by: Option<i64>,
}

impl AsUser<'_> {
    pub async fn repo_details(&self, owner: &str, repo: &str) -> Result<RepoDetails, GitHubError> {
        let data: GitHubRepo = self.get_json(&repo_address(owner, repo)).await?;
        let default_branch = non_empty(data.default_branch).unwrap_or_else(|| "main".to_owned());
        let mut parent_full_name = None;
        let mut behind_by = None;
        if let (true, Some(parent)) = (data.fork, &data.parent) {
            parent_full_name = Some(parent.full_name.clone());
            let base =
                non_empty(parent.default_branch.clone()).unwrap_or_else(|| "main".to_owned());
            let fork_owner = data.full_name.split('/').next().unwrap_or_default();
            let address = repo_address(&parent.owner.login, &parent.name)
                .and("compare")
                .and(&format!("{base}...{fork_owner}:{default_branch}"));
            match self.get_json::<Comparison>(&address).await {
                Ok(comparison) => behind_by = Some(count(comparison.behind_by.unwrap_or(0))),
                // A parent that is private or deleted can't be compared.
                Err(GitHubError::Refused(_) | GitHubError::Failed(_)) => {}
                Err(failure) => return Err(failure),
            }
        }
        Ok(RepoDetails {
            id: format!("github:{}", data.full_name),
            name: data.name,
            owner: data.owner.login,
            full_name: data.full_name,
            description: non_empty(data.description),
            language: non_empty(data.language),
            stargazers_count: count(data.stargazers_count),
            forks_count: count(data.forks_count),
            open_issues_count: count(data.open_issues_count),
            is_archived: data.archived,
            is_fork: data.fork,
            parent_full_name,
            default_branch,
            behind_by,
            source: "github".to_owned(),
            url: data.html_url,
            homepage: non_empty(data.homepage),
            last_activity_at: non_empty(data.pushed_at),
            latest_release: None,
            latest_release_at: None,
            created_at: data.created_at,
        })
    }
}

/// Every file and folder of a commit or branch, from `GET /api/github/tree`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Type)]
pub struct Tree {
    pub sha: String,
    /// GitHub's entries, each with its `path`, `mode`, `type`, `sha` and, for a file, `size`.
    #[specta(type = Vec<GitHubJson>)]
    pub tree: Vec<Value>,
    /// Whether GitHub left entries out, because there were too many.
    pub truncated: bool,
}

impl AsUser<'_> {
    /// The whole tree of `sha`, which may be a branch, a tag or a commit.
    pub async fn tree(&self, owner: &str, repo: &str, sha: &str) -> Result<Tree, GitHubError> {
        let address = repo_address(owner, repo)
            .and("git")
            .and("trees")
            .and(sha)
            .with("recursive", "1");
        self.get_json(&address).await
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum FileKind {
    File,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum DirKind {
    Dir,
}

/// A file or folder of a repo, from `GET /api/github/blob`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(untagged)]
pub enum Blob {
    File(BlobFile),
    Dir {
        r#type: DirKind,
        /// GitHub's entries for the folder.
        #[specta(type = Vec<GitHubJson>)]
        entries: Vec<Value>,
    },
    /// A submodule or a symbolic link, as GitHub describes it.
    Other {
        r#type: String,
        #[specta(type = GitHubJson)]
        data: Value,
    },
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BlobFile {
    pub r#type: FileKind,
    pub name: String,
    pub path: String,
    pub size: i32,
    pub sha: String,
    /// The file's text. Null when GitHub sent none, as for a file of more than 1 MB.
    pub content: Option<String>,
    pub encoding: Option<String>,
    pub download_url: Option<String>,
    pub html_url: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubFile {
    r#type: String,
    name: String,
    path: String,
    size: i64,
    sha: String,
    content: Option<String>,
    encoding: Option<String>,
    download_url: Option<String>,
    html_url: Option<String>,
}

impl GitHubFile {
    /// The text, when GitHub sent it in base64.
    fn text(&self) -> Option<String> {
        let content = non_empty(self.content.clone())?;
        (self.encoding.as_deref() == Some("base64"))
            .then(|| from_base64(&content))
            .flatten()
    }
}

fn contents_address(owner: &str, repo: &str, path: &str, git_ref: Option<&str>) -> Address {
    repo_address(owner, repo)
        .and("contents")
        .and(path)
        .with_some("ref", git_ref)
}

impl AsUser<'_> {
    /// What GitHub has at `path` on `git_ref`, or on the default branch without one.
    pub async fn contents(
        &self,
        owner: &str,
        repo: &str,
        path: &str,
        git_ref: Option<&str>,
    ) -> Result<Value, GitHubError> {
        self.get_json(&contents_address(owner, repo, path, git_ref))
            .await
    }

    pub async fn blob(
        &self,
        owner: &str,
        repo: &str,
        path: &str,
        git_ref: Option<&str>,
    ) -> Result<Blob, GitHubError> {
        let data = self.contents(owner, repo, path, git_ref).await?;
        if let Value::Array(entries) = data {
            return Ok(Blob::Dir {
                r#type: DirKind::Dir,
                entries,
            });
        }
        let file: GitHubFile = serde_json::from_value(data.clone()).unwrap_or_default();
        if file.r#type != "file" {
            return Ok(Blob::Other {
                r#type: file.r#type,
                data,
            });
        }
        Ok(Blob::File(BlobFile {
            r#type: FileKind::File,
            content: file.text(),
            name: file.name,
            path: file.path,
            size: count(file.size),
            sha: file.sha,
            encoding: file.encoding,
            download_url: file.download_url,
            html_url: file.html_url,
        }))
    }
}

/// A list that GitHub answered for a cached request, from `GET /api/github/branches`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BranchList {
    /// GitHub's branches, each with its `name`, `commit` and `protected`.
    #[specta(type = GitHubJson)]
    pub items: Value,
    /// How many requests GitHub allows before its rate limit, or -1 if it didn't say.
    #[specta(type = i32)]
    pub rate_limit_remaining: i64,
    /// When the rate limit starts again, in seconds since 1970, or 0.
    #[specta(type = i32)]
    pub rate_limit_reset: i64,
}

/// One page of a branch's commits, from `GET /api/github/commits`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitList {
    /// GitHub's commits, newest first.
    #[specta(type = GitHubJson)]
    pub items: Value,
    /// Whether there is another page after this one.
    pub has_more: bool,
    #[specta(type = i32)]
    pub rate_limit_remaining: i64,
    #[specta(type = i32)]
    pub rate_limit_reset: i64,
}

impl AsUser<'_> {
    /// The first 100 branches, from the user's cache when it is fresh.
    pub async fn branch_list(&self, owner: &str, repo: &str) -> Result<BranchList, GitHubError> {
        let address = repo_address(owner, repo)
            .and("branches")
            .with("per_page", 100);
        let cached = self.get_cached(&address).await?;
        Ok(BranchList {
            items: cached.data,
            rate_limit_remaining: cached.rate_limit_remaining,
            rate_limit_reset: cached.rate_limit_reset,
        })
    }

    /// One page of commits on the default branch, from the user's cache when it is fresh.
    pub async fn commit_list(
        &self,
        owner: &str,
        repo: &str,
        page: u32,
        per_page: u32,
    ) -> Result<CommitList, GitHubError> {
        let address = repo_address(owner, repo)
            .and("commits")
            .with("per_page", per_page)
            .with("page", page);
        let cached = self.get_cached(&address).await?;
        Ok(CommitList {
            items: cached.data,
            has_more: cached.has_more,
            rate_limit_remaining: cached.rate_limit_remaining,
            rate_limit_reset: cached.rate_limit_reset,
        })
    }
}

/// One commit with its changes, from `GET /api/github/commits/{sha}`. The names are
/// GitHub's.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct CommitDetail {
    pub sha: String,
    pub message: String,
    pub author: CommitAuthor,
    pub committer: CommitCommitter,
    pub stats: Option<CommitStats>,
    pub files: Vec<CommitFile>,
    pub html_url: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct CommitAuthor {
    pub name: Option<String>,
    pub email: Option<String>,
    pub date: Option<String>,
    pub avatar_url: Option<String>,
    pub login: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct CommitCommitter {
    pub name: Option<String>,
    pub date: Option<String>,
    pub login: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Type)]
pub struct CommitStats {
    pub additions: i32,
    pub deletions: i32,
    pub total: i32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Type)]
pub struct CommitFile {
    pub filename: String,
    pub status: String,
    pub additions: i32,
    pub deletions: i32,
    #[serde(default)]
    pub patch: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubCommit {
    sha: String,
    html_url: String,
    commit: GitCommit,
    author: Option<GitHubAccount>,
    committer: Option<GitHubAccount>,
    stats: Option<CommitStats>,
    files: Option<Vec<CommitFile>>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitCommit {
    message: String,
    author: Option<GitPerson>,
    committer: Option<GitPerson>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitPerson {
    name: Option<String>,
    email: Option<String>,
    date: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubAccount {
    login: Option<String>,
    avatar_url: Option<String>,
}

impl AsUser<'_> {
    pub async fn commit_detail(
        &self,
        owner: &str,
        repo: &str,
        sha: &str,
    ) -> Result<CommitDetail, GitHubError> {
        let data: GitHubCommit = self
            .get_json(&repo_address(owner, repo).and("commits").and(sha))
            .await?;
        let author = data.commit.author.unwrap_or_default();
        let committer = data.commit.committer.unwrap_or_default();
        let account = data.author.unwrap_or_default();
        Ok(CommitDetail {
            sha: data.sha,
            message: data.commit.message,
            author: CommitAuthor {
                name: author.name,
                email: author.email,
                date: author.date,
                avatar_url: account.avatar_url,
                login: account.login,
            },
            committer: CommitCommitter {
                name: committer.name,
                date: committer.date,
                login: data.committer.and_then(|committer| committer.login),
            },
            stats: data.stats,
            files: data.files.unwrap_or_default(),
            html_url: data.html_url,
        })
    }
}

/// What GitHub's checks and statuses say about a commit, from `GET /api/github/checks`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Checks {
    /// GitHub's check runs.
    #[specta(type = GitHubJson)]
    pub check_runs: Value,
    pub combined_status: CombinedStatus,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct CombinedStatus {
    /// `success`, `pending` or `failure`.
    #[specta(type = GitHubJson)]
    pub state: Value,
    /// GitHub's statuses.
    #[specta(type = GitHubJson)]
    pub statuses: Value,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct CheckRuns {
    check_runs: Value,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubStatus {
    state: Value,
    statuses: Value,
}

impl AsUser<'_> {
    pub async fn checks(
        &self,
        owner: &str,
        repo: &str,
        git_ref: &str,
    ) -> Result<Checks, GitHubError> {
        let commit = repo_address(owner, repo).and("commits").and(git_ref);
        let (runs_address, status_address) =
            (commit.clone().and("check-runs"), commit.and("status"));
        let (runs, status) = tokio::join!(
            self.get_json::<CheckRuns>(&runs_address),
            self.get_json::<GitHubStatus>(&status_address),
        );
        let (runs, status) = (runs?, status?);
        Ok(Checks {
            check_runs: runs.check_runs,
            combined_status: CombinedStatus {
                state: status.state,
                statuses: status.statuses,
            },
        })
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum StatsComputing {
    Computing,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum StatsReady {
    Ready,
}

/// A repo's statistics, from `GET /api/github/stats`. GitHub computes them on the first
/// request, and until they are ready the answer says to ask again.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(untagged)]
pub enum Stats {
    #[serde(rename_all = "camelCase")]
    Computing {
        status: StatsComputing,
        /// Seconds to wait before asking again.
        retry_after: i32,
    },
    /// GitHub's own statistics. Each is empty when GitHub didn't give it.
    #[serde(rename_all = "camelCase")]
    Ready {
        status: StatsReady,
        #[specta(type = GitHubJson)]
        contributors: Value,
        #[specta(type = GitHubJson)]
        commit_activity: Value,
        #[specta(type = GitHubJson)]
        code_frequency: Value,
        #[specta(type = GitHubJson)]
        languages: Value,
    },
}

impl AsUser<'_> {
    pub async fn stats(&self, owner: &str, repo: &str) -> Result<Stats, GitHubError> {
        let repo_address = repo_address(owner, repo);
        let stats = repo_address.clone().and("stats");
        let addresses = [
            stats.clone().and("contributors"),
            stats.clone().and("commit_activity"),
            stats.and("code_frequency"),
            repo_address.and("languages"),
        ];
        let (contributors, activity, frequency, languages) = tokio::join!(
            self.get(&addresses[0]),
            self.get(&addresses[1]),
            self.get(&addresses[2]),
            self.get(&addresses[3]),
        );
        let answers = [contributors, activity, frequency, languages];
        // Other failures leave that statistic out, but a refused token must be noticed.
        if let Some(failure) = answers.iter().find_map(|answer| match answer {
            Err(GitHubError::TokenRefused) => Some(GitHubError::TokenRefused),
            _ => None,
        }) {
            return Err(failure);
        }
        if answers[..3]
            .iter()
            .any(|answer| answer.as_ref().is_ok_and(|answer| answer.status == 202))
        {
            return Ok(Stats::Computing {
                status: StatsComputing::Computing,
                retry_after: 2,
            });
        }
        let [contributors, activity, frequency, languages] = answers.map(|answer| {
            answer
                .ok()
                .and_then(|answer| answer.json::<Value>().ok())
                .filter(|data| !data.is_null())
        });
        let list = |data: Option<Value>| data.unwrap_or_else(|| Value::Array(Vec::new()));
        Ok(Stats::Ready {
            status: StatsReady::Ready,
            contributors: list(contributors),
            commit_activity: list(activity),
            code_frequency: list(frequency),
            languages: languages.unwrap_or_else(|| Value::Object(Default::default())),
        })
    }
}

/// A repo's wiki, from `GET /api/github/wiki`: one page, or the list of pages.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(untagged)]
pub enum Wiki {
    Page {
        /// The page's Markdown.
        content: String,
        name: String,
    },
    #[serde(rename_all = "camelCase")]
    Pages {
        pages: Vec<WikiPage>,
        has_wiki: bool,
    },
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct WikiPage {
    /// The path without `.md`.
    pub name: String,
    pub path: String,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubTree {
    tree: Vec<TreeEntry>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct TreeEntry {
    path: Option<String>,
    r#type: String,
}

/// Leaves a refused token as the one failure that counts.
fn unless_token_refused<T>(answer: Result<T, GitHubError>) -> Result<Option<T>, GitHubError> {
    match answer {
        Ok(value) => Ok(Some(value)),
        Err(GitHubError::TokenRefused) => Err(GitHubError::TokenRefused),
        Err(GitHubError::Database(failure)) => Err(GitHubError::Database(failure)),
        Err(_) => Ok(None),
    }
}

impl AsUser<'_> {
    /// The Markdown pages of the wiki, on its `master` or `main` branch.
    pub async fn wiki_pages(&self, owner: &str, repo: &str) -> Result<Wiki, GitHubError> {
        let wiki = format!("{repo}.wiki");
        for branch in ["master", "main"] {
            let address = repo_address(owner, &wiki)
                .and("git")
                .and("trees")
                .and(branch)
                .with("recursive", "true");
            if let Some(tree) = unless_token_refused(self.get_json::<GitHubTree>(&address).await)? {
                let pages = tree
                    .tree
                    .into_iter()
                    .filter(|entry| entry.r#type == "blob")
                    .filter_map(|entry| {
                        let path = entry.path?;
                        let name = path.strip_suffix(".md")?.to_owned();
                        Some(WikiPage { name, path })
                    })
                    .collect();
                return Ok(Wiki::Pages {
                    pages,
                    has_wiki: true,
                });
            }
        }
        Ok(Wiki::Pages {
            pages: Vec::new(),
            has_wiki: false,
        })
    }

    /// One page of the wiki: `<page>.md`, or else the file named `page`.
    pub async fn wiki_page(
        &self,
        owner: &str,
        repo: &str,
        page: &str,
    ) -> Result<WikiPageFound, GitHubError> {
        let wiki = format!("{repo}.wiki");
        let read = async |path: &str| {
            let address = contents_address(owner, &wiki, path, None);
            unless_token_refused(self.get_json::<GitHubFile>(&address).await)
        };
        let page_with = |file: GitHubFile| {
            non_empty(file.content).map(|content| Wiki::Page {
                content: from_base64(&content).unwrap_or_default(),
                name: page.to_owned(),
            })
        };
        if let Some(file) = read(&format!("{page}.md")).await? {
            return Ok(page_with(file).map_or(WikiPageFound::NotAFile, WikiPageFound::Page));
        }
        Ok(read(page)
            .await?
            .and_then(page_with)
            .map_or(WikiPageFound::Missing, WikiPageFound::Page))
    }
}

/// What a wiki has for a page's name.
#[derive(Clone, Debug, PartialEq)]
pub enum WikiPageFound {
    Page(Wiki),
    /// `<page>.md` exists, but GitHub sent no text for it, as for a folder.
    NotAFile,
    Missing,
}

/// Whether the user starred and forked each repo, from `GET /api/github/status`.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct StarsAndForks {
    /// By the repo's `owner/name`. Missing when no repos were asked about.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub statuses: Option<BTreeMap<String, StarAndFork>>,
    /// When a star check met GitHub's rate limit: when the limit ends, in seconds since
    /// 1970. That repo shows as not starred.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<i32>, optional)]
    pub rate_limit_reset: Option<i64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Type)]
pub struct StarAndFork {
    pub starred: bool,
    pub forked: bool,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Fork {
    source: Option<Source>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Source {
    full_name: Option<String>,
}

impl AsUser<'_> {
    /// `repos` are `owner/name`, each checked by the caller.
    pub async fn stars_and_forks(&self, repos: &[String]) -> Result<StarsAndForks, GitHubError> {
        // At most ten at once, in the order of `repos`.
        let addresses: Vec<Address> = repos
            .iter()
            .map(|full_name| {
                let (owner, name) = full_name.split_once('/').unwrap_or((full_name, ""));
                Address::new(&["user", "starred", owner, name])
            })
            .collect();
        let mut answers = Vec::with_capacity(addresses.len());
        for chunk in addresses.chunks(10) {
            let checks: Vec<_> = chunk.iter().map(|address| self.get(address)).collect();
            answers.extend(join_all(checks).await);
        }

        let mut forked = HashSet::new();
        let forks = Address::new(&["user", "repos"])
            .with("type", "forks")
            .with("per_page", 100)
            .with("sort", "updated");
        if let Some(forks) = unless_token_refused(self.get_all_pages(&forks).await)? {
            for fork in forks {
                if let Ok(Fork {
                    source:
                        Some(Source {
                            full_name: Some(name),
                        }),
                }) = serde_json::from_value(fork)
                {
                    forked.insert(name);
                }
            }
        }

        let mut result = StarsAndForks::default();
        for (full_name, answer) in repos.iter().zip(answers) {
            let starred = match answer {
                // 204 when the user starred it, 404 when they didn't.
                Ok(answer) => answer.status == 204,
                Err(GitHubError::TokenRefused) => return Err(GitHubError::TokenRefused),
                Err(GitHubError::Database(failure)) => return Err(GitHubError::Database(failure)),
                Err(GitHubError::Refused(refusal)) => {
                    if refusal.status == 403
                        && refusal.is_used_up()
                        && let Some(reset) = refusal.reset()
                    {
                        result.rate_limit_reset = Some(reset);
                    }
                    false
                }
                Err(GitHubError::Failed(_)) => false,
            };
            result.statuses.get_or_insert_default().insert(
                full_name.clone(),
                StarAndFork {
                    starred,
                    forked: forked.contains(full_name),
                },
            );
        }
        Ok(result)
    }
}

/// What `GET /api/search` searches.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum SearchEndpoint {
    Repositories,
    Code,
    Issues,
    Users,
    Commits,
}

impl SearchEndpoint {
    pub const ALL: [Self; 5] = [
        Self::Repositories,
        Self::Code,
        Self::Issues,
        Self::Users,
        Self::Commits,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Self::Repositories => "repositories",
            Self::Code => "code",
            Self::Issues => "issues",
            Self::Users => "users",
            Self::Commits => "commits",
        }
    }
}

/// What GitHub found, from `GET /api/search`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(untagged)]
pub enum SearchResults {
    #[serde(rename_all = "camelCase")]
    Found {
        #[specta(type = i32)]
        total_count: i64,
        incomplete_results: bool,
        /// GitHub's items, whose shape depends on what was searched.
        #[specta(type = GitHubJson)]
        items: Value,
    },
    /// GitHub's rate limit stopped the search.
    #[serde(rename_all = "camelCase")]
    RateLimited {
        rate_limited: bool,
        /// When the limit ends, in seconds since 1970, if GitHub said.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[specta(type = Option<i32>, optional)]
        reset_at: Option<i64>,
    },
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubSearch {
    total_count: i64,
    incomplete_results: bool,
    items: Value,
}

impl AsUser<'_> {
    pub async fn search(
        &self,
        endpoint: SearchEndpoint,
        query: &str,
        page: u32,
        per_page: u32,
    ) -> Result<SearchResults, GitHubError> {
        let address = Address::new(&["search", endpoint.name()])
            .with("q", query)
            .with("page", page)
            .with("per_page", per_page);
        match self.get_json::<GitHubSearch>(&address).await {
            Ok(found) => Ok(SearchResults::Found {
                total_count: found.total_count,
                incomplete_results: found.incomplete_results,
                items: found.items,
            }),
            Err(GitHubError::Refused(refusal)) if matches!(refusal.status, 403 | 429) => {
                Ok(SearchResults::RateLimited {
                    rate_limited: true,
                    reset_at: refusal.reset(),
                })
            }
            Err(failure) => Err(failure),
        }
    }
}

/// The props of a repo's home page, from `GET /api/pages/viewer/overview`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct RepoOverviewPage {
    pub repo: RepoOverview,
    /// The README's Markdown, or null without one.
    pub readme: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoOverview {
    pub description: Option<String>,
    pub stargazers_count: i32,
    pub forks_count: i32,
    pub watchers_count: i32,
    pub license: Option<String>,
    pub pushed_at: Option<String>,
    pub topics: Vec<String>,
    pub homepage: Option<String>,
    pub url: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum DirectoryKind {
    Directory,
}

/// The props of a file's page, from `GET /api/pages/viewer/file`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(untagged)]
pub enum RepoFilePage {
    Directory {
        r#type: DirectoryKind,
    },
    #[serde(rename_all = "camelCase")]
    File {
        r#type: FileKind,
        name: String,
        size: i32,
        sha: String,
        /// The text of the file. Null when it is an image, empty or too large.
        content: Option<String>,
        download_url: Option<String>,
        html_url: Option<String>,
    },
}

/// The props of a repo's branch list, from `GET /api/pages/viewer/branches`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct RepoBranchesPage {
    pub branches: Vec<RepoBranch>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoBranch {
    pub name: String,
    pub is_default: bool,
    pub is_protected: bool,
}

/// The props of a repo's commit list, from `GET /api/pages/viewer/commits`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct RepoCommitsPage {
    pub commits: Vec<RepoCommit>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoCommit {
    pub sha: String,
    /// The first line of the message.
    pub subject: String,
    pub author_name: Option<String>,
    pub author_avatar_url: Option<String>,
    pub date: Option<String>,
    pub url: String,
}

/// File names the page shows as an image, without their bytes.
const IMAGE_EXTENSIONS: [&str; 9] = [
    "png", "jpg", "jpeg", "gif", "svg", "webp", "ico", "bmp", "avif",
];

fn is_image(name: &str) -> bool {
    let extension = name.rsplit('.').next().unwrap_or_default().to_lowercase();
    IMAGE_EXTENSIONS.contains(&extension.as_str())
}

/// What GitHub answers, or `None` when it answers 404.
fn unless_missing<T>(answer: Result<T, GitHubError>) -> Result<Option<T>, GitHubError> {
    match answer {
        Err(failure) if failure.refusal(404).is_some() => Ok(None),
        other => other.map(Some),
    }
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Readme {
    content: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubBranch {
    name: String,
    protected: bool,
}

impl AsUser<'_> {
    /// `None` when GitHub doesn't have the repo or doesn't let the user see it.
    pub async fn repo_overview_page(
        &self,
        owner: &str,
        repo: &str,
    ) -> Result<Option<RepoOverviewPage>, GitHubError> {
        let address = repo_address(owner, repo);
        let readme_address = address.clone().and("readme");
        let (data, readme) = tokio::join!(
            self.get_json::<GitHubRepo>(&address),
            self.get_json::<Readme>(&readme_address),
        );
        let Some(data) = unless_missing(data)? else {
            return Ok(None);
        };
        // The page is still useful when only the README can't be loaded, but a refused
        // token is noticed.
        let readme = match readme {
            Err(GitHubError::TokenRefused) => return Err(GitHubError::TokenRefused),
            other => other.ok().and_then(|readme| readme.content),
        };
        Ok(Some(RepoOverviewPage {
            repo: RepoOverview {
                description: data.description,
                stargazers_count: count(data.stargazers_count),
                forks_count: count(data.forks_count),
                watchers_count: count(data.subscribers_count),
                license: data.license.and_then(|license| license.name),
                pushed_at: data.pushed_at,
                topics: data.topics.unwrap_or_default(),
                homepage: non_empty(data.homepage),
                url: data.html_url,
            },
            readme: non_empty(readme.and_then(|readme| from_base64(&readme))),
        }))
    }

    /// `None` when GitHub doesn't have the repo, branch or file, or the path would lead
    /// out of the repo.
    pub async fn repo_file_page(
        &self,
        owner: &str,
        repo: &str,
        branch: &str,
        path: &str,
    ) -> Result<Option<RepoFilePage>, GitHubError> {
        // Git has no such names, and in a URL they would lead out of the repo.
        if path.split('/').any(|name| name == "." || name == "..") {
            return Ok(None);
        }
        let Some(data) = unless_missing(self.contents(owner, repo, path, Some(branch)).await)?
        else {
            return Ok(None);
        };
        if data.is_array() {
            return Ok(Some(RepoFilePage::Directory {
                r#type: DirectoryKind::Directory,
            }));
        }
        let file: GitHubFile = serde_json::from_value(data).unwrap_or_default();
        // Absent for a submodule, and empty for a file of more than 1 MB.
        let content = non_empty(file.content)
            .filter(|_| !is_image(&file.name))
            .and_then(|content| from_base64(&content));
        Ok(Some(RepoFilePage::File {
            r#type: FileKind::File,
            name: file.name,
            size: count(file.size),
            sha: file.sha,
            content,
            download_url: file.download_url,
            html_url: file.html_url,
        }))
    }

    /// The first 100 branches, the default one first and the others by name.
    pub async fn repo_branches_page(
        &self,
        owner: &str,
        repo: &str,
    ) -> Result<Option<RepoBranchesPage>, GitHubError> {
        let address = repo_address(owner, repo);
        let branches_address = address.clone().and("branches").with("per_page", 100);
        let (branches, data) = tokio::join!(
            self.get_json::<Vec<GitHubBranch>>(&branches_address),
            self.get_json::<GitHubRepo>(&address),
        );
        let (Some(branches), Some(data)) = (unless_missing(branches)?, unless_missing(data)?)
        else {
            return Ok(None);
        };
        let default = data.default_branch.unwrap_or_default();
        let mut branches: Vec<RepoBranch> = branches
            .into_iter()
            .map(|branch| RepoBranch {
                is_default: branch.name == default,
                is_protected: branch.protected,
                name: branch.name,
            })
            .collect();
        branches.sort_by(|a, b| {
            b.is_default
                .cmp(&a.is_default)
                .then_with(|| compare_names(&a.name, &b.name))
        });
        Ok(Some(RepoBranchesPage { branches }))
    }

    /// The last 30 commits on the default branch. With a path, only those that changed it.
    pub async fn repo_commits_page(
        &self,
        owner: &str,
        repo: &str,
        path: &str,
    ) -> Result<Option<RepoCommitsPage>, GitHubError> {
        let address = repo_address(owner, repo)
            .and("commits")
            .with_some("path", Some(path).filter(|path| !path.is_empty()))
            .with("per_page", 30);
        let Some(commits) = unless_missing(self.get_json::<Vec<GitHubCommit>>(&address).await)?
        else {
            return Ok(None);
        };
        let commits = commits
            .into_iter()
            .map(|commit| {
                let author = commit.commit.author.unwrap_or_default();
                RepoCommit {
                    subject: commit
                        .commit
                        .message
                        .split('\n')
                        .next()
                        .unwrap_or_default()
                        .to_owned(),
                    author_name: author.name,
                    author_avatar_url: commit.author.and_then(|account| account.avatar_url),
                    date: author.date,
                    url: commit.html_url,
                    sha: commit.sha,
                }
            })
            .collect();
        Ok(Some(RepoCommitsPage { commits }))
    }
}

/// Orders names roughly as JavaScript's `localeCompare` does: punctuation before digits
/// before letters, letters without regard to case, and then lower case first.
fn compare_names(a: &str, b: &str) -> Ordering {
    let key = |c: char| {
        let class = if c.is_alphabetic() {
            2
        } else if c.is_numeric() {
            1
        } else {
            0
        };
        (class, c.to_lowercase().collect::<String>())
    };
    let primary = a.chars().map(key).cmp(b.chars().map(key));
    primary
        .then_with(|| {
            // Lower case before upper case at the first difference.
            a.chars()
                .zip(b.chars())
                .find(|(x, y)| x != y)
                .map_or(Ordering::Equal, |(x, y)| {
                    y.is_lowercase().cmp(&x.is_lowercase())
                })
        })
        .then_with(|| a.cmp(b))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_base64_with_line_breaks_and_without_padding() {
        assert_eq!(from_base64("UmVh\nZCBtZQ==\n").as_deref(), Some("Read me"));
        assert_eq!(from_base64("UmVhZCBtZQ").as_deref(), Some("Read me"));
    }

    #[test]
    fn sorts_names_as_a_person_reads_them() {
        let mut names = vec![
            "release/2",
            "Feature",
            "feature/1",
            "10-fix",
            "_draft",
            "alpha",
        ];
        names.sort_by(|a, b| compare_names(a, b));
        assert_eq!(
            names,
            [
                "_draft",
                "10-fix",
                "alpha",
                "Feature",
                "feature/1",
                "release/2"
            ]
        );
    }

    #[test]
    fn knows_images_by_their_extension() {
        assert!(is_image("logo.PNG"));
        assert!(!is_image("README.md"));
    }
}
