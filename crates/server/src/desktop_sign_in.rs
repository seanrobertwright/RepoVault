//! Signing in to the desktop app through the system browser.
//!
//! 1. `POST /api/auth/desktop/start` listens on a random port of `127.0.0.1`, opens GitHub
//!    in the browser, and returns a login ID. One sign-in runs at a time: starting another
//!    ends the one before.
//! 2. GitHub sends the browser back to that port. The app signs the account in as the web
//!    does, shows "You can close this tab", stops listening and comes to the front. The
//!    first account to sign in becomes the owner, and any other is refused.
//! 3. The UI asks `GET /api/auth/desktop/status/{loginId}` until it gets a one-time code.
//! 4. `POST /api/auth/desktop/complete` exchanges the code for the session cookie, which
//!    scripts can't read. Neither the session token nor the GitHub token reaches the UI.
//!
//! While the app has no owner, the sign-in page also offers to import the web version's
//! database. Then only that database's GitHub account can sign in, unless the import is
//! discarded with `POST /api/auth/desktop/import/discard`.
//!
//! The state and the PKCE verifier never leave the app, so they need no cookie. The port
//! listens for [`TIME_LIMIT`] at most.

use std::{
    net::{Ipv4Addr, SocketAddr},
    sync::{Arc, Mutex, PoisonError},
    time::Duration,
};

use axum::{
    Json, Router,
    extract::{Path, Query, State, rejection::JsonRejection},
    http::{HeaderValue, StatusCode, header},
    response::{Html, IntoResponse, Response},
    routing::get,
};
use repovault_core::{Database, random_text};
use serde::Deserialize;
use tokio::{net::TcpListener, sync::oneshot};
use url::Url;

use crate::{
    api::{
        DesktopImportStatus, DesktopSignInCompletion, DesktopSignInStarted, DesktopSignInStatus,
        ErrorBody, ImportedVault,
    },
    failure::Failure,
    github::{GitHubApp, GitHubCredentials},
    sign_in::{CALLBACK_PATH, SessionCookies, same_text, server_error},
};

/// How long the app waits for GitHub to send the browser back.
pub const TIME_LIMIT: Duration = Duration::from_secs(5 * 60);

/// What signing in asks of the app's window.
pub trait DesktopWindow: Send + Sync + 'static {
    /// Opens the address in the program that the user chose for the web.
    fn open_in_browser(&self, address: &Url) -> Result<(), String>;

    /// Shows the window in front of the others.
    fn bring_to_front(&self);
}

/// Signing in to the desktop app, ready to serve.
pub struct DesktopSignIn {
    /// A build made without the app's credentials has none.
    github: Option<GitHubApp>,
    window: Arc<dyn DesktopWindow>,
    time_limit: Duration,
    port: u16,
    /// The sign-in that runs, if one does.
    current: Mutex<Option<Login>>,
}

impl DesktopSignIn {
    /// `github` is the desktop app's GitHub OAuth App, which isn't the web server's. Its
    /// secret is in the program, so PKCE is what keeps a sign-in safe. Without it, starting
    /// to sign in fails with `github_app_missing`.
    pub fn new(github: Option<GitHubCredentials>, window: Arc<dyn DesktopWindow>) -> Self {
        Self {
            github: github.map(GitHubApp::new),
            window,
            time_limit: TIME_LIMIT,
            port: 0,
            current: Mutex::new(None),
        }
    }

    /// For tests only: waits this long for GitHub instead of [`TIME_LIMIT`].
    #[must_use]
    pub fn with_time_limit(mut self, limit: Duration) -> Self {
        self.time_limit = limit;
        self
    }

    /// For tests only: listens on this port instead of one the system picks.
    #[must_use]
    pub fn on_port(mut self, port: u16) -> Self {
        self.port = port;
        self
    }

    fn current(&self) -> std::sync::MutexGuard<'_, Option<Login>> {
        self.current.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Records how the sign-in `login_id` ended, unless another one replaced it or it
    /// already ended.
    fn end(&self, login_id: &str, status: DesktopSignInStatus) {
        let mut current = self.current();
        if let Some(login) = current
            .as_mut()
            .filter(|login| login.id == login_id && login.status == DesktopSignInStatus::Waiting)
        {
            login.status = status;
            login.stop = None;
        }
    }

