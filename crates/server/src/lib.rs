//! The HTTP API and the UI. The web server and the desktop app both use this [`router`].

pub mod api;
mod health;
mod security;
mod ui;

use axum::{
    Json, Router,
    http::StatusCode,
    middleware::{from_fn, map_response},
    routing::{any, get},
};
use repovault_core::Database;

pub use security::{Build, DESKTOP_HOST};
pub use ui::{MissingPage, Ui};

/// Serves the API and the UI.
pub fn router(database: Database, ui: Ui, build: Build) -> Router {
    let router = Router::new()
        .route("/healthz", get(health::healthz))
        .route("/api", any(unknown_api))
        .route("/api/", any(unknown_api))
        .route("/api/{*path}", any(unknown_api))
        .with_state(database)
        .merge(ui.routes());
    let router = match build {
        Build::Web => router,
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
