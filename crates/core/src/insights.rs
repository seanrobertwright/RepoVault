//! A repo's insights, as GitHub shows them to the user: delivery analytics worked out
//! from its deployments, commits and pull requests, GitHub's security alerts, and the
//! repo's GitHub projects.

use std::collections::{BTreeMap, HashMap};

use chrono::TimeDelta;
use futures_util::future::{join_all, join3};
use serde::Serialize;
use serde_json::{Value, json};
use specta::Type;

use crate::{
    code::GitHubJson,
    date::Timestamp,
    github::{Address, AsUser, GitHubError},
};

/// How many recent deployments are asked whether they failed.
const CHECKED_DEPLOYMENTS: usize = 20;
/// The share of the commits that the fewest authors must reach to count as the bus factor.
const BUS_SHARE: f64 = 0.5;

/// From `GET /api/github/analytics`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Analytics {
    pub period: Period,
    pub deployment_frequency: DeploymentFrequency,
    pub lead_time: LeadTime,
    pub change_failure_rate: ChangeFailureRate,
    pub bus_factor: BusFactor,
    pub commits: CommitCount,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Period {
    pub days: i32,
    /// The start of the period.
    pub since: Timestamp,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DeploymentFrequency {
    /// Deployments a week, to one decimal place. TypeScript's `number`.
    #[specta(type = i32)]
    pub per_week: f64,
    pub total: i32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LeadTime {
    /// From opening to merging a pull request, to one decimal place. TypeScript's `number`.
    #[specta(type = i32)]
    pub avg_hours: f64,
    /// How many merged pull requests it is worked out from.
    pub samples: i32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChangeFailureRate {
    /// The percentage of the period's deployments whose latest status is a failure.
    pub rate: i32,
    pub total_deployments: i32,
    pub failed: i32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BusFactor {
    /// The fewest authors who made half of the period's commits.
    pub factor: i32,
    /// Up to five, with the most commits first.
    pub top_contributors: Vec<Contributor>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Contributor {
    /// The GitHub login, or the name in the commit, or `unknown`.
    pub name: String,
    pub commits: i32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct CommitCount {
    /// Up to the first 100 of the period.
    pub total: i32,
    pub authors: i32,
}

/// Whether GitHub gave a security feature's data, from `GET /api/github/security`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum FeatureStatus {
    Ok,
    NotEnabled,
    NoAccess,
    Error,
}

/// From `GET /api/github/security`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SecurityOverview {
    pub dependabot: Dependabot,
    pub code_scanning: CodeScanning,
    pub sbom: Sbom,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Dependabot {
    pub status: FeatureStatus,
    /// Why there is no data, when there is none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// The open alerts, up to 100.
    pub total: i32,
    /// The open alerts of each severity. Those without one count as `low`.
    pub by_severity: BTreeMap<String, i32>,
    /// The first 20.
    pub alerts: Vec<DependabotAlert>,
}

/// A Dependabot alert. Each field is GitHub's own, as GitHub sent it, and missing when
/// GitHub left it out.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct DependabotAlert {
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<i32>)]
    pub number: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub state: Option<Value>,
    /// The package's `ecosystem` and `name`.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<GitHubJson>)]
    pub package: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub severity: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub summary: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub url: Option<Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodeScanning {
    pub status: FeatureStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// The open alerts, up to 100.
    pub total: i32,
    /// The first 20.
    pub alerts: Vec<CodeScanningAlert>,
}

/// A code scanning alert. Each field is GitHub's own, as GitHub sent it, and missing when
/// GitHub left it out.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct CodeScanningAlert {
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<i32>)]
    pub number: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub state: Option<Value>,
    /// The rule's description.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub rule: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub severity: Option<Value>,
    /// The name of the tool that found it.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub tool: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub url: Option<Value>,
}

/// The repo's software bill of materials.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Sbom {
    pub status: FeatureStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    pub packages: Vec<SbomPackage>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct SbomPackage {
    pub name: String,
    /// `unknown` when GitHub doesn't say.
    pub version: String,
    /// From the package URL, such as `npm`, or `unknown`.
    pub ecosystem: String,
}