    /// Stops listening for the sign-in `login_id`, unless another one replaced it.
    fn stop(&self, login_id: &str) {
        let stop = self
            .current()
            .as_mut()
            .filter(|login| login.id == login_id)
            .and_then(|login| login.stop.take());
        if let Some(stop) = stop {
            stop.send(()).ok();
        }
    }
}

/// A sign-in that runs or ended.
struct Login {
    id: String,
    status: DesktopSignInStatus,
    /// Stops listening on the port, while it still listens.
    stop: Option<oneshot::Sender<()>>,
}

/// A failed sign-in, as the UI polls for it.
fn failed(failure: Failure) -> DesktopSignInStatus {
    DesktopSignInStatus::Failed {
        error: failure.code().to_owned(),
    }
}

/// What the desktop sign-in handlers share.
#[derive(Clone)]
pub(crate) struct DesktopState {
    pub database: Database,
    pub service: Arc<DesktopSignIn>,
    pub cookies: SessionCookies,
}

/// `POST /api/auth/desktop/start`
pub(crate) async fn start(State(state): State<DesktopState>) -> Response {
    let service = &state.service;
    let Some(github) = &service.github else {
        tracing::error!(
            "Signing in needs the desktop GitHub OAuth App, which this build doesn't have"
        );
        return refused(Failure::NoGitHubApp);
    };
    let listener = match TcpListener::bind((Ipv4Addr::LOCALHOST, service.port)).await {
        Ok(listener) => listener,
        Err(error) => {
            tracing::error!(%error, "Signing in can't listen on a port of 127.0.0.1");
            return refused(Failure::PortUnavailable);
        }
    };
    let port = match listener.local_addr() {
        Ok(address) => address.port(),
        Err(error) => {
            tracing::error!(%error, "Signing in can't tell which port it listens on");
            return refused(Failure::PortUnavailable);
        }
    };
    let callback = format!(
        "http://{}{CALLBACK_PATH}",
        SocketAddr::from((Ipv4Addr::LOCALHOST, port))
    );
    let pending = Pending {
        login_id: random_text(16),
        state: random_text(32),
        verifier: random_text(32),
        callback,
    };
    let github = github.authorize_url(&pending.callback, &pending.state, &pending.verifier);

    let (stop, stopped) = oneshot::channel();
    let earlier = service.current().replace(Login {
        id: pending.login_id.clone(),
        status: DesktopSignInStatus::Waiting,
        stop: Some(stop),
    });
    if let Some(stop) = earlier.and_then(|login| login.stop) {
        // Only one sign-in runs at a time.
        stop.send(()).ok();
    }
    let login_id = pending.login_id.clone();
    tokio::spawn(listen(state.clone(), listener, pending, stopped));

    if let Err(error) = service.window.open_in_browser(&github) {
        tracing::error!(error, "Signing in can't open the browser");
        service.stop(&login_id);
        service.end(&login_id, failed(Failure::NoBrowser));
        return refused(Failure::NoBrowser);
    }
    Json(DesktopSignInStarted { login_id }).into_response()
}

/// What only the app knows about a sign-in that runs.
struct Pending {
    login_id: String,
    state: String,
    verifier: String,
    /// The address on `127.0.0.1` that GitHub sends the browser back to.
    callback: String,
}

