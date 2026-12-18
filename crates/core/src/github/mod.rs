//! GitHub's REST API, asked with a user's token.
//!
//! Every request has a time limit. Redirects aren't followed automatically, so the token
//! never goes to another site: GitHub's move of a renamed repo to its new address on the
//! same site is the one step taken by hand, and for a write only when GitHub answers `307`
//! or `308`, which say that it may be sent again unchanged. A request that meets a rate
//! limit waits for it to end and asks again, as many times as the Next.js version did. A
//! `401` means that GitHub no longer accepts the token, so it is forgotten and the user is
//! asked to sign in with GitHub again.
//!
//! A download that GitHub sends elsewhere, such as a repo's tarball, is fetched from where
//! it was sent without the token, by its own client with a longer time limit.

mod address;
mod cache;

use std::{path::Path, sync::Mutex, time::Duration};

pub use reqwest::Method;
use reqwest::{
    StatusCode,
    header::{self, HeaderMap, HeaderValue},
};
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, value::RawValue};
use tokio::io::AsyncWriteExt;
use url::Url;

pub use address::Address;
pub use cache::Cached;

use crate::{Database, Error, date::Timestamp};

/// How long GitHub has to answer one request, including its whole body.
const REQUEST_LIMIT: Duration = Duration::from_secs(30);
/// How long a download, such as a repo's tarball, may take in all.
const DOWNLOAD_LIMIT: Duration = Duration::from_secs(10 * 60);
/// How long a download read into memory, such as a job's log, may take in all, as the
/// Next.js version allowed a job's log.
const READ_LIMIT: Duration = Duration::from_secs(60);
/// The longest wait for a rate limit to end. A longer one fails at once, so that a page
/// doesn't wait for an hour; the answer says when the limit ends.
const LONGEST_WAIT: Duration = Duration::from_secs(60);
/// How often a request that met a rate limit is sent again: Octokit's limits, which the
/// Next.js version used. Both kinds of limit count together.
const PRIMARY_RETRIES: u32 = 2;
const SECONDARY_RETRIES: u32 = 1;
/// The wait for a secondary rate limit that doesn't say how long to wait, in seconds.
const SECONDARY_WAIT: u64 = 60;

/// Asks GitHub's REST API on behalf of users, and keeps their answers in a cache.
pub struct GitHub {
    http: reqwest::Client,
    /// For downloads from the address GitHub sent: never with a token.
    downloads: reqwest::Client,
    upstream: Option<Url>,
    memory: Mutex<cache::Memory>,
}

impl GitHub {
    /// `upstream`, for tests only, receives each request for `https://<host>/<path>` at
    /// `<upstream>/<host>/<path>` instead.
    pub fn new(upstream: Option<Url>) -> Self {
        Self {
            http: reqwest::Client::builder()
                .timeout(REQUEST_LIMIT)
                .redirect(reqwest::redirect::Policy::none())
                .user_agent("RepoVault")
                .build()
                .expect("the HTTP client can start"),
            downloads: reqwest::Client::builder()
                .connect_timeout(REQUEST_LIMIT)
                .timeout(DOWNLOAD_LIMIT)
                .redirect(reqwest::redirect::Policy::none())
                .user_agent("RepoVault")
                .build()
                .expect("the HTTP client can start"),
            upstream,
            memory: Mutex::new(cache::Memory::default()),
        }
    }