/// From `GET /api/github/projects`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitHubProjects {
    /// Up to 10, the latest updated first.
    pub projects: Vec<GitHubProject>,
    /// The user's token may not read projects, so the list is empty.
    pub scope_error: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct GitHubProject {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub url: String,
    pub closed: bool,
    pub number: i32,
    /// Up to 50.
    pub items: Vec<GitHubProjectItem>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct GitHubProjectItem {
    pub id: String,
    /// GitHub's kind of item, such as `ISSUE` or `DRAFT_ISSUE`.
    #[serde(rename = "type")]
    pub kind: String,
    /// `Untitled` when it has none.
    pub title: String,
    /// The issue's or pull request's, missing for a draft.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<i32>)]
    pub number: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub state: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    pub url: Option<Value>,
    /// The value of the project's `Status` field, or `No Status`.
    pub status: String,
}

/// JavaScript's `Math.round`: halves go up.
fn round(number: f64) -> f64 {
    (number + 0.5).floor()
}

fn count(number: usize) -> i32 {
    i32::try_from(number).unwrap_or(i32::MAX)
}

fn text(value: Option<&Value>) -> Option<&str> {
    value
        .and_then(Value::as_str)
        .filter(|text| !text.is_empty())
}

fn time(value: Option<&Value>) -> Option<Timestamp> {
    value.and_then(Value::as_str)?.parse().ok()
}

/// A list from GitHub, or nothing when GitHub doesn't give it. A refused token is still
/// a failure, because the user must sign in with GitHub again.
fn list_or_empty(answer: Result<Vec<Value>, GitHubError>) -> Result<Vec<Value>, GitHubError> {
    match answer {
        Ok(list) => Ok(list),
        Err(GitHubError::TokenRefused) => Err(GitHubError::TokenRefused),
        Err(failure) => {
            tracing::info!(%failure, "A list for the analytics counts as empty");
            Ok(Vec::new())
        }
    }
}

/// Whether a JavaScript object would put `key` before its other keys: a whole number
/// below 2³² − 1 written without leading zeros.
fn is_index(key: &str) -> bool {
    key.parse::<u32>()
        .is_ok_and(|number| number != u32::MAX && number.to_string() == key)
}

/// Commits by author, the most first. Equals keep the order of a JavaScript object's
/// keys: numbers first, from the lowest, then the order they came in.
fn commits_by_author(commits: &[Value]) -> Vec<(String, i32)> {
    let mut order: Vec<String> = Vec::new();
    let mut counts: HashMap<String, i32> = HashMap::new();
    for commit in commits {
        let author = text(commit.pointer("/author/login"))
            .or_else(|| text(commit.pointer("/commit/author/name")))
            .unwrap_or("unknown")
            .to_owned();
        let seen = counts.entry(author.clone()).or_insert(0);
        if *seen == 0 {
            order.push(author);
        }
        *seen += 1;
    }
    let (mut indexes, names): (Vec<String>, Vec<String>) =
        order.into_iter().partition(|key| is_index(key));
    indexes.sort_by_key(|key| key.parse::<u32>().unwrap_or(u32::MAX));
    let mut authors: Vec<(String, i32)> = indexes
        .into_iter()
        .chain(names)
        .map(|author| {
            let commits = counts[&author];
            (author, commits)
        })
        .collect();
    authors.sort_by_key(|(_, commits)| std::cmp::Reverse(*commits));
    authors
}

/// What a security feature's request got.
struct Feature<T> {
    data: T,
    status: FeatureStatus,
    message: Option<String>,
}

impl<T> Feature<T> {
    /// GitHub's data, or `fallback` and why there is none. A refused token is still a
    /// failure.
    fn from_answer(answer: Result<T, GitHubError>, fallback: T) -> Result<Self, GitHubError> {
        let (status, message) = match answer {
            Ok(data) => {
                return Ok(Self {
                    data,
                    status: FeatureStatus::Ok,
                    message: None,
                });
            }
            Err(GitHubError::TokenRefused) => return Err(GitHubError::TokenRefused),
            Err(GitHubError::Database(failure)) => return Err(GitHubError::Database(failure)),
            Err(GitHubError::Refused(refusal)) if refusal.status == 403 => (
                FeatureStatus::NoAccess,
                "Insufficient permissions or feature not enabled for this repository".to_owned(),
            ),
            Err(GitHubError::Refused(refusal)) if refusal.status == 404 => (
                FeatureStatus::NotEnabled,
                "Feature not enabled for this repository".to_owned(),
            ),
            Err(GitHubError::Refused(refusal)) => (
                FeatureStatus::Error,
                format!("GitHub API error: {}", refusal.status),
            ),
            Err(GitHubError::Failed(_)) => {
                (FeatureStatus::Error, "GitHub API error: unknown".to_owned())
            }
        };
        Ok(Self {
            data: fallback,
            status,
            message: Some(message),
        })
    }
}

/// The package's ecosystem, from its first package URL, such as `pkg:npm/lodash@4`.
fn ecosystem(package: &Value) -> String {
    let purl = package
        .get("externalRefs")
        .and_then(Value::as_array)
        .and_then(|refs| {
            refs.iter()
                .find(|reference| reference.get("referenceType") == Some(&json!("purl")))
        });
    let Some(purl) = purl else {
        return "unknown".to_owned();
    };
    text(purl.get("referenceLocator"))
        .and_then(|locator| locator.strip_prefix("pkg:"))
        .and_then(|rest| rest.split_once('/'))
        .map(|(ecosystem, _)| ecosystem)
        .filter(|ecosystem| !ecosystem.is_empty())
        .unwrap_or("unknown")
        .to_owned()
}

const PROJECTS_QUERY: &str = "query($owner: String!, $repo: String!) {
  repository(owner: $owner, name: $repo) {
    projectsV2(first: 10, orderBy: { field: UPDATED_AT, direction: DESC }) {
      nodes {
        id
        title
        shortDescription
        url
        closed
        number
        items(first: 50) {
          nodes {
            id
            type
            content {
              ... on Issue { title number state url }
              ... on PullRequest { title number state url }
              ... on DraftIssue { title body }
            }
            fieldValues(first: 10) {
              nodes {
                ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2FieldCommon { name } } }
                ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2FieldCommon { name } } }
                ... on ProjectV2ItemFieldDateValue { date field { ... on ProjectV2FieldCommon { name } } }
              }
            }
          }
        }
      }
    }
  }
}";

