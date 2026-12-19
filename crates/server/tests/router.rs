//! The HTTP API and the UI, as a browser sees them.

use std::fs;

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Method, Request, StatusCode, header::HeaderMap},
};
use repovault_core::{Ai, AiConfig, DataDir, Database, FieldKey, MasterKey, github::GitHub};
use repovault_server::{Build, Environment, GitHubCredentials, GitHubSignIn, Instance, SignIn, Ui};
use tempfile::TempDir;
use tower::ServiceExt;

const PAGE: &str = "<!doctype html><title>RepoVault</title>";

struct App {
    router: Router,
    database: Database,
    _folder: TempDir,
}

/// Where the web server's pages are.
const ORIGIN: &str = "http://localhost:6809";

/// Where the desktop app's requests come from.
const DESKTOP: &str = "app://localhost";

/// A web server with its own database and a small built UI.
async fn app() -> App {
    app_for(Build::Web).await
}

async fn app_for(build: Build) -> App {
    let folder = tempfile::tempdir().unwrap();
    let ui = folder.path().join("ui");
    fs::create_dir_all(ui.join("assets")).unwrap();
    fs::write(ui.join("index.html"), PAGE).unwrap();
    fs::write(ui.join("assets/index-D5sbSF7L.js"), "start()").unwrap();
    fs::write(ui.join("logo.svg"), "<svg/>").unwrap();
    fs::write(folder.path().join("secret.txt"), "secret").unwrap();

    let database = Database::open(
        DataDir::open(&folder.path().join("data")).unwrap(),
        repovault_core::FieldKey::new(&repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap()),
    )
    .await
    .unwrap();
    let master_key = MasterKey::generate();
    let instance = (build == Build::Web).then(|| Instance {
        field_key: FieldKey::new(&master_key),
        environment: Environment::default(),
        empty_allowlist_allowed: true,
    });
    let sign_in = (build == Build::Web).then(|| {
        SignIn::new(
            GitHubSignIn {
                github: GitHubCredentials {
                    client_id: "client-id".to_owned(),
                    client_secret: "client-password".to_owned().into(),
                    upstream: None,
                },
                public_url: ORIGIN.parse().unwrap(),
            },
            &master_key,
        )
    });
    App {
        router: repovault_server::router(
            database.clone(),
            Ai::new(
                database.clone(),
                FieldKey::new(&MasterKey::generate()),
                AiConfig::default(),
            ),
            Ui::open(&ui).unwrap(),
            build,
            sign_in.map(Into::into),
            instance,
            GitHub::new(None),
            repovault_core::security::Scans::start(database.clone(), GitHub::new(None))
                .await
                .unwrap(),
        ),
        database,
        _folder: folder,
    }
}

impl App {
    async fn send(&self, method: Method, path: &str) -> (StatusCode, HeaderMap, String) {
        self.send_with(method, path, &[]).await
    }

    async fn send_with(
        &self,
        method: Method,
        path: &str,
        headers: &[(&str, &str)],
    ) -> (StatusCode, HeaderMap, String) {
        let mut request = Request::builder().method(method).uri(path);
        for (name, value) in headers {
            request = request.header(*name, *value);
        }
        let request = request.body(Body::empty()).unwrap();
        let response = self.router.clone().oneshot(request).await.unwrap();
        let (parts, body) = response.into_parts();
        let body = to_bytes(body, usize::MAX).await.unwrap();
        (
            parts.status,
            parts.headers,
            String::from_utf8(body.to_vec()).unwrap(),
        )
    }

    async fn get(&self, path: &str) -> (StatusCode, HeaderMap, String) {
        self.send(Method::GET, path).await
    }
}

#[tokio::test]
async fn healthz_returns_only_a_status() {
    let (status, _, body) = app().await.get("/healthz").await;
    assert_eq!(
        (status, body.as_str()),
        (StatusCode::OK, r#"{"status":"ok"}"#)
    );
}

#[tokio::test]
async fn healthz_fails_when_the_database_does_not_answer() {
    let app = app().await;
    app.database.close().await;
    let (status, _, body) = app.get("/healthz").await;
    assert_eq!(
        (status, body.as_str()),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            r#"{"status":"unavailable"}"#
        )
    );
}

#[tokio::test]
async fn addresses_the_server_does_not_know_get_the_page() {
    let app = app().await;
    for path in [
        "/",
        "/index.html",
        "/repos?sort=stars",
        "/rust-lang/rust/blob/main/README.md",
        "/assets",
        "/assets/",
        "/assets/gone-Bmlpm47e.js",
        "/apis",
        "/healthz/more",
        "/../secret.txt",
        "/%2e%2e/secret.txt",
        "/..%5csecret.txt",
    ] {
        let (status, headers, body) = app.get(path).await;
        assert_eq!((status, body.as_str()), (StatusCode::OK, PAGE), "{path}");
        assert_eq!(
            headers["content-type"], "text/html; charset=utf-8",
            "{path}"
        );
        assert_eq!(headers["cache-control"], "no-store", "{path}");
    }
}