    /// GitHub as the user sees it, with their token. `None` when they have no token, and
    /// must sign in with GitHub again.
    pub async fn as_user<'a>(
        &'a self,
        database: &'a Database,
        user_id: &'a str,
    ) -> Result<Option<AsUser<'a>>, Error> {
        Ok(database.github_token(user_id).await?.map(|token| AsUser {
            github: self,
            database,
            user_id,
            token,
        }))
    }

    /// Saves the file at `url`, an address that GitHub sent, in `file`, without a token.
    /// Fails if it is larger than `limit` bytes.
    pub async fn download(&self, url: &Url, file: &Path, limit: u64) -> Result<(), DownloadError> {
        let failed = |error: reqwest::Error| {
            DownloadError::Failed(if error.is_timeout() {
                format!(
                    "the download didn't finish within {} minutes",
                    DOWNLOAD_LIMIT.as_secs() / 60
                )
            } else {
                format!("the download failed: {error}")
            })
        };
        let mut response = self
            .downloads
            .get(self.address(url.as_str()))
            .send()
            .await
            .map_err(failed)?;
        if response.status() != StatusCode::OK {
            return Err(DownloadError::Failed(format!(
                "the download answered {}",
                response.status().as_u16()
            )));
        }
        let mut written = 0;
        let mut out = tokio::fs::File::create(file).await?;
        while let Some(chunk) = response.chunk().await.map_err(failed)? {
            written += chunk.len() as u64;
            if written > limit {
                return Err(DownloadError::TooLarge(limit));
            }
            out.write_all(&chunk).await?;
        }
        out.flush().await?;
        Ok(())
    }

    /// The address to send a request for `real` to.
    fn address(&self, real: &str) -> String {
        let Some(upstream) = &self.upstream else {
            return real.to_owned();
        };
        let Some(rest) = real
            .strip_prefix("https://")
            .or_else(|| real.strip_prefix("http://"))
        else {
            return real.to_owned();
        };
        format!("{}/{rest}", upstream.as_str().trim_end_matches('/'))
    }

    /// The real address that `sent`, an address from [`Self::address`], stands for.
    fn real(&self, sent: &str) -> String {
        let Some(upstream) = &self.upstream else {
            return sent.to_owned();
        };
        let prefix = format!("{}/", upstream.as_str().trim_end_matches('/'));
        let Some(rest) = sent.strip_prefix(&prefix) else {
            return sent.to_owned();
        };
        let host = rest.split(['/', '?']).next().unwrap_or_default();
        let local = host.starts_with("localhost") || host.starts_with("127.0.0.1");
        format!("{}://{rest}", if local { "http" } else { "https" })
    }

    /// Reads the file at `url`, an address that GitHub sent, such as a job's log, without
    /// a token. `None` when it answers with an error status.
    pub async fn download_bytes(&self, url: &Url) -> Result<Option<Vec<u8>>, GitHubError> {
        let failed = |error: reqwest::Error| {
            GitHubError::Failed(if error.is_timeout() {
                format!(
                    "The download didn't finish within {} seconds",
                    READ_LIMIT.as_secs()
                )
            } else {
                format!("The download failed: {error}")
            })
        };
        let response = self
            .downloads
            .get(self.address(url.as_str()))
            .timeout(READ_LIMIT)
            .send()
            .await
            .map_err(failed)?;
        if !response.status().is_success() {
            return Ok(None);
        }
        Ok(Some(response.bytes().await.map_err(failed)?.to_vec()))
    }
}

/// GitHub's REST API with one user's token.
pub struct AsUser<'a> {
    github: &'a GitHub,
    database: &'a Database,
    user_id: &'a str,
    token: SecretString,
}

/// What GitHub answered with a status from 200 to 299, or for a cached request `304`.
#[derive(Debug)]
pub struct Answer {
    pub status: u16,
    headers: HeaderMap,
    body: Vec<u8>,
    /// For a redirect that was kept, the real address it leads to.
    moved_to: Option<String>,
}

impl Answer {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.get(name).and_then(|value| value.to_str().ok())
    }

    /// The body as JSON. An empty one, as with `204`, is `null`.
    pub fn json<T: DeserializeOwned>(&self) -> Result<T, GitHubError> {
        let body: &[u8] = if self.body.iter().all(u8::is_ascii_whitespace) {
            b"null"
        } else {
            &self.body
        };
        serde_json::from_slice(body).map_err(|error| {
            GitHubError::Failed(format!("GitHub's answer isn't what was expected: {error}"))
        })
    }

    /// This answer as a refusal, to read what it says about rate limits.
    pub fn as_refusal(&self) -> Refusal {
        Refusal::from_answer(self.status, &self.headers, &self.body)
    }

    /// Where the next page is, from the `Link` header.
    fn next_page(&self) -> Option<String> {
        next_link(self.header("link")?)
    }
}

