//! The HTTP API and the UI. The web server uses this [`router`], and the desktop app (#76)
//! will too.

pub mod api;
mod health;
mod security;
mod ui;

use axum::{
    Json, Router,
    http::StatusCode,
    middleware::map_response,
    routing::{any, get},
};
use repovault_core::Database;

pub use security::Build;
pub use ui::{MissingPage, Ui};

/// Serves the API and the UI.
pub fn router(database: Database, ui: Ui, build: Build) -> Router {
    Router::new()
        .route("/healthz", get(health::healthz))
        .route("/api", any(unknown_api))
        .route("/api/", any(unknown_api))
        .route("/api/{*path}", any(unknown_api))
        .with_state(database)
        .merge(ui.routes())
        .layer(map_response(security::add_headers(build)))
}

async fn unknown_api() -> (StatusCode, Json<api::ErrorBody>) {
    let body = api::ErrorBody {
        error: "Not found".to_owned(),
    };
    (StatusCode::NOT_FOUND, Json(body))
}
