//! The checks that ask GitHub about a repo: Dependabot alerts, code scanning alerts and
//! the dependency inventory. Each asks once, with the user's token, and finds what the
//! TypeScript check of the same name found.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::Value;

use super::{
    checks::{Check, Finding, Severity},
    javascript::{is_truthy, text_or, utf16_prefix},
};
use crate::{
    Error,
    github::{Address, AsUser, GitHubError},
};

/// GitHub's answer could not be used as the TypeScript check used it, which made it fail
/// without a status.
struct Unusable;

/// Runs a check that asks GitHub about `owner/repo`. Only a failure of the database is an
/// error: what GitHub answers, refusals too, becomes findings.
pub(super) async fn run(
    check: Check,
    github: &AsUser<'_>,
    owner: &str,
    repo: &str,
) -> Result<Vec<Finding>, Error> {
    let repo_address = |parts: &[&str]| {
        let mut all = vec!["repos", owner, repo];
        all.extend_from_slice(parts);
        Address::new(&all)
    };
    let address = match check {
        Check::Dependabot => repo_address(&["dependabot", "alerts"])
            .with("state", "open")
            .with("per_page", 100),
        Check::CodeScanning => repo_address(&["code-scanning", "alerts"])
            .with("state", "open")
            .with("per_page", 100),
        Check::Sbom => repo_address(&["dependency-graph", "sbom"]),
        other => unreachable!("{other} doesn't ask GitHub"),
    };
    let body = match github
        .get(&address)
        .await
        .and_then(|answer| answer.json::<Value>())
    {
        Ok(body) => body,
        Err(GitHubError::Database(error)) => return Err(error),
        Err(error) => return Ok(vec![refused(check, &error)]),
    };
    let read = match check {
        Check::Dependabot => dependabot(&body),
        Check::CodeScanning => code_scanning(&body),
        _ => sbom(&body),
    };
    Ok(read.unwrap_or_else(|Unusable| vec![api_error(check, "unknown")]))
}

fn info(check: Check, message: impl Into<String>) -> Finding {
    Finding::new(check, Severity::Info, message)
}

fn api_error(check: Check, status: &str) -> Finding {
    info(check, format!("GitHub API error: {status}"))
}

/// What a check finds when GitHub doesn't answer with the alerts.
fn refused(check: Check, error: &GitHubError) -> Finding {
    let (status, message) = match error {
        GitHubError::TokenRefused => (401, ""),
        GitHubError::Refused(refusal) => (refusal.status, refusal.message.as_str()),
        _ => return api_error(check, "unknown"),
    };
    match (check, status) {
        (Check::Dependabot, 404) => info(check, "Dependabot is not enabled for this repository"),
        (Check::Dependabot, 403) if message.to_lowercase().contains("not enabled") => info(
            check,
            "Dependabot alerts are not enabled for this repository",
        ),
        (Check::Dependabot, 403) => info(
            check,
            "Insufficient permissions to access Dependabot alerts — ensure Dependabot is \
             enabled in repo Settings > Security",
        ),
        (Check::CodeScanning, 404) => {
            info(check, "Code scanning is not enabled for this repository")
        }
        (Check::CodeScanning, 403) => info(
            check,
            "Insufficient permissions to access code scanning alerts",
        ),
        (Check::Sbom, 404) => info(check, "SBOM export is not available for this repository"),
        (Check::Sbom, 403) => info(check, "Insufficient permissions to export SBOM"),
        (_, status) => api_error(check, &status.to_string()),
    }
}

/// A field of an object, as JavaScript's `value?.name` reads it. `None` stands for
/// `undefined` and for `null`.
fn field<'a>(value: Option<&'a Value>, name: &str) -> Option<&'a Value> {
    value?.get(name).filter(|value| !value.is_null())
}

/// The alerts of a list answer. Reading a field of a `null` alert threw in TypeScript.
fn alerts(body: &Value) -> Result<&[Value], Unusable> {
    match body {
        Value::Array(alerts) if alerts.iter().all(|alert| !alert.is_null()) => Ok(alerts),
        _ => Err(Unusable),
    }
}

/// GitHub's severities, and medium for any other, as GitHub sends no other.
fn severity(name: &str) -> Severity {
    match name {
        "critical" => Severity::Critical,
        "high" => Severity::High,
        "low" => Severity::Low,
        "info" => Severity::Info,
        _ => Severity::Medium,
    }
}