/// Why a download failed.
#[derive(Debug, thiserror::Error)]
pub enum DownloadError {
    #[error("the download is larger than {} MB", .0 / 1024 / 1024)]
    TooLarge(u64),
    #[error("{0}")]
    Failed(String),
    #[error("the download couldn't be saved: {0}")]
    Io(#[from] std::io::Error),
}

/// Why a request to GitHub got no usable answer.
#[derive(Debug, thiserror::Error)]
pub enum GitHubError {
    /// GitHub answered `401`, so the token no longer works. It has been forgotten.
    #[error("GitHub refused the token")]
    TokenRefused,
    /// GitHub answered with another error.
    #[error("GitHub answered {}: {}", .0.status, .0.message)]
    Refused(Refusal),
    /// No answer, a redirect to another site, or an answer that can't be read.
    #[error("{0}")]
    Failed(String),
    #[error(transparent)]
    Database(#[from] Error),
}

impl GitHubError {
    /// GitHub's refusal, when there was one with this status.
    pub fn refusal(&self, status: u16) -> Option<&Refusal> {
        match self {
            Self::Refused(refusal) if refusal.status == status => Some(refusal),
            _ => None,
        }
    }
}

/// An error status from GitHub.
#[derive(Debug)]
pub struct Refusal {
    pub status: u16,
    /// GitHub's message, written as Octokit writes it.
    pub message: String,
    /// The `message` of GitHub's error body as GitHub wrote it, without the documentation
    /// link and errors that [`Self::message`] adds.
    pub github_message: Option<String>,
    remaining: Option<String>,
    reset: Option<i64>,
    retry_after: Option<String>,
}

impl Refusal {
    fn from_answer(status: u16, headers: &HeaderMap, body: &[u8]) -> Self {
        let text = |name: &str| {
            headers
                .get(name)
                .and_then(|value| value.to_str().ok())
                .map(str::to_owned)
        };
        let github_message = serde_json::from_slice::<Value>(body)
            .ok()
            .and_then(|data| data.get("message")?.as_str().map(str::to_owned));
        Self {
            status,
            message: error_message(body),
            github_message,
            remaining: text("x-ratelimit-remaining"),
            reset: text("x-ratelimit-reset").and_then(|reset| reset.trim().parse().ok()),
            retry_after: text("retry-after"),
        }
    }

    /// GitHub's primary rate limit: no requests are left until the reset.
    pub fn is_used_up(&self) -> bool {
        matches!(self.status, 403 | 429) && self.remaining.as_deref() == Some("0")
    }

    /// Any rate limit: the primary one, a `429`, or a `403` that says when to try again.
    pub fn is_rate_limit(&self) -> bool {
        self.status == 429
            || self.is_used_up()
            || (self.status == 403 && self.retry_after().is_some())
    }

    /// GitHub's `x-ratelimit-reset`: when the primary rate limit ends, in seconds since 1970.
    pub fn reset(&self) -> Option<i64> {
        self.reset
    }

    /// When a rate limit ends: what `retry-after` says, or else `x-ratelimit-reset`.
    pub fn ends_at(&self) -> Option<Timestamp> {
        self.retry_after()
            .or(self.reset)
            .and_then(Timestamp::from_unix_seconds)
    }

    fn retry_after(&self) -> Option<i64> {
        let text = self.retry_after.as_deref()?.trim();
        if let Ok(seconds) = text.parse::<i64>() {
            return Some(Timestamp::now().unix_seconds() + seconds);
        }
        Timestamp::from_http_date(text).map(|date| date.unix_seconds())
    }