/// Listens for the browser until it comes back, the time is up, or another sign-in starts.
async fn listen(
    state: DesktopState,
    listener: TcpListener,
    pending: Pending,
    stopped: oneshot::Receiver<()>,
) {
    let service = state.service.clone();
    let login_id = pending.login_id.clone();
    let (done, finished) = oneshot::channel();
    let returned = ReturnState {
        state,
        pending: Arc::new(pending),
        done: Arc::new(Mutex::new(Some(done))),
    };
    let app = Router::new()
        .route(CALLBACK_PATH, get(returned_from_github))
        .with_state(returned);
    let time_limit = service.time_limit;
    let timed_out = Arc::new(Mutex::new(false));
    let timed_out_too = timed_out.clone();
    let ended = async move {
        tokio::select! {
            _ = finished => {}
            _ = stopped => {}
            () = tokio::time::sleep(time_limit) => {
                *timed_out_too.lock().unwrap_or_else(PoisonError::into_inner) = true;
            }
        }
    };
    if let Err(error) = axum::serve(listener, app)
        .with_graceful_shutdown(ended)
        .await
    {
        tracing::error!(%error, "Signing in stopped listening early");
    }
    if *timed_out.lock().unwrap_or_else(PoisonError::into_inner) {
        tracing::warn!("Signing in timed out, because GitHub didn't send the browser back in time");
        service.end(&login_id, failed(Failure::Expired));
    }
}

#[derive(Clone)]
struct ReturnState {
    state: DesktopState,
    pending: Arc<Pending>,
    /// Stops listening once the browser has its page.
    done: Arc<Mutex<Option<oneshot::Sender<()>>>>,
}