/// Words in GitHub's answer that mean the token may not read projects.
const SCOPE_ERRORS: [&str; 3] = ["Resource not accessible", "read:project", "insufficient"];

fn nodes(value: Option<&Value>) -> &[Value] {
    value
        .and_then(|value| value.get("nodes"))
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default()
}

fn project_item(item: &Value) -> GitHubProjectItem {
    let content = item.get("content").filter(|content| !content.is_null());
    let field = |name: &str| content.and_then(|content| content.get(name)).cloned();
    let status = nodes(item.get("fieldValues"))
        .iter()
        .find(|value| {
            value.pointer("/field/name") == Some(&json!("Status"))
                && text(value.get("name")).is_some()
        })
        .and_then(|value| text(value.get("name")))
        .unwrap_or("No Status");
    GitHubProjectItem {
        id: text(item.get("id")).unwrap_or_default().to_owned(),
        kind: text(item.get("type")).unwrap_or_default().to_owned(),
        title: text(content.and_then(|content| content.get("title")))
            .unwrap_or("Untitled")
            .to_owned(),
        number: field("number"),
        state: field("state"),
        url: field("url"),
        status: status.to_owned(),
    }
}

fn project(project: &Value) -> GitHubProject {
    GitHubProject {
        id: text(project.get("id")).unwrap_or_default().to_owned(),
        title: text(project.get("title")).unwrap_or_default().to_owned(),
        description: project
            .get("shortDescription")
            .and_then(Value::as_str)
            .map(str::to_owned),
        url: text(project.get("url")).unwrap_or_default().to_owned(),
        closed: project
            .get("closed")
            .and_then(Value::as_bool)
            .unwrap_or_default(),
        number: project
            .get("number")
            .and_then(Value::as_i64)
            .and_then(|number| i32::try_from(number).ok())
            .unwrap_or_default(),
        items: nodes(project.get("items"))
            .iter()
            .map(project_item)
            .collect(),
    }
}