    /// What to wait before asking again, after `retries` earlier tries: `None` when it
    /// shouldn't be asked again. Follows Octokit's throttling plugin.
    fn wait(&self, retries: u32) -> Option<Duration> {
        if !matches!(self.status, 403 | 429) {
            return None;
        }
        let wait = if is_secondary_limit(&self.message) {
            if retries >= SECONDARY_RETRIES {
                return None;
            }
            let seconds = self
                .retry_after
                .as_deref()
                .and_then(|text| text.trim().parse::<f64>().ok())
                .filter(|seconds| *seconds > 0.0)
                .unwrap_or(SECONDARY_WAIT as f64);
            // Past the longest wait is too long, however much longer.
            Duration::from_secs_f64(seconds.min(LONGEST_WAIT.as_secs_f64() + 1.0))
        } else if self.remaining.as_deref() == Some("0") {
            if retries >= PRIMARY_RETRIES {
                return None;
            }
            // One second past the reset, as GitHub advises.
            let now = Timestamp::now().unix_millis();
            let reset = self.reset.unwrap_or(0).saturating_mul(1000);
            let seconds =
                (reset - now).div_euclid(1000) + 1 + i64::from((reset - now).rem_euclid(1000) > 0);
            Duration::from_secs(u64::try_from(seconds).unwrap_or(0))
        } else {
            return None;
        };
        (wait <= LONGEST_WAIT).then_some(wait)
    }
}

/// Whether GitHub's message names its secondary rate limit, as Octokit tests it.
fn is_secondary_limit(message: &str) -> bool {
    let message = message.to_lowercase();
    let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_');
    message.match_indices("secondary rate").any(|(at, found)| {
        !word(message[..at].chars().next_back())
            && !word(message[at + found.len()..].chars().next())
    })
}

/// GitHub's error body as the message of Octokit's `RequestError`.
fn error_message(body: &[u8]) -> String {
    let Ok(data) = serde_json::from_slice::<Value>(body) else {
        return String::from_utf8_lossy(body).into_owned();
    };
    let Some(message) = data.get("message") else {
        return format!("Unknown error: {data}");
    };
    let message = match message {
        Value::String(text) => text.clone(),
        other => other.to_string(),
    };
    let suffix = match data.get("documentation_url") {
        Some(Value::String(url)) => format!(" - {url}"),
        Some(other) => format!(" - {other}"),
        None => String::new(),
    };
    match data.get("errors") {
        Some(Value::Array(_)) => {
            // Read again as GitHub wrote it, because `Value` sorts an object's keys and
            // `JSON.stringify` keeps them in order.
            #[derive(Deserialize)]
            struct Errors<'a> {
                #[serde(borrow)]
                errors: Vec<&'a RawValue>,
            }
            let errors: Vec<String> = serde_json::from_slice::<Errors>(body)
                .map(|found| {
                    found
                        .errors
                        .iter()
                        .map(|error| compact(error.get()))
                        .collect()
                })
                .unwrap_or_default();
            format!("{message}: {}{suffix}", errors.join(", "))
        }
        _ => format!("{message}{suffix}"),
    }
}

/// JSON text without the spaces between its tokens, as `JSON.stringify` writes it.
fn compact(json: &str) -> String {
    let mut text = String::with_capacity(json.len());
    let (mut in_string, mut escaped) = (false, false);
    for c in json.chars() {
        if in_string {
            text.push(c);
            match (escaped, c) {
                (true, _) => escaped = false,
                (false, '\\') => escaped = true,
                (false, '"') => in_string = false,
                _ => {}
            }
        } else if !c.is_whitespace() {
            in_string = c == '"';
            text.push(c);
        }
    }
    text
}

/// The `rel="next"` address in a `Link` header.
fn next_link(link: &str) -> Option<String> {
    link.split(',').find_map(|part| {
        let (url, params) = part.split_once(';')?;
        let is_next = params
            .split(';')
            .any(|param| param.trim().replace(' ', "") == "rel=\"next\"");
        let url = url.trim().strip_prefix('<')?.strip_suffix('>')?;
        is_next.then(|| url.to_owned())
    })
}

impl AsUser<'_> {
    /// The client this one belongs to, as for a download that must not get the token.
    pub fn github(&self) -> &GitHub {
        self.github
    }

