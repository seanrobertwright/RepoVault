//! Signing in with GitHub on the web, and the session that follows.
//!
//! The browser goes to GitHub with a random state and a PKCE challenge, which a signed
//! cookie keeps for ten minutes. GitHub sends it back to the callback with a code, which
//! the server exchanges for a token. The server then starts a session and sets its cookie.

use std::{sync::Arc, time::Duration};

use axum::{
    Json,
    extract::{Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use chrono::TimeDelta;
use repovault_core::{Database, GitHubUser, MasterKey, SignedIn, date::Timestamp, random_text};
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use url::Url;

use crate::{
    api::{ErrorBody, Session, SessionUser},
    cookies::{self, Attributes, Signer},
};

/// The cookie that holds the session token.
pub const SESSION_COOKIE: &str = "repovault_session";
/// The cookie that holds the state of a sign-in while the user is at GitHub.
pub const STATE_COOKIE: &str = "repovault_sign_in";

/// Where GitHub sends the user back to. Unchanged from the Next.js version, because it
/// is registered in each installation's GitHub OAuth App.
pub const CALLBACK_PATH: &str = "/api/auth/callback/github";

/// The permissions RepoVault asks GitHub for. Unchanged from the Next.js version.
const SCOPES: &str = "read:user user:follow repo read:discussion read:org workflow";

/// How long the user has to finish signing in at GitHub.
const STATE_LIFETIME: TimeDelta = TimeDelta::minutes(10);

const GITHUB_LIMIT: Duration = Duration::from_secs(30);

/// Who may sign in: GitHub logins and numeric IDs, compared without case. An empty list
/// lets everyone in.
#[derive(Clone, Debug, Default)]
pub struct Allowlist(Vec<String>);

impl Allowlist {
    /// Reads a list separated by commas.
    pub fn parse(text: &str) -> Self {
        Self(
            text.split(',')
                .map(|entry| entry.trim().to_lowercase())
                .filter(|entry| !entry.is_empty())
                .collect(),
        )
    }

    fn allows(&self, user: &GitHubUser) -> bool {
        self.0.is_empty()
            || self.0.contains(&user.login.to_lowercase())
            || self.0.contains(&user.id.to_string())
    }
}

/// What signing in with GitHub on the web needs.
pub struct GitHubSignIn {
    pub client_id: String,
    pub client_secret: SecretString,
    /// The scheme, host and port that people open, without a path.
    pub public_url: Url,
    pub allowlist: Allowlist,
    /// For tests only: sends each request for `https://<host>/<path>` to
    /// `<upstream>/<host>/<path>` instead.
    pub upstream: Option<Url>,
}

/// Signing in with GitHub, ready to serve.
pub struct SignIn {
    settings: GitHubSignIn,
    signer: Signer,
    http: reqwest::Client,
    cookies: Attributes,
    session_cookies: Attributes,
}

impl SignIn {
    /// Cookies are signed with a key derived from `master_key`.
    pub fn new(settings: GitHubSignIn, master_key: &MasterKey) -> Self {
        let secure = settings.public_url.scheme() == "https";
        Self {
            signer: Signer::new(master_key.cookie_key()),
            http: reqwest::Client::builder()
                .timeout(GITHUB_LIMIT)
                .redirect(reqwest::redirect::Policy::none())
                .user_agent("RepoVault")
                .build()
                .expect("the HTTP client can start"),
            cookies: Attributes {
                path: CALLBACK_PATH,
                secure,
            },
            session_cookies: Attributes { path: "/", secure },
            settings,
        }
    }

    /// The origin that browsers send in `Origin` with requests from RepoVault's pages.
    pub(crate) fn origin(&self) -> String {
        self.settings.public_url.origin().ascii_serialization()
    }

    fn callback_url(&self) -> String {
        self.settings
            .public_url
            .join(CALLBACK_PATH)
            .expect("the path is valid")
            .to_string()
    }

    /// The address to send a request for `real` to.
    fn address(&self, real: &str) -> String {
        let Some(upstream) = &self.settings.upstream else {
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

    /// A page of RepoVault that a return address may name: a path on the same origin,
    /// other than the login page.
    fn return_path(&self, value: Option<&str>) -> Option<String> {
        let value = value?;
        let relative = value.starts_with('/')
            && !value.starts_with("//")
            && !value.contains('\\')
            && !value.chars().any(char::is_control);
        if !relative {
            return None;
        }
        let url = self.settings.public_url.join(value).ok()?;
        if url.origin() != self.settings.public_url.origin()
            || url.path().starts_with("//")
            || url.path() == "/login"
        {
            return None;
        }
        let mut path = url.path().to_owned();
        if let Some(query) = url.query() {
            path = format!("{path}?{query}");
        }
        if let Some(fragment) = url.fragment() {
            path = format!("{path}#{fragment}");
        }
        Some(path)
    }

    fn session_cookie(&self, token: &str, expires: Timestamp) -> HeaderValue {
        let max_age = expires.unix_seconds() - Timestamp::now().unix_seconds();
        self.session_cookies
            .set(SESSION_COOKIE, token, max_age.max(0))
    }

    async fn exchange(&self, code: &str, verifier: &str) -> Result<TokenReply, String> {
        let reply = self
            .http
            .post(self.address("https://github.com/login/oauth/access_token"))
            .header(header::ACCEPT, "application/json")
            .form(&[
                ("client_id", self.settings.client_id.as_str()),
                ("client_secret", self.settings.client_secret.expose_secret()),
                ("code", code),
                ("redirect_uri", &self.callback_url()),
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
            // GitHub's own words never reach the user, only the log.
            TokenBody { error, .. } => Err(format!(
                "GitHub answered the token request with {status} and {:?}",
                error.as_deref().unwrap_or("no token")
            )),
        }
    }

    async fn github_user(&self, token: &SecretString) -> Result<GitHubUser, String> {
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

/// What the state cookie holds.
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct SignInState {
    state: String,
    verifier: String,
    return_to: String,
    /// In seconds since 1970.
    expires: i64,
}

#[derive(Deserialize)]
struct TokenBody {
    access_token: Option<String>,
    scope: Option<String>,
    error: Option<String>,
}

struct TokenReply {
    access_token: SecretString,
    scope: String,
}

#[derive(Deserialize)]
struct UserBody {
    id: i64,
    login: String,
    name: Option<String>,
    email: Option<String>,
    avatar_url: Option<String>,
}

/// What the sign-in handlers share.
#[derive(Clone)]
pub(crate) struct AuthState {
    pub database: Database,
    pub service: Arc<SignIn>,
}

#[derive(Deserialize)]
pub(crate) struct StartQuery {
    #[serde(rename = "callbackUrl")]
    callback_url: Option<String>,
}

/// `GET /api/auth/signin/github`: sends the browser to GitHub.
pub(crate) async fn start(
    State(state): State<AuthState>,
    Query(query): Query<StartQuery>,
) -> Response {
    let service = &state.service;
    let return_to = service
        .return_path(query.callback_url.as_deref())
        .unwrap_or_else(|| "/".to_owned());
    let sign_in = SignInState {
        state: random_text(32),
        verifier: random_text(32),
        return_to,
        expires: Timestamp::now().plus(STATE_LIFETIME).unix_seconds(),
    };
    let challenge = BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(sign_in.verifier.as_bytes()));
    let mut github = Url::parse("https://github.com/login/oauth/authorize").expect("valid");
    github
        .query_pairs_mut()
        .append_pair("client_id", &service.settings.client_id)
        .append_pair("redirect_uri", &service.callback_url())
        .append_pair("scope", SCOPES)
        .append_pair("state", &sign_in.state)
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256");
    let cookie = service.cookies.set(
        STATE_COOKIE,
        &service.signer.sign(&sign_in),
        STATE_LIFETIME.num_seconds(),
    );
    redirect(github.as_str(), [cookie])
}

#[derive(Deserialize)]
pub(crate) struct CallbackQuery {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

/// Why signing in failed, as the login page shows it.
#[derive(Clone, Copy, Debug)]
enum Failure {
    /// The ten minutes ran out, or the browser has no state cookie.
    Expired,
    /// The state isn't the one this browser was given.
    WrongState,
    /// The user declined at GitHub.
    Declined,
    /// GitHub didn't give a token or a user, for example for a code used before.
    GitHub,
    /// The account isn't on the allowlist.
    NotAllowed,
    Server,
}

impl Failure {
    fn code(self) -> &'static str {
        match self {
            Self::Expired => "sign_in_expired",
            Self::WrongState => "state_mismatch",
            Self::Declined => "github_declined",
            Self::GitHub => "github_failed",
            Self::NotAllowed => "not_allowed",
            Self::Server => "server_error",
        }
    }
}

/// `GET /api/auth/callback/github`: finishes signing in, and sends the browser to the
/// page it asked for, or to the login page with an error code.
pub(crate) async fn callback(
    State(state): State<AuthState>,
    headers: HeaderMap,
    Query(query): Query<CallbackQuery>,
) -> Response {
    let service = &state.service;
    let cleared = service.cookies.clear(STATE_COOKIE);
    let saved = cookies::read(&headers, STATE_COOKIE)
        .map(|value| service.signer.verify::<SignInState>(value));
    let fail = |failure: Failure, return_to: Option<&str>| {
        let mut login = Url::parse("http://login/login").expect("valid");
        login.query_pairs_mut().append_pair("error", failure.code());
        if let Some(path) = return_to.filter(|path| *path != "/") {
            login.query_pairs_mut().append_pair("callbackUrl", path);
        }
        let location = format!("/login?{}", login.query().unwrap_or_default());
        redirect(&location, [cleared.clone()])
    };

    let saved = match saved {
        None => return fail(Failure::Expired, None),
        Some(None) => return fail(Failure::WrongState, None),
        Some(Some(saved)) => saved,
    };
    let return_to = Some(saved.return_to.as_str());
    if saved.expires <= Timestamp::now().unix_seconds() {
        return fail(Failure::Expired, return_to);
    }
    let same_state = query.state.as_deref().is_some_and(|given| {
        given.len() == saved.state.len()
            && given
                .bytes()
                .zip(saved.state.bytes())
                .fold(0, |difference, (a, b)| difference | (a ^ b))
                == 0
    });
    if !same_state {
        return fail(Failure::WrongState, return_to);
    }
    if let Some(error) = &query.error {
        tracing::info!(error, "The user didn't authorise RepoVault at GitHub");
        return fail(Failure::Declined, return_to);
    }
    let Some(code) = query.code.as_deref().filter(|code| !code.is_empty()) else {
        return fail(Failure::GitHub, return_to);
    };

    let token = match service.exchange(code, &saved.verifier).await {
        Ok(token) => token,
        Err(error) => {
            tracing::warn!(error, "GitHub sign-in failed");
            return fail(Failure::GitHub, return_to);
        }
    };
    let user = match service.github_user(&token.access_token).await {
        Ok(user) => user,
        Err(error) => {
            tracing::warn!(error, "GitHub sign-in failed");
            return fail(Failure::GitHub, return_to);
        }
    };
    if !service.settings.allowlist.allows(&user) {
        tracing::warn!(
            login = user.login,
            id = user.id,
            "Refused a sign-in that isn't on the allowlist"
        );
        return fail(Failure::NotAllowed, return_to);
    }
    let started = async {
        let user_id = state
            .database
            .sign_in_with_github(&user, &token.access_token, &token.scope)
            .await?;
        state.database.start_session(&user_id).await
    };
    match started.await {
        Ok((session, expires)) => redirect(
            &saved.return_to,
            [cleared, service.session_cookie(session.expose(), expires)],
        ),
        Err(error) => {
            tracing::error!(%error, "Signing in failed");
            fail(Failure::Server, return_to)
        }
    }
}

/// `GET /api/auth/session`: the signed-in user, or `null`.
pub(crate) async fn session(State(state): State<AuthState>, headers: HeaderMap) -> Response {
    let service = &state.service;
    let Some(token) = cookies::read(&headers, SESSION_COOKIE) else {
        return Json(None::<Session>).into_response();
    };
    match state.database.find_session(token).await {
        Ok(Some(signed_in)) => {
            let cookie = signed_in
                .renewed
                .then(|| service.session_cookie(token, signed_in.expires));
            let mut response = Json(Some(session_body(signed_in))).into_response();
            if let Some(cookie) = cookie {
                response.headers_mut().append(header::SET_COOKIE, cookie);
            }
            response
        }
        Ok(None) => {
            let cleared = service.session_cookies.clear(SESSION_COOKIE);
            ([(header::SET_COOKIE, cleared)], Json(None::<Session>)).into_response()
        }
        Err(error) => server_error(&error),
    }
}

fn session_body(signed_in: SignedIn) -> Session {
    Session {
        expires: signed_in.expires.iso_utc(),
        user: SessionUser {
            id: signed_in.user_id,
            name: signed_in.name,
            email: signed_in.email,
            image: signed_in.image,
        },
        github_reauth_required: signed_in.github_reauth_required,
    }
}

/// `POST /api/auth/signout`: ends the session on the server, so a copy of the cookie
/// stops working too.
pub(crate) async fn sign_out(State(state): State<AuthState>, headers: HeaderMap) -> Response {
    if let Some(token) = cookies::read(&headers, SESSION_COOKIE)
        && let Err(error) = state.database.end_session(token).await
    {
        return server_error(&error);
    }
    let cleared = state.service.session_cookies.clear(SESSION_COOKIE);
    (StatusCode::NO_CONTENT, [(header::SET_COOKIE, cleared)]).into_response()
}

fn server_error(error: &repovault_core::Error) -> Response {
    tracing::error!(%error, "The session couldn't be read");
    let body = ErrorBody {
        error: "Internal server error".to_owned(),
    };
    (StatusCode::INTERNAL_SERVER_ERROR, Json(body)).into_response()
}

fn redirect<const N: usize>(location: &str, cookies: [HeaderValue; N]) -> Response {
    let mut response = (
        StatusCode::FOUND,
        [
            (
                header::LOCATION,
                HeaderValue::try_from(location).expect("a valid address"),
            ),
            (header::CACHE_CONTROL, HeaderValue::from_static("no-store")),
        ],
    )
        .into_response();
    for cookie in cookies {
        response.headers_mut().append(header::SET_COOKIE, cookie);
    }
    response
}
