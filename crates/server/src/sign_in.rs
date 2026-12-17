//! Signing in with GitHub on the web, and the session that follows.
//!
//! The browser goes to GitHub with a random state and a PKCE challenge, which a signed
//! cookie keeps for ten minutes. GitHub sends it back to the callback with a code, which
//! the server exchanges for a token. The server then starts a session and sets its cookie.

use std::sync::Arc;

use axum::{
    Json,
    extract::{Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use chrono::TimeDelta;
use repovault_core::{Database, MasterKey, SignedIn, date::Timestamp, random_text};
use secrecy::SecretString;
use serde::{Deserialize, Serialize};
use url::Url;

use crate::{
    api::{ErrorBody, Session, SessionUser},
    cookies::{self, Attributes, Signer},
    github::GitHubApp,
};

/// The cookie that holds the session token.
pub const SESSION_COOKIE: &str = "repovault_session";
/// The cookie that holds the state of a sign-in while the user is at GitHub.
pub const STATE_COOKIE: &str = "repovault_sign_in";

/// Where GitHub sends the user back to. Unchanged from the Next.js version, because it
/// is registered in each installation's GitHub OAuth App.
pub const CALLBACK_PATH: &str = "/api/auth/callback/github";

/// How long the user has to finish signing in at GitHub.
const STATE_LIFETIME: TimeDelta = TimeDelta::minutes(10);

/// What signing in with GitHub on the web needs.
pub struct GitHubSignIn {
    pub client_id: String,
    pub client_secret: SecretString,
    /// The scheme, host and port that people open, without a path.
    pub public_url: Url,
    /// For tests only: sends each request for `https://<host>/<path>` to
    /// `<upstream>/<host>/<path>` instead.
    pub upstream: Option<Url>,
}

/// Signing in with GitHub, ready to serve.
pub struct SignIn {
    public_url: Url,
    github: GitHubApp,
    signer: Signer,
    cookies: Attributes,
    session_cookies: SessionCookies,
}

impl SignIn {
    /// Cookies are signed with a key derived from `master_key`.
    pub fn new(settings: GitHubSignIn, master_key: &MasterKey) -> Self {
        let secure = settings.public_url.scheme() == "https";
        Self {
            github: GitHubApp::new(
                settings.client_id,
                settings.client_secret,
                settings.upstream,
            ),
            signer: Signer::new(master_key.cookie_key()),
            cookies: Attributes {
                path: CALLBACK_PATH,
                secure,
            },
            session_cookies: SessionCookies::new(secure),
            public_url: settings.public_url,
        }
    }

    /// The origin that browsers send in `Origin` with requests from RepoVault's pages.
    pub(crate) fn origin(&self) -> String {
        self.public_url.origin().ascii_serialization()
    }

    pub(crate) fn session_cookies(&self) -> SessionCookies {
        self.session_cookies.clone()
    }

    fn callback_url(&self) -> String {
        self.public_url
            .join(CALLBACK_PATH)
            .expect("the path is valid")
            .to_string()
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
        let url = self.public_url.join(value).ok()?;
        if url.origin() != self.public_url.origin()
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

/// The session cookie, as both sign-ins set it.
#[derive(Clone)]
pub(crate) struct SessionCookies(Arc<Attributes>);

impl SessionCookies {
    pub fn new(secure: bool) -> Self {
        Self(Arc::new(Attributes { path: "/", secure }))
    }

    /// The cookie for a session that ends at `expires`, unless it's used again.
    pub fn set(&self, token: &str, expires: Timestamp) -> HeaderValue {
        let max_age = expires.unix_seconds() - Timestamp::now().unix_seconds();
        self.0.set(SESSION_COOKIE, token, max_age.max(0))
    }

    pub fn clear(&self) -> HeaderValue {
        self.0.clear(SESSION_COOKIE)
    }
}

/// What the sign-in handlers share.
#[derive(Clone)]
pub(crate) struct AuthState {
    pub database: Database,
    pub service: Arc<SignIn>,
}

/// What the session handlers share, in both builds.
#[derive(Clone)]
pub(crate) struct Sessions {
    pub database: Database,
    pub cookies: SessionCookies,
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
    let github =
        service
            .github
            .authorize_url(&service.callback_url(), &sign_in.state, &sign_in.verifier);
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
    let same_state = query
        .state
        .as_deref()
        .is_some_and(|given| same_text(given, &saved.state));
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

    let exchanged = service
        .github
        .exchange(code, &saved.verifier, &service.callback_url())
        .await;
    let token = match exchanged {
        Ok(token) => token,
        Err(error) => {
            tracing::warn!(error, "GitHub sign-in failed");
            return fail(Failure::GitHub, return_to);
        }
    };
    let user = match service.github.user(&token.access_token).await {
        Ok(user) => user,
        Err(error) => {
            tracing::warn!(error, "GitHub sign-in failed");
            return fail(Failure::GitHub, return_to);
        }
    };
    let started = async {
        let Some(user_id) = state
            .database
            .sign_in_with_github(&user, &token.access_token, &token.scope)
            .await?
        else {
            return Ok(None);
        };
        state.database.start_session(&user_id).await
    };
    match started.await {
        Ok(Some((session, expires))) => redirect(
            &saved.return_to,
            [
                cleared,
                service.session_cookies.set(session.expose(), expires),
            ],
        ),
        Ok(None) => {
            tracing::warn!(
                login = user.login,
                id = user.id,
                "Refused a sign-in that isn't on the allowlist"
            );
            fail(Failure::NotAllowed, return_to)
        }
        Err(error) => {
            tracing::error!(%error, "Signing in failed");
            fail(Failure::Server, return_to)
        }
    }
}

/// `GET /api/auth/session`: the signed-in user, or `null`.
pub(crate) async fn session(State(state): State<Sessions>, headers: HeaderMap) -> Response {
    let Some(token) = cookies::read(&headers, SESSION_COOKIE) else {
        return Json(None::<Session>).into_response();
    };
    match state.database.find_session(token).await {
        Ok(Some(signed_in)) => {
            let cookie = signed_in
                .renewed
                .then(|| state.cookies.set(token, signed_in.expires));
            let mut response = Json(Some(session_body(signed_in))).into_response();
            if let Some(cookie) = cookie {
                response.headers_mut().append(header::SET_COOKIE, cookie);
            }
            response
        }
        Ok(None) => {
            let cleared = state.cookies.clear();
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
pub(crate) async fn sign_out(State(state): State<Sessions>, headers: HeaderMap) -> Response {
    if let Some(token) = cookies::read(&headers, SESSION_COOKIE)
        && let Err(error) = state.database.end_session(token).await
    {
        return server_error(&error);
    }
    let cleared = state.cookies.clear();
    (StatusCode::NO_CONTENT, [(header::SET_COOKIE, cleared)]).into_response()
}

/// Whether two texts are the same, in a time that doesn't depend on where they differ.
pub(crate) fn same_text(given: &str, expected: &str) -> bool {
    given.len() == expected.len()
        && given
            .bytes()
            .zip(expected.bytes())
            .fold(0, |difference, (a, b)| difference | (a ^ b))
            == 0
}

pub(crate) fn server_error(error: &repovault_core::Error) -> Response {
    tracing::error!(%error, "A session couldn't be read or written");
    let body = ErrorBody {
        error: "Internal server error".to_owned(),
    };
    (StatusCode::INTERNAL_SERVER_ERROR, Json(body)).into_response()
}

pub(crate) fn redirect<const N: usize>(location: &str, cookies: [HeaderValue; N]) -> Response {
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