    /// Asks for `address`, and fails unless GitHub answers with a status from 200 to 299.
    pub async fn get(&self, address: &Address) -> Result<Answer, GitHubError> {
        self.get_url(&self.checked(address)?).await
    }

    /// Asks for `address`, and reads the answer as JSON.
    pub async fn get_json<T: DeserializeOwned>(&self, address: &Address) -> Result<T, GitHubError> {
        self.get(address).await?.json()
    }

    /// Every page of a list, following GitHub's links to the end.
    pub async fn get_all_pages(&self, address: &Address) -> Result<Vec<Value>, GitHubError> {
        self.all_pages(address, None).await
    }

    /// Every page of a list that GitHub sends in the field `field` of an object, such as
    /// a run's `jobs`, following GitHub's links to the end.
    pub async fn get_all_pages_of(
        &self,
        address: &Address,
        field: &str,
    ) -> Result<Vec<Value>, GitHubError> {
        self.all_pages(address, Some(field)).await
    }

    async fn all_pages(
        &self,
        address: &Address,
        field: Option<&str>,
    ) -> Result<Vec<Value>, GitHubError> {
        let mut items = Vec::new();
        let mut url = self.checked(address)?;
        let mut seen = vec![url.clone()];
        loop {
            let answer = self.get_url(&url).await?;
            let page = match (answer.json()?, field) {
                (Value::Array(page), None) => page,
                (Value::Object(mut object), Some(field)) => match object.remove(field) {
                    Some(Value::Array(page)) => page,
                    _ => Vec::new(),
                },
                _ => {
                    return Err(GitHubError::Failed(
                        "GitHub's answer isn't a list".to_owned(),
                    ));
                }
            };
            items.extend(page);
            // Only GitHub's own API, and never the same page twice.
            match answer.next_page() {
                Some(next)
                    if next.starts_with(&format!("{}/", address::API)) && !seen.contains(&next) =>
                {
                    seen.push(next.clone());
                    url = next;
                }
                _ => return Ok(items),
            }
        }
    }

    /// Sends a change to `address`, such as a `PUT`, with `body` as JSON when there is
    /// one, and fails unless GitHub answers with a status from 200 to 299.
    pub async fn change(
        &self,
        method: Method,
        address: &Address,
        body: Option<&impl Serialize>,
    ) -> Result<Answer, GitHubError> {
        let url = self.checked(address)?;
        let body = body.map(serde_json::to_vec).transpose().map_err(|error| {
            GitHubError::Failed(format!("The request can't be written: {error}"))
        })?;
        let answer = self
            .send_request(&method, &url, None, body.as_deref(), false)
            .await?;
        refused_unless_ok(answer)
    }

    /// Runs a GraphQL query with its variables. GitHub's errors are in the answer, as
    /// GitHub may send them with data.
    pub async fn graphql(&self, query: &str, variables: Value) -> Result<GraphQl, GitHubError> {
        let body = serde_json::json!({ "query": query, "variables": variables });
        let answer = self
            .change(Method::POST, &Address::new(&["graphql"]), Some(&body))
            .await?;
        let GraphQlBody { data, errors } = answer.json()?;
        Ok(GraphQl {
            data: data.unwrap_or(Value::Null),
            errors: errors
                .unwrap_or_default()
                .into_iter()
                .map(|error| error.message.unwrap_or_default())
                .collect(),
        })
    }

    /// Sends `method` to `address` without a body, and returns GitHub's answer whatever its
    /// status, after waiting out rate limits. Only a `401` is an error, and forgets the
    /// token. A redirect is followed only for a `GET` or `HEAD`, or a `307` or `308`.
    pub async fn ask(&self, method: Method, address: &Address) -> Result<Answer, GitHubError> {
        let url = self.checked(address)?;
        self.send_request(&method, &url, None, None, false).await
    }