impl AsUser<'_> {
    /// The repo's delivery over the last `days` days, worked out from the first 100 of its
    /// deployments, its commits since then and its closed pull requests. A list GitHub
    /// doesn't give counts as empty.
    pub async fn analytics(
        &self,
        owner: &str,
        repo: &str,
        days: u32,
    ) -> Result<Analytics, GitHubError> {
        let since = Timestamp::now().plus(-TimeDelta::days(i64::from(days)));
        let repo_address = |part: &str| Address::new(&["repos", owner, repo, part]);
        let deployments = repo_address("deployments").with("per_page", 100);
        let commits = repo_address("commits")
            .with("since", since.iso_utc())
            .with("per_page", 100);
        let pulls = repo_address("pulls")
            .with("state", "closed")
            .with("sort", "updated")
            .with("direction", "desc")
            .with("per_page", 100);
        let (deployments, commits, pulls) = join3(
            self.get_json::<Vec<Value>>(&deployments),
            self.get_json::<Vec<Value>>(&commits),
            self.get_json::<Vec<Value>>(&pulls),
        )
        .await;
        let (deployments, commits, pulls) = (
            list_or_empty(deployments)?,
            list_or_empty(commits)?,
            list_or_empty(pulls)?,
        );

        let recent: Vec<&Value> = deployments
            .iter()
            .filter(|deployment| time(deployment.get("created_at")).is_some_and(|at| at >= since))
            .collect();
        let per_week = recent.len() as f64 / (f64::from(days) / 7.0).max(1.0);

        let lead_times: Vec<f64> = pulls
            .iter()
            .filter_map(|pull| {
                let merged = time(pull.get("merged_at"))?;
                let created = time(pull.get("created_at"))?;
                Some((merged.unix_millis() - created.unix_millis()) as f64 / 3_600_000.0)
            })
            .collect();
        let avg_hours = if lead_times.is_empty() {
            0.0
        } else {
            lead_times.iter().sum::<f64>() / lead_times.len() as f64
        };

        let statuses = recent.iter().take(CHECKED_DEPLOYMENTS).map(|deployment| {
            let id = deployment
                .get("id")
                .and_then(|id| {
                    id.as_i64()
                        .map(|id| id.to_string())
                        .or_else(|| id.as_str().map(str::to_owned))
                })
                .unwrap_or_default();
            async move {
                let address = Address::new(&["repos", owner, repo, "deployments", &id, "statuses"])
                    .with("per_page", 1);
                match self.get_json::<Vec<Value>>(&address).await {
                    Ok(statuses) => statuses
                        .first()
                        .and_then(|status| text(status.get("state")))
                        .unwrap_or("unknown")
                        .to_owned(),
                    Err(_) => "unknown".to_owned(),
                }
            }
        });
        let failed = join_all(statuses)
            .await
            .iter()
            .filter(|state| matches!(state.as_str(), "failure" | "error"))
            .count();
        let rate = if recent.is_empty() {
            0.0
        } else {
            failed as f64 / recent.len() as f64
        };

        let authors = commits_by_author(&commits);
        let total = commits.len();
        let mut factor = 0;
        let mut cumulative = 0;
        for (_, commits) in &authors {
            factor += 1;
            cumulative += commits;
            if f64::from(cumulative) >= total as f64 * BUS_SHARE {
                break;
            }
        }

        Ok(Analytics {
            period: Period {
                days: i32::try_from(days).unwrap_or(i32::MAX),
                since,
            },
            deployment_frequency: DeploymentFrequency {
                per_week: round(per_week * 10.0) / 10.0,
                total: count(recent.len()),
            },
            lead_time: LeadTime {
                avg_hours: round(avg_hours * 10.0) / 10.0,
                samples: count(lead_times.len()),
            },
            change_failure_rate: ChangeFailureRate {
                rate: round(rate * 100.0) as i32,
                total_deployments: count(recent.len()),
                failed: count(failed),
            },
            bus_factor: BusFactor {
                factor,
                top_contributors: authors
                    .iter()
                    .take(5)
                    .map(|(name, commits)| Contributor {
                        name: name.clone(),
                        commits: *commits,
                    })
                    .collect(),
            },
            commits: CommitCount {
                total: count(total),
                authors: count(authors.len()),
            },
        })
    }

    /// The repo's open Dependabot and code scanning alerts and its packages. A feature
    /// GitHub doesn't give says why.
    pub async fn security_overview(
        &self,
        owner: &str,
        repo: &str,
    ) -> Result<SecurityOverview, GitHubError> {
        let open_alerts = |feature: &str| {
            Address::new(&["repos", owner, repo, feature, "alerts"])
                .with("state", "open")
                .with("per_page", 100)
        };
        let (dependabot, code_scanning, sbom) = join3(
            self.get_json::<Vec<Value>>(&open_alerts("dependabot")),
            self.get_json::<Vec<Value>>(&open_alerts("code-scanning")),
            self.get_json::<Value>(&Address::new(&[
                "repos",
                owner,
                repo,
                "dependency-graph",
                "sbom",
            ])),
        )
        .await;
        let dependabot = Feature::from_answer(dependabot, Vec::new())?;
        let code_scanning = Feature::from_answer(code_scanning, Vec::new())?;
        let sbom = Feature::from_answer(sbom.map(Some), None)?;

        let mut by_severity: BTreeMap<String, i32> = ["critical", "high", "medium", "low"]
            .into_iter()
            .map(|severity| (severity.to_owned(), 0))
            .collect();
        for alert in &dependabot.data {
            let severity = text(alert.pointer("/security_vulnerability/severity")).unwrap_or("low");
            *by_severity.entry(severity.to_owned()).or_insert(0) += 1;
        }
        let given = |alert: &Value, pointer: &str| alert.pointer(pointer).cloned();

        Ok(SecurityOverview {
            dependabot: Dependabot {
                status: dependabot.status,
                message: dependabot.message,
                total: count(dependabot.data.len()),
                by_severity,
                alerts: dependabot
                    .data
                    .iter()
                    .take(20)
                    .map(|alert| DependabotAlert {
                        number: given(alert, "/number"),
                        state: given(alert, "/state"),
                        package: given(alert, "/security_vulnerability/package"),
                        severity: given(alert, "/security_vulnerability/severity"),
                        summary: given(alert, "/security_advisory/summary"),
                        url: given(alert, "/html_url"),
                    })
                    .collect(),
            },
            code_scanning: CodeScanning {
                status: code_scanning.status,
                message: code_scanning.message,
                total: count(code_scanning.data.len()),
                alerts: code_scanning
                    .data
                    .iter()
                    .take(20)
                    .map(|alert| CodeScanningAlert {
                        number: given(alert, "/number"),
                        state: given(alert, "/state"),
                        rule: given(alert, "/rule/description"),
                        severity: given(alert, "/rule/severity"),
                        tool: given(alert, "/tool/name"),
                        url: given(alert, "/html_url"),
                    })
                    .collect(),
            },
            sbom: Sbom {
                status: sbom.status,
                message: sbom.message,
                packages: sbom
                    .data
                    .as_ref()
                    .and_then(|data| data.pointer("/sbom/packages"))
                    .and_then(Value::as_array)
                    .map(Vec::as_slice)
                    .unwrap_or_default()
                    .iter()
                    .map(|package| SbomPackage {
                        name: text(package.get("name")).unwrap_or_default().to_owned(),
                        version: text(package.get("versionInfo"))
                            .unwrap_or("unknown")
                            .to_owned(),
                        ecosystem: ecosystem(package),
                    })
                    .collect(),
            },
        })
    }

    /// The repo's first 10 GitHub projects, the latest updated first, each with its first
    /// 50 items. GitHub's errors give an empty list, which says whether the token may not
    /// read projects.
    pub async fn projects(&self, owner: &str, repo: &str) -> Result<GitHubProjects, GitHubError> {
        let failed = |message: &str| GitHubProjects {
            projects: Vec::new(),
            scope_error: SCOPE_ERRORS.iter().any(|words| message.contains(words)),
        };
        let answer = match self
            .graphql(PROJECTS_QUERY, json!({ "owner": owner, "repo": repo }))
            .await
        {
            Ok(answer) => answer,
            Err(GitHubError::TokenRefused) => return Err(GitHubError::TokenRefused),
            Err(GitHubError::Database(failure)) => return Err(GitHubError::Database(failure)),
            Err(GitHubError::Refused(refusal)) => return Ok(failed(&refusal.message)),
            Err(GitHubError::Failed(message)) => return Ok(failed(&message)),
        };
        if !answer.errors.is_empty() {
            tracing::info!(errors = ?answer.errors, "GitHub didn't give the projects");
            return Ok(failed(&answer.errors.join("\n")));
        }
        let Some(projects) = answer
            .data
            .pointer("/repository/projectsV2/nodes")
            .and_then(Value::as_array)
        else {
            return Ok(failed(""));
        };
        Ok(GitHubProjects {
            projects: projects.iter().map(project).collect(),
            scope_error: false,
        })
    }
}
