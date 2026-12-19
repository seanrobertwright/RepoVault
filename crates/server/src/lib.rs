//! The HTTP API and the UI. The web server and the desktop app both use this [`router`].

mod actions;
mod ai;
pub mod api;
mod chat;
mod code;
mod collections;
mod comparisons;
mod cookies;
mod desktop_sign_in;
mod failure;
mod github;
mod github_handler;
mod graph;
mod health;
mod imports;
mod insights;
mod instance;
mod issues;
mod manage;
mod notification_setting;
mod notifications;
mod people;
mod projects;
mod pulls;
mod recommendations;
mod reports;
mod saved_repos;
mod security;
mod serve;
mod sign_in;
mod sync;
mod tags;
mod trending;
mod ui;
mod user_settings;
mod vault;

use std::sync::Arc;

use axum::{
    Json, Router,
    http::StatusCode,
    middleware::{from_fn, from_fn_with_state, map_response},
    routing::{any, get, patch, post, put},
};
use repovault_core::{Ai, Database, Editors, github::GitHub, security::Scans};

pub use chat::{Refusal, ScoutReplies};
pub use desktop_sign_in::{DesktopSignIn, DesktopWindow, TIME_LIMIT};
pub use github::GitHubCredentials;
pub use instance::{
    ALLOWLIST_VARIABLE, Environment, Instance, check as check_instance_setting,
    variable as instance_variable,
};
pub use security::{Build, DESKTOP_HOST, DESKTOP_ORIGIN};
pub use serve::{GRACE_PERIOD, serve};
pub use sign_in::{CALLBACK_PATH, GitHubSignIn, SESSION_COOKIE, STATE_COOKIE, SignIn};
pub use ui::{MissingPage, Ui};

/// How people sign in: on the web with GitHub's redirect, and in the desktop app through
/// the system browser.
pub enum SignInFlow {
    Web(SignIn),
    Desktop(DesktopSignIn),
}

impl From<SignIn> for SignInFlow {
    fn from(sign_in: SignIn) -> Self {
        Self::Web(sign_in)
    }
}

impl From<DesktopSignIn> for SignInFlow {
    fn from(sign_in: DesktopSignIn) -> Self {
        Self::Desktop(sign_in)
    }
}

