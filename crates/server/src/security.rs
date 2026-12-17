use std::{collections::BTreeMap, fmt, sync::Arc};

use axum::{
    Json,
    extract::{Request, State},
    http::{
        HeaderMap, HeaderName, HeaderValue, Method, StatusCode,
        header::{CONTENT_SECURITY_POLICY, ORIGIN},
    },
    middleware::Next,
    response::{IntoResponse, Response},
};
use serde::{
    Deserialize, Deserializer,
    de::{MapAccess, Visitor},
};

use crate::{api::ErrorBody, sign_in::CALLBACK_PATH};

/// The headers the UI needs, kept with the UI because its inline script is in the policy.
const HEADERS: &str = include_str!("../../../src/shell/security-headers.json");

/// The product the UI is served in. The desktop app also talks to Tauri.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Build {
    Web,
    Desktop,
}

/// The sources that each rule of a Content Security Policy allows, in the order of the
/// checked-in file, which is the order the UI's own server writes them in.
struct Policy(Vec<(String, Vec<String>)>);

impl<'de> Deserialize<'de> for Policy {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Rules;

        impl<'de> Visitor<'de> for Rules {
            type Value = Policy;

            fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
                formatter.write_str("the sources of each rule")
            }

            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Policy, A::Error> {
                let mut rules = Vec::new();
                while let Some(rule) = map.next_entry()? {
                    rules.push(rule);
                }
                Ok(Policy(rules))
            }
        }

        deserializer.deserialize_map(Rules)
    }
}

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
        for (rule, sources) in desktop_policy.0 {
            match policy.0.iter_mut().find(|(name, _)| *name == rule) {
                Some((_, existing)) => existing.extend(sources),
                None => policy.0.push((rule, sources)),
            }
        }
    }
    let policy = policy
        .0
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

/// The only host that the desktop app answers for.
pub const DESKTOP_HOST: &str = "localhost";

/// The origin of the desktop app's pages, which WebView2 sends in `Origin`. On Windows, a
/// page under `app://localhost` has `http://app.localhost` instead.
pub const DESKTOP_ORIGIN: &str = "http://app.localhost";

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

/// Refuses requests that another site's page may have made a browser send, without
/// tokens: a request that can change something needs the `Origin` of RepoVault's own
/// pages, and the API refuses cross-site requests. GitHub's sign-in callback is a
/// cross-site link, and it carries its own check.
pub async fn refuse_forgery(
    State(origin): State<Arc<str>>,
    request: Request,
    next: Next,
) -> Response {
    let changes = ![Method::GET, Method::HEAD, Method::OPTIONS].contains(request.method());
    let headers = request.headers();
    let from_elsewhere =
        changes && headers.get(ORIGIN).and_then(|value| value.to_str().ok()) != Some(&*origin);
    let path = request.uri().path();
    let cross_site = path.starts_with("/api/")
        && path != CALLBACK_PATH
        && headers
            .get("sec-fetch-site")
            .is_some_and(|value| value == "cross-site");
    if from_elsewhere || cross_site {
        let body = ErrorBody {
            error: "Forbidden".to_owned(),
        };
        return (StatusCode::FORBIDDEN, Json(body)).into_response();
    }
    next.run(request).await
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
