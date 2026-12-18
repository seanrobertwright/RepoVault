//! The HTTP API and the UI. The web server and the desktop app both use this [`router`].

pub mod api;
mod code;
mod collections;
mod cookies;
mod health;
mod security;
mod sign_in;
mod tags;
mod ui;
mod vault;

use std::sync::Arc;

use axum::{
    Json, Router,
    http::StatusCode,
    middleware::{from_fn, from_fn_with_state, map_response},
    routing::{any, get, post},
};
use repovault_core::{Database, github::GitHub};

pub use security::{Build, DESKTOP_HOST};
pub use sign_in::{CALLBACK_PATH, GitHubSignIn, SESSION_COOKIE, STATE_COOKIE, SignIn};
pub use ui::{MissingPage, Ui};

/// Serves the API and the UI. The web server gives `sign_in`, which the desktop app
/// doesn't have yet (#77). `github` asks GitHub for the signed-in user.
pub fn router(
    database: Database,
    ui: Ui,
    build: Build,
    sign_in: Option<SignIn>,
    github: GitHub,
) -> Router {
    let mut router = Router::new()
        .route("/healthz", get(health::healthz))
        .route("/api", any(unknown_api))
        .route("/api/", any(unknown_api))
        .route("/api/{*path}", any(unknown_api))
        .route(
            "/api/collections",
            get(collections::list)
                .post(collections::create)
                .delete(collections::delete_by_query),
        )
        .route(
            "/api/collections/{id}",
            get(collections::detail)
                .patch(collections::update)
                .delete(collections::delete),
        )
        .route(
            "/api/collections/{id}/repos",
            post(collections::add_repo).delete(collections::remove_repo),
        )
        .route(
            "/api/repos/{id}/collections",
            get(collections::of_repo)
                .post(collections::add_to_repo)
                .delete(collections::remove_from_repo),
        )
        .route("/api/pages/collections", get(collections::list_page))
        .route("/api/pages/collections/{id}", get(collections::detail_page))
        .route(
            "/api/tags",
            get(tags::list).post(tags::create).delete(tags::delete),
        )
        .route(
            "/api/repos/{id}/tags",
            post(tags::add_to_repo).delete(tags::remove_from_repo),
        )
        .with_state(database.clone())
        .merge(
            Router::new()
                .route("/api/github/repo", get(code::repo))
                .route("/api/github/tree", get(code::tree))
                .route("/api/github/blob", get(code::blob))
                .route("/api/github/content", get(code::content))
                .route("/api/github/branches", get(code::branches))
                .route("/api/github/commits", get(code::commits))
                .route("/api/github/commits/{sha}", get(code::commit))
                .route("/api/github/checks", get(code::checks))
                .route("/api/github/stats", get(code::stats))
                .route("/api/github/wiki", get(code::wiki))
                .route("/api/github/status", get(code::status))
                .route("/api/search", get(code::search))
                .route("/api/pages/viewer/overview", get(code::overview_page))
                .route("/api/pages/viewer/file", get(code::file_page))
                .route("/api/pages/viewer/branches", get(code::branches_page))
                .route("/api/pages/viewer/commits", get(code::commits_page))
                .with_state(code::CodeState {
                    database: database.clone(),
                    github: Arc::new(github),
                }),
        );
    let mut origin = None;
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