#[derive(Deserialize)]
struct CallbackQuery {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

/// `GET /api/auth/callback/github` on the port: finishes signing in in the browser.
async fn returned_from_github(
    State(returned): State<ReturnState>,
    Query(query): Query<CallbackQuery>,
) -> Response {
    let ReturnState {
        state,
        pending,
        done,
    } = returned;
    let service = &state.service;
    let status = match sign_in(&state, &pending, &query).await {
        Ok(code) => DesktopSignInStatus::Ready { code },
        Err(failure) => failed(failure),
    };
    let signed_in = matches!(status, DesktopSignInStatus::Ready { .. });
    service.end(&pending.login_id, status);
    if let Some(done) = done.lock().unwrap_or_else(PoisonError::into_inner).take() {
        done.send(()).ok();
    }
    service.window.bring_to_front();
    page(signed_in)
}

/// Signs the account in, and returns the one-time code for the UI.
async fn sign_in(
    state: &DesktopState,
    pending: &Pending,
    query: &CallbackQuery,
) -> Result<String, Failure> {
    let github = state.service.github.as_ref().ok_or(Failure::NoGitHubApp)?;
    let same_state = query
        .state
        .as_deref()
        .is_some_and(|given| same_text(given, &pending.state));
    if !same_state {
        tracing::warn!("Refused a sign-in that came back with another state");
        return Err(Failure::WrongState);
    }
    if let Some(error) = &query.error {
        tracing::info!(error, "The user didn't authorise RepoVault at GitHub");
        return Err(Failure::Declined);
    }
    let Some(code) = query.code.as_deref().filter(|code| !code.is_empty()) else {
        return Err(Failure::GitHub);
    };
    let (token, user) = github
        .sign_in(code, &pending.verifier, &pending.callback)
        .await
        .map_err(|error| {
            tracing::warn!(error, "GitHub sign-in failed");
            Failure::GitHub
        })?;
    let issued = async {
        let Some(user_id) = state
            .database
            .sign_in_owner(&user, &token.access_token, &token.scope)
            .await?
        else {
            return Ok(None);
        };
        let code = state
            .database
            .issue_sign_in_code(&pending.login_id, &user_id)
            .await?;
        Ok::<_, repovault_core::Error>(Some(code.expose().to_owned()))
    };
    match issued.await {
        Ok(Some(code)) => Ok(code),
        Ok(None) => {
            tracing::warn!(
                login = user.login,
                id = user.id,
                "Refused a sign-in by an account that doesn't own the app"
            );
            match state.database.pending_import().await {
                Ok(Some(_)) => Err(Failure::NotImportedAccount),
                _ => Err(Failure::NotOwner),
            }
        }
        Err(error) => {
            tracing::error!(%error, "Signing in failed");
            Err(Failure::Server)
        }
    }
}

/// The page the browser shows at the end. It has no script and loads nothing.
fn page(signed_in: bool) -> Response {
    let (title, text) = if signed_in {
        (
            "Signed in to RepoVault",
            "You're signed in. You can close this tab and go back to RepoVault.",
        )
    } else {
        (
            "RepoVault couldn't sign you in",
            "Signing in didn't work. You can close this tab, and RepoVault explains why.",
        )
    };
    let body = format!(
        "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>{title}</title>\
         <body style=\"font-family: system-ui, sans-serif; margin: 4rem; text-align: center\">\
         <h1>{title}</h1><p>{text}</p></body></html>"
    );
    (
        [
            (header::CACHE_CONTROL, HeaderValue::from_static("no-store")),
            (
                header::CONTENT_SECURITY_POLICY,
                HeaderValue::from_static("default-src 'none'; style-src 'unsafe-inline'"),
            ),
            (
                header::X_CONTENT_TYPE_OPTIONS,
                HeaderValue::from_static("nosniff"),
            ),
            (
                header::REFERRER_POLICY,
                HeaderValue::from_static("no-referrer"),
            ),
        ],
        Html(body),
    )
        .into_response()
}

/// `GET /api/auth/desktop/status/{loginId}`: whether the sign-in is still waiting for
/// GitHub, has its one-time code, or failed.
pub(crate) async fn status(
    State(state): State<DesktopState>,
    Path(login_id): Path<String>,
) -> Response {
    let current = state.service.current();
    match current.as_ref().filter(|login| login.id == login_id) {
        Some(login) => (
            [(header::CACHE_CONTROL, "no-store")],
            Json(login.status.clone()),
        )
            .into_response(),
        None => not_found(),
    }
}

/// `POST /api/auth/desktop/complete`: exchanges the one-time code for the session cookie.
pub(crate) async fn complete(
    State(state): State<DesktopState>,
    body: Result<Json<DesktopSignInCompletion>, JsonRejection>,
) -> Response {
    let Ok(Json(body)) = body else {
        return error(StatusCode::BAD_REQUEST, "Bad request");
    };
    match state
        .database
        .start_session_with_code(&body.login_id, &body.code)
        .await
    {
        Ok(Some((session, expires))) => (
            StatusCode::NO_CONTENT,
            [(
                header::SET_COOKIE,
                state.cookies.set(session.expose(), expires),
            )],
        )
            .into_response(),
        Ok(None) => {
            tracing::warn!("Refused a sign-in code that is wrong, expired or used");
            error(StatusCode::BAD_REQUEST, "sign_in_code_invalid")
        }
        Err(error) => server_error(&error),
    }
}

/// `GET /api/auth/desktop/import`: whether the sign-in page offers the import, and the
/// import that waits for its GitHub account.
pub(crate) async fn import_status(State(state): State<DesktopState>) -> Response {
    let status = async {
        let offered = !state.database.has_owner().await?;
        let imported = state.database.pending_import().await?;
        Ok::<_, repovault_core::Error>(DesktopImportStatus {
            offered,
            imported: imported.map(|vault| ImportedVault { name: vault.name }),
        })
    };
    match status.await {
        Ok(status) => ([(header::CACHE_CONTROL, "no-store")], Json(status)).into_response(),
        Err(error) => server_error(&error),
    }
}

/// `POST /api/auth/desktop/import/discard`: deletes an imported database whose GitHub
/// account hasn't signed in, so that the app starts fresh.
pub(crate) async fn discard_import(State(state): State<DesktopState>) -> Response {
    match state.database.discard_import().await {
        Ok(true) => StatusCode::NO_CONTENT.into_response(),
        Ok(false) => error(StatusCode::CONFLICT, "no_import"),
        Err(error) => server_error(&error),
    }
}

fn refused(failure: Failure) -> Response {
    error(StatusCode::SERVICE_UNAVAILABLE, failure.code())
}

fn not_found() -> Response {
    error(StatusCode::NOT_FOUND, "Not found")
}

fn error(status: StatusCode, message: &str) -> Response {
    let body = ErrorBody {
        error: message.to_owned(),
    };
    (status, Json(body)).into_response()
}