#[tokio::test]
async fn files_with_a_hash_in_their_name_are_cached_for_a_year() {
    let (status, headers, body) = app().await.get("/assets/index-D5sbSF7L.js").await;
    assert_eq!((status, body.as_str()), (StatusCode::OK, "start()"));
    assert_eq!(headers["content-type"], "text/javascript");
    assert_eq!(
        headers["cache-control"],
        "public, max-age=31536000, immutable"
    );
}

#[tokio::test]
async fn other_files_are_checked_before_they_are_reused() {
    let (status, headers, body) = app().await.get("/logo.svg").await;
    assert_eq!((status, body.as_str()), (StatusCode::OK, "<svg/>"));
    assert_eq!(headers["content-type"], "image/svg+xml");
    assert_eq!(headers["cache-control"], "no-cache");
}

#[tokio::test]
async fn unknown_api_addresses_are_not_found() {
    let app = app().await;
    for (method, path) in [
        (Method::GET, "/api"),
        (Method::GET, "/api/"),
        (Method::GET, "/api/unknown"),
        (Method::POST, "/api/unknown/deeper"),
    ] {
        let (status, headers, body) = app.send_with(method, path, &[("origin", ORIGIN)]).await;
        assert_eq!(
            (status, body.as_str()),
            (StatusCode::NOT_FOUND, r#"{"error":"Not found"}"#),
            "{path}"
        );
        assert_eq!(headers["content-type"], "application/json", "{path}");
    }
}

#[tokio::test]
async fn every_response_has_the_security_headers() {
    let app = app().await;
    for path in ["/", "/assets/index-D5sbSF7L.js", "/api/unknown", "/healthz"] {
        let (_, headers, _) = app.get(path).await;
        assert_eq!(headers["x-content-type-options"], "nosniff", "{path}");
        assert_eq!(
            headers["referrer-policy"], "strict-origin-when-cross-origin",
            "{path}"
        );
        assert_eq!(headers["x-frame-options"], "DENY", "{path}");

        let policy = headers["content-security-policy"].to_str().unwrap();
        let rules: Vec<_> = policy.split("; ").collect();
        for rule in [
            "default-src 'self'",
            "connect-src 'self'",
            "img-src 'self' data: https:",
            "object-src 'none'",
            "frame-ancestors 'none'",
        ] {
            assert!(rules.contains(&rule), "{path}: {policy}");
        }
        let scripts = rules
            .iter()
            .find(|rule| rule.starts_with("script-src "))
            .unwrap();
        assert!(scripts.contains("'self'") && scripts.contains("'sha256-"));
        assert!(!scripts.contains("unsafe-inline") && !scripts.contains("http"));
    }
}

/// The UI's own server, and Next.js before, write the rules in the order of the file.
#[tokio::test]
async fn the_policy_has_its_rules_in_the_order_of_the_checked_in_file() {
    let (_, headers, _) = app().await.get("/healthz").await;
    let policy = headers["content-security-policy"].to_str().unwrap();
    let rules: Vec<_> = policy
        .split("; ")
        .map(|rule| rule.split(' ').next().unwrap())
        .collect();
    assert_eq!(
        rules,
        [
            "default-src",
            "script-src",
            "style-src",
            "img-src",
            "font-src",
            "connect-src",
            "frame-ancestors",
            "object-src",
            "base-uri"
        ]
    );
}

#[tokio::test]
async fn the_desktop_policy_only_adds_the_addresses_of_tauris_ipc() {
    let mut policies = Vec::new();
    for (build, address) in [(Build::Web, "/"), (Build::Desktop, "app://localhost/")] {
        let (_, headers, _) = app_for(build).await.get(address).await;
        assert_eq!(headers["x-content-type-options"], "nosniff");
        policies.push(
            headers["content-security-policy"]
                .to_str()
                .unwrap()
                .to_owned(),
        );
    }
    let with_ipc = "connect-src 'self' ipc: http://ipc.localhost";
    assert!(!policies[0].contains("ipc"), "{}", policies[0]);
    assert_eq!(
        policies[0].replace("connect-src 'self'", with_ipc),
        policies[1]
    );
}

#[tokio::test]
async fn the_desktop_app_answers_only_requests_for_its_own_host() {
    let app = app_for(Build::Desktop).await;
    let (status, _, body) = app.get(&format!("{DESKTOP}/")).await;
    assert_eq!((status, body.as_str()), (StatusCode::OK, PAGE));
    let (status, _, body) = app.get(&format!("{DESKTOP}/healthz")).await;
    assert_eq!(
        (status, body.as_str()),
        (StatusCode::OK, r#"{"status":"ok"}"#)
    );

    for address in [
        "app://example.com/",
        "app://example.com/healthz",
        "app://localhost.example.com/api/unknown",
        // No host at all.
        "/",
    ] {
        let (status, headers, body) = app.get(address).await;
        assert_eq!(
            (status, body.as_str()),
            (
                StatusCode::MISDIRECTED_REQUEST,
                r#"{"error":"This isn't an address of RepoVault"}"#
            ),
            "{address}"
        );
        assert_eq!(headers["x-content-type-options"], "nosniff", "{address}");
    }
}

#[tokio::test]
async fn a_change_needs_the_origin_of_repovaults_own_pages() {
    let app = app().await;
    for origin in [
        None,
        Some("null"),
        Some("http://localhost:6810"),
        Some("https://evil.example"),
    ] {
        let headers: Vec<_> = origin
            .map(|origin| ("origin", origin))
            .into_iter()
            .collect();
        for method in [Method::POST, Method::PUT, Method::PATCH, Method::DELETE] {
            let (status, _, body) = app
                .send_with(method.clone(), "/api/auth/signout", &headers)
                .await;
            assert_eq!(
                (status, body.as_str()),
                (StatusCode::FORBIDDEN, r#"{"error":"Forbidden"}"#),
                "{method} from {origin:?}"
            );
        }
    }
    let (status, _, _) = app
        .send_with(Method::POST, "/api/auth/signout", &[("origin", ORIGIN)])
        .await;
    assert_eq!(status, StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn the_api_refuses_cross_site_requests_except_githubs_callback() {
    let app = app().await;
    let cross_site = [("sec-fetch-site", "cross-site")];
    let (status, _, _) = app
        .send_with(Method::GET, "/api/auth/session", &cross_site)
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    // A link from another site to a page still works.
    let (status, _, _) = app.send_with(Method::GET, "/repos", &cross_site).await;
    assert_eq!(status, StatusCode::OK);
    // Without its cookie it goes back to the login page, but it isn't refused.
    let (status, headers, _) = app
        .send_with(
            Method::GET,
            "/api/auth/callback/github?code=a&state=b",
            &cross_site,
        )
        .await;
    assert_eq!(status, StatusCode::FOUND);
    assert_eq!(headers["location"], "/login?error=sign_in_expired");
    for site in ["same-origin", "same-site", "none"] {
        let (status, _, _) = app
            .send_with(
                Method::GET,
                "/api/auth/session",
                &[("sec-fetch-site", site)],
            )
            .await;
        assert_eq!(status, StatusCode::OK, "{site}");
    }
}

/// The contract suite's list of the handlers that Rust serves.
const RUST_HANDLERS: &str = include_str!("../../../contract/rust-handlers.json");

#[tokio::test]
async fn every_handler_the_contract_suite_lists_is_served() {
    let app = app().await;
    let handlers: Vec<String> = serde_json::from_str(RUST_HANDLERS).unwrap();
    assert!(!handlers.is_empty());
    for handler in handlers {
        let (method, route) = handler.split_once(' ').unwrap();
        // Signed out, every handler of the user's data answers 401 whatever the ID.
        let path = route
            .split('/')
            .map(|part| {
                if part.starts_with('{') {
                    "example"
                } else {
                    part
                }
            })
            .collect::<Vec<_>>()
            .join("/");
        let method = Method::from_bytes(method.as_bytes()).unwrap();
        let (status, _, body) = app.send_with(method, &path, &[("origin", ORIGIN)]).await;
        assert!(
            status != StatusCode::NOT_FOUND && status != StatusCode::METHOD_NOT_ALLOWED,
            "{handler}: {status} {body}"
        );
    }
}

#[tokio::test]
async fn every_handler_of_the_users_data_refuses_a_missing_unknown_or_old_session_cookie() {
    let app = app().await;
    let handlers: Vec<String> = serde_json::from_str(RUST_HANDLERS).unwrap();
    let cookies = [
        None,
        Some(format!(
            "{}=unknown-token",
            repovault_server::SESSION_COOKIE
        )),
        // The name Auth.js gave its own cookie.
        Some("authjs.session-token=unknown-token".to_owned()),
    ];
    let mut answered = Vec::new();
    // Signing in and the health check need no session.
    for handler in handlers
        .iter()
        .filter(|handler| !handler.contains(" /api/auth/") && !handler.ends_with(" /healthz"))
    {
        let (method, route) = handler.split_once(' ').unwrap();
        let path = route
            .split('/')
            .map(|part| {
                if part.starts_with('{') {
                    "example"
                } else {
                    part
                }
            })
            .collect::<Vec<_>>()
            .join("/");
        for cookie in &cookies {
            let mut headers = vec![("origin", ORIGIN)];
            if let Some(cookie) = cookie {
                headers.push(("cookie", cookie));
            }
            let method = Method::from_bytes(method.as_bytes()).unwrap();
            let (status, _, _) = app.send_with(method, &path, &headers).await;
            if status != StatusCode::UNAUTHORIZED {
                answered.push(format!("{handler} with {cookie:?}: {status}"));
            }
        }
    }
    assert!(answered.is_empty(), "{answered:#?}");
}
