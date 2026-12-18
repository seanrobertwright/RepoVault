//! The HTTP API and the UI. The web server and the desktop app both use this [`router`].

pub mod api;
mod cookies;
mod health;
mod instance;
mod reply;
mod security;
mod sign_in;
mod ui;

use std::sync::Arc;

use axum::{
    Json, Router,
    http::StatusCode,
    middleware::{from_fn, from_fn_with_state, map_response},
    routing::{any, get, post},
};
use repovault_core::{Database, Editors};

pub use instance::{
    ALLOWLIST_VARIABLE, Environment, Instance, check as check_instance_setting,
    variable as instance_variable,
};
pub use security::{Build, DESKTOP_HOST};
pub use sign_in::{CALLBACK_PATH, GitHubSignIn, SESSION_COOKIE, STATE_COOKIE, SignIn};
pub use ui::{MissingPage, Ui};

/// Serves the API and the UI. The web server gives `sign_in` and `instance`, which the
/// desktop app doesn't have yet (#77).
pub fn router(
    database: Database,
    ui: Ui,
    build: Build,
    sign_in: Option<SignIn>,
    instance: Option<Instance>,
) -> Router {
    let mut router = Router::new()
        .route("/healthz", get(health::healthz))
        .route("/api", any(unknown_api))
        .route("/api/", any(unknown_api))
        .route("/api/{*path}", any(unknown_api))
        .with_state(database.clone());
    let mut origin = None;
    if let Some(instance) = instance {
        let state = instance::InstanceState {
            database: database.clone(),
            instance: Arc::new(instance),
            editors: match build {
                Build::Web => Editors::OnlyAllowedPerson,
                Build::Desktop => Editors::Owner,
            },
        };
        router = router.merge(
            Router::new()
                .route(
                    "/api/settings/instance",
                    get(instance::read).patch(instance::change),
                )
                .with_state(state),
        );
    }
    if let Some(sign_in) = sign_in {
        origin = Some(Arc::<str>::from(sign_in.origin()));
        let state = sign_in::AuthState {
            database,
            service: Arc::new(sign_in),
        };
        router = router.merge(
            Router::new()
                .route("/api/auth/signin/github", get(sign_in::start))
                .route(CALLBACK_PATH, get(sign_in::callback))
                .route("/api/auth/session", get(sign_in::session))
                .route("/api/auth/signout", post(sign_in::sign_out))
                .with_state(state),
        );
    }
    let router = router.merge(ui.routes());
    let router = match build {
        Build::Web => match origin {
            Some(origin) => router.layer(from_fn_with_state(origin, security::refuse_forgery)),
            None => router,
        },
        Build::Desktop => router
            .route("/api/auth/session", get(no_session))
            .layer(from_fn(security::refuse_other_hosts)),
    };
    router.layer(map_response(security::add_headers(build)))
}

/// The desktop app has no sign-in yet (#77), so nobody has a session. The UI shows its
/// sign-in page when it gets this answer, and an error page when it gets none.
async fn no_session() -> Json<()> {
    Json(())
}

async fn unknown_api() -> (StatusCode, Json<api::ErrorBody>) {
    let body = api::ErrorBody {
        error: "Not found".to_owned(),
    };
    (StatusCode::NOT_FOUND, Json(body))
}
