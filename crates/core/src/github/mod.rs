//! GitHub's REST API, asked with a user's token.
//!
//! Every request has a time limit. Redirects aren't followed automatically, so the token
//! never goes to another site: GitHub's move of a renamed repo to its new address on the
//! same site is the one step taken by hand. A request that meets a rate limit waits for
//! it to end and asks again, as many times as the Next.js version did. A `401` means that
//! GitHub no longer accepts the token, so it is forgotten and the user is asked to sign in
//! with GitHub again.

mod address;
mod cache;

use std::{sync::Mutex, time::Duration};

use reqwest::{
    Method, StatusCode,
    header::{self, HeaderMap, HeaderValue},
};
use secrecy::{ExposeSecret, SecretString};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::{Value, value::RawValue};
use url::Url;

pub use address::Address;
pub use cache::Cached;

use crate::{Database, Error, date::Timestamp};

/// How long GitHub has to answer one request, including its whole body.
const REQUEST_LIMIT: Duration = Duration::from_secs(30);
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

    /// Where the next page is, from the `Link` header.
    fn next_page(&self) -> Option<String> {
        next_link(self.header("link")?)
    }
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
        Self {
            status,
            message: error_message(body),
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
    // Each error as JSON.stringify writes it, with GitHub's keys in GitHub's order.
    #[derive(serde::Deserialize)]
    struct Errors {
        errors: Vec<Box<RawValue>>,
    }
    match serde_json::from_slice::<Errors>(body) {
        Ok(Errors { errors }) => {
            let errors: Vec<String> = errors.iter().map(|error| compact(error.get())).collect();
            format!("{message}: {}{suffix}", errors.join(", "))
        }
        Err(_) => format!("{message}{suffix}"),
    }
}

