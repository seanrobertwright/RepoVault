use std::collections::BTreeMap;

use axum::{
    http::{HeaderMap, HeaderName, HeaderValue, header::CONTENT_SECURITY_POLICY},
    response::Response,
};
use serde::Deserialize;

/// The headers the UI needs, kept with the UI because its inline script is in the policy.
const HEADERS: &str = include_str!("../../../src/shell/security-headers.json");

/// The product the UI is served in. The desktop app (#76) also talks to Tauri.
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
