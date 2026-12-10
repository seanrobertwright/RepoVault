use std::collections::BTreeMap;

use axum::{
    http::{HeaderMap, HeaderName, HeaderValue},
    response::Response,
};
use serde::Deserialize;

/// The headers the UI needs, kept with the UI because its inline script is in the policy.
const HEADERS: &str = include_str!("../../../src/shell/security-headers.json");

#[derive(Deserialize)]
#[serde(untagged)]
enum Value {
    Text(String),
    /// The sources that each rule of a Content Security Policy allows.
    Policy(BTreeMap<String, Vec<String>>),
}

/// Reads the checked-in headers.
fn headers() -> HeaderMap {
    let values: BTreeMap<String, Value> =
        serde_json::from_str(HEADERS).expect("security-headers.json holds headers");
    values
        .into_iter()
        .map(|(name, value)| {
            let value = match value {
                Value::Text(text) => text,
                Value::Policy(rules) => rules
                    .iter()
                    .map(|(rule, sources)| format!("{rule} {}", sources.join(" ")))
                    .collect::<Vec<_>>()
                    .join("; "),
            };
            (
                HeaderName::try_from(name).expect("a header name"),
                HeaderValue::try_from(value).expect("a header value"),
            )
        })
        .collect()
}

/// Returns a function that adds the headers to a response.
pub fn add_headers() -> impl Fn(Response) -> std::future::Ready<Response> + Clone {
    let headers = headers();
    move |mut response| {
        response.headers_mut().extend(
            headers
                .iter()
                .map(|(name, value)| (name.clone(), value.clone())),
        );
        std::future::ready(response)
    }
}