/// JSON text without the spaces and line breaks between its tokens.
fn compact(json: &str) -> String {
    let mut text = String::with_capacity(json.len());
    let (mut in_string, mut escaped) = (false, false);
    for c in json.chars() {
        if in_string {
            in_string = escaped || c != '"';
            escaped = !escaped && c == '\\';
        } else if c.is_ascii_whitespace() {
            continue;
        } else {
            in_string = c == '"';
        }
        text.push(c);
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
        let mut items = Vec::new();
        let mut url = self.checked(address)?;
        let mut seen = vec![url.clone()];
        loop {
            let answer = self.get_url(&url).await?;
            match answer.json()? {
                Value::Array(page) => items.extend(page),
                _ => {
                    return Err(GitHubError::Failed(
                        "GitHub's answer isn't a list".to_owned(),
                    ));
                }
            }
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

    /// Asks for `address`, or uses the user's answer from the last five minutes. An older
    /// answer is sent with its `ETag`, so that GitHub can answer that it hasn't changed.
    pub async fn get_cached(&self, address: &Address) -> Result<Cached, GitHubError> {
        let url = self.checked(address)?;
        cache::get(self, &url).await
    }

    fn checked(&self, address: &Address) -> Result<String, GitHubError> {
        if address.leaves_path() {
            // As GitHub answers for an address it doesn't have.
            return Err(GitHubError::Refused(Refusal {
                status: 404,
                message: "Not Found".to_owned(),
                remaining: None,
                reset: None,
                retry_after: None,
            }));
        }
        Ok(address.url())
    }

    async fn get_url(&self, url: &str) -> Result<Answer, GitHubError> {
        let answer = self.send(url, None).await?;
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

    /// Sends `body` as JSON to `address` with `method`, and reads GitHub's answer as JSON.
    /// Fails unless GitHub answers with a status from 200 to 299. A change is never
    /// cached.
    pub async fn change<T: DeserializeOwned>(
        &self,
        method: ChangeMethod,
        address: &Address,
        body: &impl Serialize,
    ) -> Result<T, GitHubError> {
        let url = self.checked(address)?;
        let body = serde_json::to_vec(body).map_err(|error| {
            GitHubError::Failed(format!("The request can't be written: {error}"))
        })?;
        let answer = self
            .send_request(&Outgoing {
                method: method.method(),
                url: &url,
                etag: None,
                body: Some(&body),
            })
            .await?;
        if (200..300).contains(&answer.status) {
            answer.json()
        } else {
            Err(GitHubError::Refused(Refusal::from_answer(
                answer.status,
                &answer.headers,
                &answer.body,
            )))
        }
    }

    /// Sends a `GET` for the real address `url`, waiting out rate limits. Any status but
    /// `401` is returned.
    async fn send(&self, url: &str, etag: Option<&str>) -> Result<Answer, GitHubError> {
        self.send_request(&Outgoing {
            method: Method::GET,
            url,
            etag,
            body: None,
        })
        .await
    }

    /// Sends a request, waiting out rate limits. Any status but `401` is returned.
    async fn send_request(&self, outgoing: &Outgoing<'_>) -> Result<Answer, GitHubError> {
        let url = outgoing.url;
        let mut retries = 0;
        let answer = loop {
            let answer = self.send_once(outgoing).await?;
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
    async fn send_once(&self, outgoing: &Outgoing<'_>) -> Result<Answer, GitHubError> {
        let mut sent = self.github.address(outgoing.url);
        let mut answer = self.request(outgoing, &sent).await?;
        if let Some(next) = same_site_redirect(&answer, &sent, &outgoing.method) {
            sent = next;
            answer = self.request(outgoing, &sent).await?;
        }
        if is_redirect(answer.status) {
            return Err(GitHubError::Failed(
                "GitHub redirected the request to an address that isn't allowed".to_owned(),
            ));
        }
        Ok(answer)
    }

    async fn request(&self, outgoing: &Outgoing<'_>, sent: &str) -> Result<Answer, GitHubError> {
        let mut request = self
            .github
            .http
            .request(outgoing.method.clone(), sent)
            .bearer_auth(self.token.expose_secret())
            .header(header::ACCEPT, "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28");
        if let Some(etag) = outgoing
            .etag
            .and_then(|etag| HeaderValue::from_str(etag).ok())
        {
            request = request.header(header::IF_NONE_MATCH, etag);
        }
        if let Some(body) = outgoing.body {
            request = request
                .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
                .body(body.to_vec());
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
        })
    }
}

/// How a change is sent to GitHub.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChangeMethod {
    Post,
    Put,
    Patch,
}

impl ChangeMethod {
    fn method(self) -> Method {
        match self {
            Self::Post => Method::POST,
            Self::Put => Method::PUT,
            Self::Patch => Method::PATCH,
        }
    }
}

/// One request to GitHub, before the address is changed for tests.
struct Outgoing<'r> {
    method: Method,
    url: &'r str,
    etag: Option<&'r str>,
    body: Option<&'r [u8]>,
}

fn is_redirect(status: u16) -> bool {
    matches!(status, 301 | 302 | 303 | 307 | 308)
}

/// Where to send the same request again, if GitHub moved it within the site it was sent
/// to. Only `307` and `308` say that a change may be sent again unchanged.
fn same_site_redirect(answer: &Answer, sent: &str, method: &Method) -> Option<String> {
    if !is_redirect(answer.status) {
        return None;
    }
    if method != Method::GET && !matches!(answer.status, 307 | 308) {
        return None;
    }
    let sent = Url::parse(sent).ok()?;
    let target = sent.join(answer.header("location")?).ok()?;
    (target.origin() == sent.origin()).then(|| target.to_string())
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
    fn knows_the_secondary_rate_limit_by_its_message() {
        assert!(is_secondary_limit(
            "You have exceeded a secondary rate limit. Please wait."
        ));
        assert!(!is_secondary_limit("API rate limit exceeded"));
        assert!(!is_secondary_limit("nonsecondary rate"));
    }
}