/// Serves the API and the UI. Without `sign_in`, nobody can sign in. `instance` serves the
/// Settings → Instance page, which only the web server has so far. `github` asks GitHub for
/// the signed-in user, and `scans` runs their security scans.
#[expect(
    clippy::too_many_arguments,
    reason = "each part is a different type, so the compiler catches a swapped argument"
)]
pub fn router(
    database: Database,
    ai: Ai,
    ui: Ui,
    build: Build,
    sign_in: Option<SignInFlow>,
    instance: Option<Instance>,
    github: GitHub,
    scans: Scans,
) -> Router {
    let github = Arc::new(github);
    // Only the desktop app sends Windows notifications.
    let notifications_database = database.clone();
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
        .route("/api/pages/viewer/graph", get(graph::page))
        .route("/api/sync/repo/{owner}/{name}/graph", get(graph::of_repo))
        .route(
            "/api/settings/sync",
            get(user_settings::get).put(user_settings::change),
        )
        .route(
            "/api/tags",
            get(tags::list).post(tags::create).delete(tags::delete),
        )
        .route(
            "/api/repos/{id}/tags",
            post(tags::add_to_repo).delete(tags::remove_from_repo),
        )
        .route("/api/projects", get(projects::list).post(projects::create))
        .route(
            "/api/projects/{id}",
            get(projects::detail)
                .patch(projects::update)
                .delete(projects::delete),
        )
        .route("/api/projects/{id}/export", get(projects::export))
        .route("/api/projects/{id}/repos/reorder", patch(projects::reorder))
        .route(
            "/api/projects/{id}/repos/{repo_id}",
            patch(projects::update_repo),
        )
        .route("/api/pages/projects", get(projects::list_page))
        .route("/api/pages/projects/{id}", get(projects::detail_page))
        .route(
            "/api/compare",
            get(comparisons::list).post(comparisons::create),
        )
        .route(
            "/api/compare/{id}",
            get(comparisons::detail).delete(comparisons::delete),
        )
        .route("/api/pages/compare", get(comparisons::page))
        .route("/api/repos", get(saved_repos::list))
        .route("/api/repos/{id}/notes", patch(saved_repos::set_notes))
        .route("/api/pages/repos", get(saved_repos::list_page))
        .route("/api/pages/repos/{id}", get(saved_repos::detail_page))
        .route("/api/pages/dashboard", get(saved_repos::dashboard_page))
        .route(
            "/api/feedback",
            post(recommendations::give_feedback).delete(recommendations::remove_feedback),
        )
        .route(
            "/api/dismissed",
            post(recommendations::dismiss).delete(recommendations::undismiss),
        )
        .with_state(database.clone())
        .merge(
            Router::new()
                .route(
                    "/api/security/reports",
                    get(reports::list).post(reports::create),
                )
                .route(
                    "/api/security/reports/{id}",
                    get(reports::detail).delete(reports::delete),
                )
                .route("/api/security/reports/{id}/status", get(reports::status))
                .route(
                    "/api/security/reports/{id}/export",
                    get(reports::export_report),
                )
                .route(
                    "/api/security/reports/{id}/findings/{index}",
                    patch(reports::review_finding),
                )
                .route(
                    "/api/security/reports/{id}/sign-off",
                    post(reports::sign_off),
                )
                .route(
                    "/api/security/scan-local-skills",
                    post(reports::scan_local_skills),
                )
                .with_state(reports::ReportsState {
                    database: database.clone(),
                    scans,
                }),
        )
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
                .route("/api/github/issues", get(issues::list))
                .route("/api/github/issues/create", post(issues::create))
                .route(
                    "/api/github/issues/{number}",
                    get(issues::detail).patch(issues::update),
                )
                .route(
                    "/api/github/issues/{number}/comments",
                    get(issues::comments).post(issues::add_comment),
                )
                .route("/api/github/labels", get(issues::labels))
                .route("/api/github/milestones", get(issues::milestones))
                .route("/api/github/notifications", get(notifications::list))
                .route(
                    "/api/github/notifications/unread-count",
                    get(notifications::unread_count),
                )
                .route(
                    "/api/github/notifications/{thread_id}/read",
                    patch(notifications::mark_read),
                )
                .route(
                    "/api/github/notifications/read-all",
                    put(notifications::mark_all_read),
                )
                .route(
                    "/api/user-vault",
                    get(people::saved).post(people::save).delete(people::forget),
                )
                .route("/api/github/users", get(people::users))
                .route("/api/github/users/followers", get(people::followers))
                .route("/api/github/analytics", get(insights::analytics))
                .route("/api/github/security", get(insights::security))
                .route("/api/github/projects", get(insights::projects))
                .route(
                    "/api/github/users/{login}/contributions",
                    get(people::contributions),
                )
                .route("/api/github/actions/workflows", get(actions::workflows))
                .route("/api/github/actions/runs", get(actions::runs))
                .route(
                    "/api/github/actions/runs/{run_id}",
                    get(actions::run).post(actions::change_run),
                )
                .route(
                    "/api/github/actions/runs/{run_id}/jobs",
                    get(actions::run_jobs),
                )
                .route(
                    "/api/github/actions/runs/{run_id}/artifacts",
                    get(actions::run_artifacts),
                )
                .route(
                    "/api/github/actions/jobs/{job_id}/logs",
                    get(actions::job_log),
                )
                .route(
                    "/api/github/actions/artifacts/{artifact_id}",
                    get(actions::artifact),
                )
                .route("/api/github/actions/dispatch", post(actions::dispatch))
                .route(
                    "/api/github/actions/environments",
                    get(actions::environments),
                )
                .route("/api/github/actions/runners", get(actions::runners))
                .route(
                    "/api/github/actions/secrets",
                    get(actions::secrets)
                        .put(actions::save_secret)
                        .delete(actions::delete_secret),
                )
                .route(
                    "/api/github/actions/variables",
                    get(actions::variables)
                        .post(actions::create_variable)
                        .patch(actions::update_variable)
                        .delete(actions::delete_variable),
                )
                .route(
                    "/api/github/repos/settings",
                    get(manage::settings)
                        .patch(manage::change_settings)
                        .delete(manage::delete_repo),
                )
                .route(
                    "/api/github/repos/collaborators",
                    get(manage::collaborators)
                        .put(manage::add_collaborator)
                        .delete(manage::remove_collaborator),
                )
                .route(
                    "/api/github/repos/branch-protection",
                    get(manage::branch_protection)
                        .put(manage::protect_branch)
                        .delete(manage::unprotect_branch),
                )
                .route("/api/github/repos/branches", post(manage::create_branch))
                .route(
                    "/api/github/repos/contents",
                    put(manage::save_file).delete(manage::delete_file),
                )
                .route("/api/github/fork", post(manage::fork))
                .route("/api/github/sync-fork", post(manage::sync_fork))
                .route(
                    "/api/github/star",
                    get(manage::is_starred)
                        .put(manage::star)
                        .delete(manage::unstar),
                )
                .route(
                    "/api/projects/{id}/repos",
                    post(projects::add_repos).delete(projects::remove_repo),
                )
                .route("/api/repos/{id}/readme", get(saved_repos::readme))
                .route("/api/repos/{id}/contents", get(saved_repos::contents))
                .route("/api/repos/{id}/github-info", get(saved_repos::github_info))
                .route("/api/repos/{id}/thumbnail", get(saved_repos::thumbnail))
                .route("/api/chat/save-repo", post(saved_repos::save_suggestion))
                .route("/api/import/stars", post(imports::stars))
                .route("/api/import/owned", post(imports::owned))
                .route("/api/import/forks", post(imports::forks))
                .route("/api/import/releases", post(imports::releases))
                .route("/api/import/following", post(imports::following))
                .route("/api/repos/import-single", post(imports::single))
                .route("/api/github/pulls", get(pulls::list))
                .route("/api/github/pulls/create", post(pulls::create))
                .route("/api/github/pulls/{number}", get(pulls::detail))
                .route("/api/github/pulls/{number}/files", get(pulls::files))
                .route("/api/github/pulls/{number}/comments", get(pulls::comments))
                .route(
                    "/api/github/pulls/{number}/comments/reply",
                    post(pulls::reply),
                )
                .route("/api/github/pulls/{number}/reviews", get(pulls::reviews))
                .route(
                    "/api/github/pulls/{number}/reviews/comments",
                    post(pulls::create_review_comment),
                )
                .route(
                    "/api/github/pulls/{number}/reviews/submit",
                    post(pulls::submit_review),
                )
                .route("/api/github/pulls/{number}/merge", put(pulls::merge))
                .route("/api/github/pulls/{number}/state", patch(pulls::set_state))
                .route(
                    "/api/pages/viewer/new-pull-request",
                    get(pulls::new_pull_request_page),
                )
                .with_state(github_handler::CodeState {
                    database: database.clone(),
                    github: github.clone(),
                }),
        )
        .merge(
            Router::new()
                .route("/api/sync/repo/{owner}/{name}", post(sync::start))
                .route("/api/sync/repo/{owner}/{name}/status", get(sync::status))
                .route("/api/classify/repo/{owner}/{name}", post(sync::classify))
                .with_state(sync::RepoWorkState {
                    code: github_handler::CodeState {
                        database: database.clone(),
                        github: github.clone(),
                    },
                    ai: ai.clone(),
                }),
        )
        .merge(
            Router::new()
                .route("/api/chat", get(chat::list).post(chat::create))
                .route(
                    "/api/chat/{id}",
                    get(chat::detail).patch(chat::rename).delete(chat::delete),
                )
                .route("/api/chat/{id}/messages/stream", post(chat::stream))
                .route("/api/pages/scout", get(chat::page))
                .with_state(ScoutReplies::new(
                    database.clone(),
                    ai.clone(),
                    github.clone(),
                )),
        )
        .merge(
            Router::new()
                .route("/api/trending", get(trending::trending))
                .with_state(trending::TrendingState {
                    code: github_handler::CodeState {
                        database: database.clone(),
                        github,
                    },
                    ai: ai.clone(),
                    cache: Arc::default(),
                }),
        )
        .merge(
            Router::new()
                .route("/api/settings/ai", get(ai::settings).put(ai::save))
                .route("/api/settings/ai/usage", get(ai::usage))
                .route("/api/ai/spend", get(ai::spend))
                .route("/api/ai/chat", post(ai::chat))
                .route("/api/ai/search", post(ai::search))
                .route("/api/ai/cli-status", get(ai::cli_status))
                .with_state(ai::AiState {
                    database: database.clone(),
                    ai,
                }),
        );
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
    let mut origin = match build {
        Build::Web => None,
        Build::Desktop => Some(Arc::<str>::from(DESKTOP_ORIGIN)),
    };
    match sign_in {
        Some(SignInFlow::Web(sign_in)) => {
            origin = Some(Arc::<str>::from(sign_in.origin()));
            let sessions = sign_in::Sessions {
                database: database.clone(),
                cookies: sign_in.session_cookies(),
            };
            let state = sign_in::AuthState {
                database,
                service: Arc::new(sign_in),
            };
            router = router
                .merge(
                    Router::new()
                        .route("/api/auth/signin/github", get(sign_in::start))
                        .route(CALLBACK_PATH, get(sign_in::callback))
                        .with_state(state),
                )
                .merge(session_routes(sessions));
        }
        Some(SignInFlow::Desktop(sign_in)) => {
            // The window's address is `http://app.localhost`, which browsers count as
            // secure.
            let cookies = sign_in::SessionCookies::new(true);
            let sessions = sign_in::Sessions {
                database: database.clone(),
                cookies: cookies.clone(),
            };
            let state = desktop_sign_in::DesktopState {
                database,
                service: Arc::new(sign_in),
                cookies,
            };
            router = router
                .merge(
                    Router::new()
                        .route("/api/auth/desktop/start", post(desktop_sign_in::start))
                        .route(
                            "/api/auth/desktop/status/{login_id}",
                            get(desktop_sign_in::status),
                        )
                        .route(
                            "/api/auth/desktop/complete",
                            post(desktop_sign_in::complete),
                        )
                        .route(
                            "/api/auth/desktop/import",
                            get(desktop_sign_in::import_status),
                        )
                        .route(
                            "/api/auth/desktop/import/discard",
                            post(desktop_sign_in::discard_import),
                        )
                        .with_state(state),
                )
                .merge(session_routes(sessions));
        }
        None => {}
    }
    if build == Build::Desktop {
        router = router.merge(
            Router::new()
                .route(
                    "/api/settings/notifications",
                    get(notification_setting::get).put(notification_setting::change),
                )
                .with_state(notifications_database),
        );
    }
    let mut router = router.merge(ui.routes());
    if let Some(origin) = origin {
        router = router.layer(from_fn_with_state(origin, security::refuse_forgery));
    }
    if build == Build::Desktop {
        router = router.layer(from_fn(security::refuse_other_hosts));
    }
    router.layer(map_response(security::add_headers(build)))
}

fn session_routes(sessions: sign_in::Sessions) -> Router {
    Router::new()
        .route("/api/auth/session", get(sign_in::session))
        .route("/api/auth/signout", post(sign_in::sign_out))
        .with_state(sessions)
}

async fn unknown_api() -> (StatusCode, Json<api::ErrorBody>) {
    let body = api::ErrorBody {
        error: "Not found".to_owned(),
    };
    (StatusCode::NOT_FOUND, Json(body))
}