    /// Asks for `address`, or uses the user's answer from the last five minutes. An older
    /// answer is sent with its `ETag`, so that GitHub can answer that it hasn't changed.
    pub async fn get_cached(&self, address: &Address) -> Result<Cached, GitHubError> {
        let url = self.checked(address)?;
        cache::get(self, &url).await
    }

    /// Sends `body` as JSON to `address` with `method`, such as `POST`, and reads GitHub's
    /// answer as JSON. Fails unless GitHub answers with a status from 200 to 299.
    pub async fn send_json<T: DeserializeOwned>(
        &self,
        method: Method,
        address: &Address,
        body: &impl Serialize,
    ) -> Result<T, GitHubError> {
        self.change(method, address, Some(body)).await?.json()
    }

    /// Asks for `address`, which GitHub answers with a redirect to a file elsewhere, such
    /// as a repo's tarball or a job's log, and returns where the file is. `None` when
    /// GitHub answered without a redirect. Only an `https` address is accepted. The token
    /// isn't sent there: [`GitHub::download`] or [`GitHub::download_bytes`] fetches it.
    pub async fn redirect(&self, address: &Address) -> Result<Option<Url>, GitHubError> {
        let url = self.checked(address)?;
        let answer = self
            .send_request(&Method::GET, &url, None, None, true)
            .await?;
        if !is_redirect(answer.status) {
            return refused_unless_ok(answer).map(|_| None);
        }
        answer
            .moved_to
            .as_deref()
            .and_then(|target| Url::parse(target).ok())
            .filter(|target| target.scheme() == "https")
            .map(Some)
            .ok_or_else(|| {
                GitHubError::Failed(
                    "GitHub sent the download to an address that isn't allowed".to_owned(),
                )
            })
    }

    /// [`Self::redirect`], failing when GitHub sent no address.
    pub async fn download_address(&self, address: &Address) -> Result<Url, GitHubError> {
        self.redirect(address).await?.ok_or_else(|| {
            GitHubError::Failed("GitHub didn't send the address of the download".to_owned())
        })
    }

    /// Asks GitHub's GraphQL API, and returns the answer's `data`. Unlike
    /// [`Self::graphql`], an answer with errors fails, as it does with Octokit.
    pub async fn graphql_data(&self, query: &str, variables: Value) -> Result<Value, GitHubError> {
        let body = serde_json::json!({ "query": query, "variables": variables });
        let answer = self
            .change(Method::POST, &Address::new(&["graphql"]), Some(&body))
            .await?;
        let mut answer: Value = answer.json()?;
        let errors: Vec<String> = match answer.get("errors") {
            Some(Value::Array(errors)) => errors
                .iter()
                .map(|error| match error.get("message") {
                    Some(Value::String(message)) => message.clone(),
                    _ => error.to_string(),
                })
                .collect(),
            _ => Vec::new(),
        };
        if !errors.is_empty() {
            return Err(GitHubError::Failed(format!(
                "Request failed due to following response errors:\n - {}",
                errors.join("\n - ")
            )));
        }
        Ok(answer
            .get_mut("data")
            .map(Value::take)
            .unwrap_or(Value::Null))
    }

    fn checked(&self, address: &Address) -> Result<String, GitHubError> {
        if address.leaves_path() {
            // As GitHub answers for an address it doesn't have.
            return Err(GitHubError::Refused(Refusal {
                status: 404,
                message: "Not Found".to_owned(),
                github_message: Some("Not Found".to_owned()),
                remaining: None,
                reset: None,
                retry_after: None,
            }));
        }
        Ok(address.url())
    }

    async fn get_url(&self, url: &str) -> Result<Answer, GitHubError> {
        refused_unless_ok(self.send(url, None).await?)
    }

    /// Sends `method` to the real address `url`, waiting out rate limits. Any status but
    /// `401` is returned.
    async fn send(&self, url: &str, etag: Option<&str>) -> Result<Answer, GitHubError> {
        self.send_request(&Method::GET, url, etag, None, false)
            .await
    }

