//! The parts of GitHub's OAuth flow that the web and the desktop sign-in share: the address
//! that asks the user, exchanging the code GitHub sends back, and asking who signed in.

use std::time::Duration;

use axum::http::header;
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use repovault_core::GitHubUser;
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use url::Url;

/// The permissions RepoVault asks GitHub for. Unchanged from the Next.js version.
const SCOPES: &str = "read:user user:follow repo read:discussion read:org workflow";

const GITHUB_LIMIT: Duration = Duration::from_secs(30);

/// A GitHub OAuth App's credentials. The web server and the desktop app each have their own.
pub struct GitHubCredentials {
    pub client_id: String,
    pub client_secret: SecretString,
    /// For tests only: sends each request for `https://<host>/<path>` to
    /// `<upstream>/<host>/<path>` instead.
    pub upstream: Option<Url>,
}

/// A GitHub OAuth App, and a client that talks to GitHub for it.
pub(crate) struct GitHubApp {
    credentials: GitHubCredentials,
    http: reqwest::Client,
}

/// What GitHub gives for a code.
pub(crate) struct TokenReply {
    pub access_token: SecretString,
    pub scope: String,
}

impl GitHubApp {
    pub fn new(credentials: GitHubCredentials) -> Self {
        Self {
            credentials,
            http: reqwest::Client::builder()
                .timeout(GITHUB_LIMIT)
                .redirect(reqwest::redirect::Policy::none())
                .user_agent("RepoVault")
                .build()
                .expect("the HTTP client can start"),
        }
    }

    /// The page where GitHub asks the user to let RepoVault in, and then sends the browser
    /// to `callback` with a code and `state`. Only the hash of `verifier` goes to GitHub.
    pub fn authorize_url(&self, callback: &str, state: &str, verifier: &str) -> Url {
        let challenge = BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        let mut github = Url::parse("https://github.com/login/oauth/authorize").expect("valid");
        github
            .query_pairs_mut()
            .append_pair("client_id", &self.credentials.client_id)
            .append_pair("redirect_uri", callback)
            .append_pair("scope", SCOPES)
            .append_pair("state", state)
            .append_pair("code_challenge", &challenge)
            .append_pair("code_challenge_method", "S256");
        github
    }

    /// The address to send a request for `real` to.
    fn address(&self, real: &str) -> String {
        let Some(upstream) = &self.credentials.upstream else {
            return real.to_owned();
        };
        let real = Url::parse(real).expect("the address is valid");
        let host = real.host_str().unwrap_or_default();
        let query = real
            .query()
            .map(|query| format!("?{query}"))
            .unwrap_or_default();
        format!(
            "{}/{host}{}{query}",
            upstream.as_str().trim_end_matches('/'),
            real.path()
        )
    }

    /// Exchanges the code that GitHub sent to `callback` for a token, and asks GitHub whose
    /// token it is. GitHub's own words are in the error, which only the log gets.
    pub async fn sign_in(
        &self,
        code: &str,
        verifier: &str,
        callback: &str,
    ) -> Result<(TokenReply, GitHubUser), String> {
        let token = self.exchange(code, verifier, callback).await?;
        let user = self.user(&token.access_token).await?;
        Ok((token, user))
    }

    /// Exchanges the code that GitHub sent to `callback` for a token.
    async fn exchange(
        &self,
        code: &str,
        verifier: &str,
        callback: &str,
    ) -> Result<TokenReply, String> {
        let reply = self
            .http
            .post(self.address("https://github.com/login/oauth/access_token"))
            .header(header::ACCEPT, "application/json")
            .form(&[
                ("client_id", self.credentials.client_id.as_str()),
                (
                    "client_secret",
                    self.credentials.client_secret.expose_secret(),
                ),
                ("code", code),
                ("redirect_uri", callback),
                ("code_verifier", verifier),
            ])
            .send()
            .await
            .map_err(|error| format!("the token request failed: {error}"))?;
        let status = reply.status();
        let body: TokenBody = reply
            .json()
            .await
            .map_err(|error| format!("the token answer ({status}) isn't JSON: {error}"))?;
        match body {
            TokenBody {
                access_token: Some(token),
                scope,
                ..
            } if status.is_success() && !token.is_empty() => Ok(TokenReply {
                access_token: token.into(),
                scope: scope.unwrap_or_default(),
            }),
            TokenBody { error, .. } => Err(format!(
                "GitHub answered the token request with {status} and {:?}",
                error.as_deref().unwrap_or("no token")
            )),
        }
    }

    /// The GitHub account that the token belongs to.
    async fn user(&self, token: &SecretString) -> Result<GitHubUser, String> {
        let reply = self
            .http
            .get(self.address("https://api.github.com/user"))
            .bearer_auth(token.expose_secret())
            .header(header::ACCEPT, "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28")
            .send()
            .await
            .map_err(|error| format!("the user request failed: {error}"))?;
        let status = reply.status();
        if !status.is_success() {
            return Err(format!("GitHub answered the user request with {status}"));
        }
        let user: UserBody = reply
            .json()
            .await
            .map_err(|error| format!("the user answer isn't a GitHub user: {error}"))?;
        Ok(GitHubUser {
            id: user.id,
            login: user.login,
            name: user.name,
            email: user.email,
            avatar_url: user.avatar_url,
        })
    }
}

#[derive(Deserialize)]
struct TokenBody {
    access_token: Option<String>,
    scope: Option<String>,
    error: Option<String>,
}

#[derive(Deserialize)]
struct UserBody {
    id: i64,
    login: String,
    name: Option<String>,
    email: Option<String>,
    avatar_url: Option<String>,
}
