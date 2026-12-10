use std::collections::BTreeMap;

use axum::{
    Json,
    extract::Request,
    http::{HeaderMap, HeaderName, HeaderValue, StatusCode, header::CONTENT_SECURITY_POLICY},
    middleware::Next,
    response::{IntoResponse, Response},
};
use serde::Deserialize;

use crate::api::ErrorBody;

/// The headers the UI needs, kept with the UI because its inline script is in the policy.
const HEADERS: &str = include_str!("../../../src/shell/security-headers.json");

/// The product the UI is served in. The desktop app also talks to Tauri.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Build {
    Web,
    Desktop,
}

/// The sources that each rule of a Content Security Policy allows.
type Policy = BTreeMap<String, Vec<String>>;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CheckedIn {
    policy: Policy,
    /// Sources that the desktop app allows as well.
    desktop_policy: Policy,
    /// The headers other than the policy.
    headers: BTreeMap<String, String>,
}

/// Reads the checked-in headers.
fn headers(build: Build) -> HeaderMap {
    let CheckedIn {
        mut policy,
        desktop_policy,
        headers,
    } = serde_json::from_str(HEADERS).expect("security-headers.json holds headers");
    if build == Build::Desktop {
        for (rule, sources) in desktop_policy {
            policy.entry(rule).or_default().extend(sources);
        }
    }
    let policy = policy
        .iter()
        .map(|(rule, sources)| format!("{rule} {}", sources.join(" ")))
        .collect::<Vec<_>>()
        .join("; ");
    headers
        .into_iter()
        .chain([(CONTENT_SECURITY_POLICY.to_string(), policy)])
        .map(|(name, value)| {
            (
                HeaderName::try_from(name).expect("a header name"),
                HeaderValue::try_from(value).expect("a header value"),
            )
        })
        .collect()
}

/// The host in the address of every request that the desktop app's window sends.
pub const DESKTOP_HOST: &str = "localhost";

/// Answers only requests for the desktop app. The window sends every address under the
/// app's scheme here, whatever its host, and without a `Host` header.
pub async fn refuse_other_hosts(request: Request, next: Next) -> Response {
    if request.uri().host() == Some(DESKTOP_HOST) {
        return next.run(request).await;
    }
    let body = ErrorBody {
        error: "This isn't an address of RepoVault".to_owned(),
    };
    (StatusCode::MISDIRECTED_REQUEST, Json(body)).into_response()
}

/// Returns a function that adds the headers to a response.
pub fn add_headers(build: Build) -> impl Fn(Response) -> std::future::Ready<Response> + Clone {
    let headers = headers(build);
    move |mut response| {
        response.headers_mut().extend(
            headers
                .iter()
                .map(|(name, value)| (name.clone(), value.clone())),
        );
        std::future::ready(response)
    }
}