    /// Sends a request for the real address `url`, waiting out rate limits as Octokit
    /// does for reads and writes alike. Any status but `401` is returned. With
    /// `keep_redirects`, a redirect to another site is returned as it is, rather than
    /// failing.
    async fn send_request(
        &self,
        method: &Method,
        url: &str,
        etag: Option<&str>,
        body: Option<&[u8]>,
        keep_redirects: bool,
    ) -> Result<Answer, GitHubError> {
        let mut retries = 0;
        let answer = loop {
            let answer = self
                .send_once(method, url, etag, body, keep_redirects)
                .await?;
            // Only a refusal's body is read here: a list can be large.
            let wait = matches!(answer.status, 403 | 429)
                .then(|| Refusal::from_answer(answer.status, &answer.headers, &answer.body))
                .and_then(|refusal| refusal.wait(retries));
            match wait {
                Some(wait) => {
                    tracing::info!(?wait, url, "Waiting for GitHub's rate limit");
                    tokio::time::sleep(wait).await;
                    retries += 1;
                }
                None => break answer,
            }
        };
        if answer.status == StatusCode::UNAUTHORIZED.as_u16() {
            self.database
                .forget_github_token(self.user_id, self.token.expose_secret())
                .await?;
            tracing::warn!(url, "GitHub refused the user's token, which was forgotten");
            return Err(GitHubError::TokenRefused);
        }
        Ok(answer)
    }

    /// One request, and the one same-site redirect that GitHub uses for a renamed repo.
    async fn send_once(
        &self,
        method: &Method,
        url: &str,
        etag: Option<&str>,
        body: Option<&[u8]>,
        keep_redirects: bool,
    ) -> Result<Answer, GitHubError> {
        let mut url = url.to_owned();
        let mut answer = self
            .request(method, &self.github.address(&url), etag, body)
            .await?;
        let repeats =
            matches!(*method, Method::GET | Method::HEAD) || matches!(answer.status, 307 | 308);
        if let Some(target) = self.redirect_target(&answer, &url)
            && repeats
            && same_site(&target, &url)
        {
            url = target;
            answer = self
                .request(method, &self.github.address(&url), etag, body)
                .await?;
        }
        if is_redirect(answer.status) {
            if !keep_redirects {
                return Err(GitHubError::Failed(
                    "GitHub redirected the request to an address that isn't allowed".to_owned(),
                ));
            }
            answer.moved_to = self.redirect_target(&answer, &url);
        }
        Ok(answer)
    }

    /// The real address that a redirect from the real address `url` leads to. A test's
    /// fake GitHub may name GitHub's own address or its own.
    fn redirect_target(&self, answer: &Answer, url: &str) -> Option<String> {
        if !is_redirect(answer.status) {
            return None;
        }
        let sent = Url::parse(&self.github.address(url)).ok()?;
        let target = sent.join(answer.header("location")?).ok()?;
        Some(self.github.real(target.as_str()))
    }

    async fn request(
        &self,
        method: &Method,
        sent: &str,
        etag: Option<&str>,
        body: Option<&[u8]>,
    ) -> Result<Answer, GitHubError> {
        let mut request = self
            .github
            .http
            .request(method.clone(), sent)
            .bearer_auth(self.token.expose_secret())
            .header(header::ACCEPT, "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28");
        if *method != Method::GET {
            // GitHub wants a length on a PUT without a body, such as starring a repo.
            request = request.body(Vec::new());
        }
        if let Some(etag) = etag.and_then(|etag| HeaderValue::from_str(etag).ok()) {
            request = request.header(header::IF_NONE_MATCH, etag);
        }
        if let Some(body) = body {
            request = request
                .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
                .body(body.to_vec());
        } else if !matches!(*method, Method::GET | Method::HEAD) {
            // GitHub refuses a change without a length.
            request = request.header(header::CONTENT_LENGTH, "0");
        }
        let failed = |error: reqwest::Error| {
            GitHubError::Failed(if error.is_timeout() {
                format!(
                    "GitHub didn't answer within {} seconds",
                    REQUEST_LIMIT.as_secs()
                )
            } else {
                format!("GitHub couldn't be reached: {error}")
            })
        };
        let response = request.send().await.map_err(failed)?;
        let status = response.status().as_u16();
        let headers = response.headers().clone();
        let body = response.bytes().await.map_err(failed)?.to_vec();
        Ok(Answer {
            status,
            headers,
            body,
            moved_to: None,
        })
    }
}