fn dependabot(body: &Value) -> Result<Vec<Finding>, Unusable> {
    let check = Check::Dependabot;
    Ok(alerts(body)?
        .iter()
        .map(|alert| {
            let vulnerability = field(Some(alert), "security_vulnerability");
            let package = field(vulnerability, "package");
            let advisory = field(Some(alert), "security_advisory");
            let name = text_or(field(package, "name"), "unknown");
            let summary = text_or(field(advisory, "summary"), "Vulnerability");
            let remediation = match field(advisory, "description") {
                Some(Value::String(description)) => utf16_prefix(description, 200),
                _ => String::new(),
            };
            let remediation = if remediation.is_empty() {
                format!("Update {name} to a patched version")
            } else {
                remediation
            };
            let ecosystem = text_or(field(package, "ecosystem"), "");
            let finding = Finding::new(
                check,
                severity(&text_or(field(vulnerability, "severity"), "medium")),
                format!("{summary} in {name}"),
            );
            let finding = if ecosystem.is_empty() {
                finding
            } else {
                finding.in_file(ecosystem)
            };
            finding.fix(remediation)
        })
        .collect())
}

fn code_scanning(body: &Value) -> Result<Vec<Finding>, Unusable> {
    let check = Check::CodeScanning;
    Ok(alerts(body)?
        .iter()
        .map(|alert| {
            let rule = field(Some(alert), "rule");
            let severity = match text_or(field(rule, "severity"), "note").as_str() {
                "error" => Severity::High,
                "note" => Severity::Low,
                _ => Severity::Medium,
            };
            let tool = text_or(field(field(Some(alert), "tool"), "name"), "unknown");
            let rule_id = text_or(field(rule, "id"), "");
            let description = text_or(field(rule, "description"), "Code scanning alert");
            let location = field(field(Some(alert), "most_recent_instance"), "location");
            let mut finding = Finding::new(
                check,
                severity,
                format!("[{tool}] {rule_id}: {description}"),
            );
            if let Some(Value::String(path)) = field(location, "path") {
                finding = finding.in_file(path);
            }
            if let Some(line) = field(location, "start_line").and_then(Value::as_u64) {
                finding = finding.on_line(usize::try_from(line).unwrap_or(usize::MAX));
            }
            finding.fix(format!(
                "Review and fix the {tool} finding for rule {rule_id}."
            ))
        })
        .collect())
}

static ECOSYSTEM: LazyLock<Regex> =
    LazyLock::new(|| Regex::new("^pkg:([^/]+)").expect("the pattern is valid"));

fn sbom(body: &Value) -> Result<Vec<Finding>, Unusable> {
    let packages = match field(field(Some(body), "sbom"), "packages") {
        Some(Value::Array(packages)) => packages.as_slice(),
        Some(value) if is_truthy(value) => return Err(Unusable),
        _ => &[],
    };
    // Each ecosystem with its count, in the order JavaScript lists an object's keys.
    let mut ecosystems: Vec<(String, usize)> = Vec::new();
    for package in packages {
        if package.is_null() {
            return Err(Unusable);
        }
        let purl = match field(Some(package), "externalRefs") {
            None => String::new(),
            Some(Value::Array(references)) => {
                if references.iter().any(Value::is_null) {
                    return Err(Unusable);
                }
                let found = references
                    .iter()
                    .find(|reference| reference.get("referenceType") == Some(&"purl".into()));
                match field(found, "referenceLocator") {
                    Some(Value::String(locator)) => locator.clone(),
                    Some(value) if is_truthy(value) => return Err(Unusable),
                    _ => String::new(),
                }
            }
            Some(_) => return Err(Unusable),
        };
        let ecosystem = ECOSYSTEM
            .captures(&purl)
            .map_or_else(|| "unknown".to_owned(), |found| found[1].to_owned());
        // Setting `__proto__` on an object does nothing.
        if ecosystem == "__proto__" {
            continue;
        }
        match ecosystems.iter_mut().find(|(name, _)| *name == ecosystem) {
            Some((_, count)) => *count += 1,
            None => ecosystems.push((ecosystem, 1)),
        }
    }
    let index = |key: &str| {
        key.parse::<u32>()
            .ok()
            .filter(|number| *number != u32::MAX && number.to_string() == key)
    };
    let (mut indexes, others): (Vec<_>, Vec<_>) = ecosystems
        .into_iter()
        .partition(|(name, _)| index(name).is_some());
    indexes.sort_by_key(|(name, _)| index(name));
    indexes.extend(others);
    // A stable sort, so ecosystems with the same count keep their order.
    indexes.sort_by(|(_, a), (_, b)| b.cmp(a));
    let summary = indexes
        .iter()
        .map(|(name, count)| format!("{name}: {count}"))
        .collect::<Vec<_>>()
        .join(", ");
    Ok(vec![info(
        Check::Sbom,
        format!("{} dependencies found ({summary})", packages.len()),
    )])
}