/// The answer, or GitHub's refusal when its status isn't from 200 to 299.
fn refused_unless_ok(answer: Answer) -> Result<Answer, GitHubError> {
    if (200..300).contains(&answer.status) {
        Ok(answer)
    } else {
        Err(GitHubError::Refused(Refusal::from_answer(
            answer.status,
            &answer.headers,
            &answer.body,
        )))
    }
}

/// What a GraphQL query got: its data, and the message of each error GitHub sent.
#[derive(Debug)]
pub struct GraphQl {
    /// `null` when GitHub sent none.
    pub data: Value,
    pub errors: Vec<String>,
}

impl GraphQl {
    /// Whether any error's message contains `text`.
    pub fn error_mentions(&self, text: &str) -> bool {
        self.errors.iter().any(|message| message.contains(text))
    }
}

#[derive(serde::Deserialize)]
struct GraphQlBody {
    data: Option<Value>,
    errors: Option<Vec<GraphQlError>>,
}

#[derive(serde::Deserialize)]
struct GraphQlError {
    message: Option<String>,
}

fn is_redirect(status: u16) -> bool {
    matches!(status, 301 | 302 | 303 | 307 | 308)
}

/// Whether two real addresses are on the same site.
fn same_site(a: &str, b: &str) -> bool {
    match (Url::parse(a), Url::parse(b)) {
        (Ok(a), Ok(b)) => a.origin() == b.origin(),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_next_page_among_the_links() {
        let link = r#"<https://api.github.com/x?page=1>; rel="prev", <https://api.github.com/x?page=3>; rel="next""#;
        assert_eq!(
            next_link(link).as_deref(),
            Some("https://api.github.com/x?page=3")
        );
        assert_eq!(
            next_link(r#"<https://api.github.com/x?page=1>; rel="prev""#),
            None
        );
    }

    #[test]
    fn writes_githubs_message_as_octokit_does() {
        assert_eq!(error_message(br#"{"message":"Not Found"}"#), "Not Found");
        assert_eq!(
            error_message(br#"{"message":"Bad","documentation_url":"https://docs"}"#),
            "Bad - https://docs"
        );
        assert_eq!(
            error_message(br#"{"message":"Validation Failed","errors":[{"code":"missing"}]}"#),
            r#"Validation Failed: {"code":"missing"}"#
        );
        // In GitHub's order, as JSON.stringify writes it.
        assert_eq!(
            error_message(br#"{"message":"Bad","errors":[ { "z": "a b", "a": "\" }" } ]}"#),
            r#"Bad: {"z":"a b","a":"\" }"}"#
        );
        assert_eq!(
            error_message(br#"{"message":"Validation Failed","errors":[{"resource":"PullRequest","code":"custom"}]}"#),
            r#"Validation Failed: {"resource":"PullRequest","code":"custom"}"#
        );
        assert_eq!(error_message(b"plain"), "plain");
    }

    #[test]
    fn keeps_the_order_of_githubs_errors_as_json_stringify_does() {
        assert_eq!(
            error_message(
                br#"{"message":"Validation Failed","errors":[ {"resource":"Issue", "field":"title","code":"missing_field","note":"a, b: c"} ]}"#
            ),
            r#"Validation Failed: {"resource":"Issue","field":"title","code":"missing_field","note":"a, b: c"}"#
        );
    }

    #[test]
    fn knows_the_secondary_rate_limit_by_its_message() {
        assert!(is_secondary_limit(
            "You have exceeded a secondary rate limit. Please wait."
        ));
        assert!(!is_secondary_limit("API rate limit exceeded"));
        assert!(!is_secondary_limit("nonsecondary rate"));
    }
}
