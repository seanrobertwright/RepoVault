//! GitHub Actions as the user sees it with their own token: workflows, runs, jobs, logs,
//! artifacts, runners, environments, manual runs, secrets and variables. GitHub's own
//! objects are passed on as GitHub sent them.
//!
//! A job's log is the one answer here that can pass the desktop app's 50 MB limit for a
//! response, because it is sent whole, as text inside JSON. #76 decides how the desktop
//! app handles it. An artifact's answer is only the signed address of its zip, which the
//! browser downloads from GitHub's storage, so the zip never passes through the API.

use std::collections::BTreeMap;

use base64::{Engine, prelude::BASE64_STANDARD};
use crypto_box::{PublicKey, aead::OsRng};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;

use crate::{
    code::GitHubJson,
    github::{Address, AsUser, GitHubError},
};

/// GitHub's numbers as the API sends them. The generated TypeScript has no 64-bit integers.
fn count(number: i64) -> i32 {
    i32::try_from(number).unwrap_or(if number < 0 { i32::MIN } else { i32::MAX })
}

fn repo_address(owner: &str, repo: &str) -> Address {
    Address::new(&["repos", owner, repo])
}

fn actions_address(owner: &str, repo: &str) -> Address {
    repo_address(owner, repo).and("actions")
}

/// One of GitHub's lists, as GitHub sends it: how many there are, and the items in the
/// field the list is named for.
#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubList {
    total_count: i64,
    #[serde(flatten)]
    fields: BTreeMap<String, Value>,
}

impl GitHubList {
    fn take(mut self, field: &str) -> (i32, Vec<Value>) {
        let items = match self.fields.remove(field) {
            Some(Value::Array(items)) => items,
            _ => Vec::new(),
        };
        (count(self.total_count), items)
    }
}

/// A list of GitHub Actions items in the shape GitHub sends it. A list that GitHub may
/// refuse to show, such as the secrets of a repo the user can't administer, comes back
/// empty with `restricted` set instead.
macro_rules! actions_list {
    ($(#[$doc:meta])* $name:ident, $field:ident $(, $extra:ident)*) => {
        $(#[$doc])*
        #[derive(Clone, Debug, PartialEq, Serialize, Type)]
        pub struct $name {
            pub total_count: i32,
            #[specta(type = Vec<GitHubJson>)]
            pub $field: Vec<Value>,
            /// Set when GitHub refused to show the list, which is then empty.
            #[serde(skip_serializing_if = "Option::is_none")]
            pub restricted: Option<bool>,
        }

        $(actions_list!(@$extra $name, $field);)*
    };
    (@from_github $name:ident, $field:ident) => {
        impl $name {
            fn from_github(list: GitHubList) -> Self {
                let (total_count, $field) = list.take(stringify!($field));
                Self {
                    total_count,
                    $field,
                    restricted: None,
                }
            }
        }
    };
    (@restricted $name:ident, $field:ident) => {
        impl $name {
            fn restricted() -> Self {
                Self {
                    total_count: 0,
                    $field: Vec::new(),
                    restricted: Some(true),
                }
            }
        }
    };
}

actions_list!(
    /// A repo's workflows, from `GET /api/github/actions/workflows`.
    WorkflowList,
    workflows,
    from_github
);
actions_list!(
    /// A page of a repo's workflow runs, from `GET /api/github/actions/runs`.
    WorkflowRunList,
    workflow_runs,
    from_github
);
actions_list!(
    /// Every job of a run, from `GET /api/github/actions/runs/{runId}/jobs`. The count is
    /// the number of jobs listed.
    JobList,
    jobs
);
actions_list!(
    /// A run's artifacts, from `GET /api/github/actions/runs/{runId}/artifacts`.
    ArtifactList,
    artifacts,
    from_github
);
actions_list!(
    /// A repo's deployment environments, from `GET /api/github/actions/environments`.
    EnvironmentList,
    environments,
    from_github
);
actions_list!(
    /// A repo's self-hosted runners, from `GET /api/github/actions/runners`.
    RunnerList,
    runners,
    from_github, restricted
);
actions_list!(
    /// The names of a repo's secrets, from `GET /api/github/actions/secrets`. GitHub
    /// never sends their values.
    SecretList,
    secrets,
    from_github, restricted
);
actions_list!(
    /// A repo's variables with their values, from `GET /api/github/actions/variables`.
    VariableList,
    variables,
    from_github, restricted
);

/// Which runs to list. Each filter is GitHub's.
#[derive(Clone, Debug, Default)]
pub struct RunFilters<'a> {
    pub workflow_id: Option<u64>,
    pub branch: Option<&'a str>,
    pub event: Option<&'a str>,
    pub status: Option<&'a str>,
    pub page: u32,
    pub per_page: u32,
}

/// A job's log, from `GET /api/github/actions/jobs/{jobId}/logs`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct JobLog {
    /// The whole log, or its last lines when only those were asked for.
    pub content: String,
    /// How many lines the whole log has.
    pub total_lines: i32,
}

/// Where to download an artifact, from `GET /api/github/actions/artifacts/{artifactId}`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactDownload {
    /// GitHub's signed address of the zip, which works for a short time without a token.
    pub download_url: String,
}

/// What `POST /api/github/actions/runs/{runId}` does to a run.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
pub enum RunAction {
    /// Runs every job again.
    #[serde(rename = "rerun")]
    Rerun,
    /// Runs the jobs that failed again.
    #[serde(rename = "rerun-failed")]
    RerunFailed,
    #[serde(rename = "cancel")]
    Cancel,
}

/// The body of `POST /api/github/actions/runs/{runId}`. Without an action, the run is run
/// again.
#[derive(Clone, Debug, Default, Deserialize, Serialize, Type)]
pub struct RunChange {
    pub action: Option<RunAction>,
}

/// A workflow's ID, which the UI sends as text and GitHub as a number.
#[derive(Clone, Debug, Deserialize, Serialize, Type)]
#[serde(untagged)]
pub enum WorkflowId {
    Number(f64),
    Text(String),
}

impl WorkflowId {
    /// The ID, when it is a whole number from 1.
    pub fn parse(&self) -> Option<u64> {
        match self {
            Self::Number(number) => {
                let whole = number.fract() == 0.0 && *number >= 1.0 && *number < 2f64.powi(53);
                // Checked above to be a whole number that fits.
                #[expect(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
                whole.then_some(*number as u64)
            }
            Self::Text(text) => parse_id(text),
        }
    }
}

/// A GitHub ID from a request: a whole number from 1.
pub fn parse_id(text: &str) -> Option<u64> {
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    text.parse().ok().filter(|id| *id >= 1)
}

/// The body of `POST /api/github/actions/dispatch`, which starts a workflow by hand.
#[derive(Clone, Debug, Deserialize, Serialize, Type)]
pub struct WorkflowDispatch {
    pub owner: Option<String>,
    pub repo: Option<String>,
    pub workflow_id: Option<WorkflowId>,
    #[serde(rename = "ref")]
    pub git_ref: Option<String>,
    /// The workflow's inputs, by name.
    pub inputs: Option<BTreeMap<String, String>>,
}

/// The body of `PUT /api/github/actions/secrets`, and of `POST` and `PATCH
/// /api/github/actions/variables`: a secret or variable to save.
#[derive(Clone, Debug, Deserialize, Serialize, Type)]
pub struct ActionsValue {
    pub owner: Option<String>,
    pub repo: Option<String>,
    pub name: Option<String>,
    pub value: Option<String>,
}

/// A repo's public key for secrets, from GitHub.
#[derive(Deserialize)]
struct RepoPublicKey {
    key_id: String,
    key: String,
}

/// `value` sealed for the holder of the private half of `public_key`, GitHub's base64 key,
/// as libsodium's `crypto_box_seal`. The answer is in base64, as GitHub takes it.
pub fn seal(public_key: &str, value: &str) -> Result<String, GitHubError> {
    let unusable =
        || GitHubError::Failed("GitHub's public key for secrets can't be used".to_owned());
    let bytes: [u8; 32] = BASE64_STANDARD
        .decode(public_key.trim())
        .ok()
        .and_then(|bytes| bytes.try_into().ok())
        .ok_or_else(unusable)?;
    let sealed = PublicKey::from(bytes)
        .seal(&mut OsRng, value.as_bytes())
        .map_err(|_| unusable())?;
    Ok(BASE64_STANDARD.encode(sealed))
}

/// The last `tail` lines of `log`, or all of it when `tail` is 0, as the Next.js handler
/// split it: at each `\n`, so a log that ends with one has an empty last line.
pub fn job_log(log: &str, tail: usize) -> JobLog {
    let lines: Vec<&str> = log.split('\n').collect();
    let content = if tail == 0 {
        log.to_owned()
    } else {
        lines[lines.len().saturating_sub(tail)..].join("\n")
    };
    JobLog {
        content,
        total_lines: count(i64::try_from(lines.len()).unwrap_or(i64::MAX)),
    }
}

/// What GitHub refuses when the user may not see a list: `403` or `404`.
fn is_hidden(failure: &GitHubError) -> bool {
    failure.refusal(403).is_some() || failure.refusal(404).is_some()
}

impl AsUser<'_> {
    pub async fn workflows(&self, owner: &str, repo: &str) -> Result<WorkflowList, GitHubError> {
        let list = self
            .get_json(&actions_address(owner, repo).and("workflows"))
            .await?;
        Ok(WorkflowList::from_github(list))
    }

    pub async fn workflow_runs(
        &self,
        owner: &str,
        repo: &str,
        filters: &RunFilters<'_>,
    ) -> Result<WorkflowRunList, GitHubError> {
        let address = match filters.workflow_id {
            Some(id) => actions_address(owner, repo)
                .and("workflows")
                .and(&id.to_string())
                .and("runs"),
            None => actions_address(owner, repo).and("runs"),
        }
        .with("page", filters.page)
        .with("per_page", filters.per_page)
        .with_some("branch", filters.branch)
        .with_some("event", filters.event)
        .with_some("status", filters.status);
        Ok(WorkflowRunList::from_github(self.get_json(&address).await?))
    }

    /// GitHub's workflow run.
    pub async fn workflow_run(
        &self,
        owner: &str,
        repo: &str,
        run_id: u64,
    ) -> Result<Value, GitHubError> {
        self.get_json(&run_address(owner, repo, run_id)).await
    }

    /// Runs a run again, or cancels it.
    pub async fn change_run(
        &self,
        owner: &str,
        repo: &str,
        run_id: u64,
        action: RunAction,
    ) -> Result<(), GitHubError> {
        let step = match action {
            RunAction::Rerun => "rerun",
            RunAction::RerunFailed => "rerun-failed-jobs",
            RunAction::Cancel => "cancel",
        };
        self.change(
            Method::POST,
            &run_address(owner, repo, run_id).and(step),
            None::<&Value>,
        )
        .await?;
        Ok(())
    }

    /// Every job of a run, from every page.
    pub async fn run_jobs(
        &self,
        owner: &str,
        repo: &str,
        run_id: u64,
    ) -> Result<JobList, GitHubError> {
        let address = run_address(owner, repo, run_id)
            .and("jobs")
            .with("per_page", 100);
        let jobs = self.get_all_pages_of(&address, "jobs").await?;
        Ok(JobList {
            total_count: count(i64::try_from(jobs.len()).unwrap_or(i64::MAX)),
            jobs,
            restricted: None,
        })
    }

    pub async fn run_artifacts(
        &self,
        owner: &str,
        repo: &str,
        run_id: u64,
    ) -> Result<ArtifactList, GitHubError> {
        let list = self
            .get_json(&run_address(owner, repo, run_id).and("artifacts"))
            .await?;
        Ok(ArtifactList::from_github(list))
    }

    /// A job's whole log, from the signed address that GitHub sends it to, which never
    /// gets the token. `None` when GitHub gave no address or the log couldn't be fetched
    /// from there.
    pub async fn job_log_text(
        &self,
        owner: &str,
        repo: &str,
        job_id: u64,
    ) -> Result<Option<String>, GitHubError> {
        let address = actions_address(owner, repo)
            .and("jobs")
            .and(&job_id.to_string())
            .and("logs");
        let Some(url) = self.redirect(&address).await? else {
            return Ok(None);
        };
        Ok(self
            .github()
            .download(&url)
            .await?
            .map(|bytes| String::from_utf8_lossy(&bytes).into_owned()))
    }

    /// The signed address of an artifact's zip. `None` when GitHub gave none.
    pub async fn artifact_download(
        &self,
        owner: &str,
        repo: &str,
        artifact_id: u64,
    ) -> Result<Option<ArtifactDownload>, GitHubError> {
        let address = actions_address(owner, repo)
            .and("artifacts")
            .and(&artifact_id.to_string())
            .and("zip");
        Ok(self
            .redirect(&address)
            .await?
            .map(|download_url| ArtifactDownload { download_url }))
    }

    /// Starts a workflow by hand, on a branch or tag.
    pub async fn dispatch_workflow(
        &self,
        owner: &str,
        repo: &str,
        workflow_id: u64,
        git_ref: &str,
        inputs: &BTreeMap<String, String>,
    ) -> Result<(), GitHubError> {
        let address = actions_address(owner, repo)
            .and("workflows")
            .and(&workflow_id.to_string())
            .and("dispatches");
        /// In the order Octokit sent it.
        #[derive(Serialize)]
        struct Body<'a> {
            #[serde(rename = "ref")]
            git_ref: &'a str,
            inputs: &'a BTreeMap<String, String>,
        }
        let body = Body { git_ref, inputs };
        self.change(Method::POST, &address, Some(&body)).await?;
        Ok(())
    }

    pub async fn environments(
        &self,
        owner: &str,
        repo: &str,
    ) -> Result<EnvironmentList, GitHubError> {
        let list = self
            .get_json(&repo_address(owner, repo).and("environments"))
            .await?;
        Ok(EnvironmentList::from_github(list))
    }

    pub async fn runners(&self, owner: &str, repo: &str) -> Result<RunnerList, GitHubError> {
        match self
            .get_json(&actions_address(owner, repo).and("runners"))
            .await
        {
            Ok(list) => Ok(RunnerList::from_github(list)),
            Err(failure) if is_hidden(&failure) => Ok(RunnerList::restricted()),
            Err(failure) => Err(failure),
        }
    }

    pub async fn secrets(&self, owner: &str, repo: &str) -> Result<SecretList, GitHubError> {
        match self
            .get_json(&actions_address(owner, repo).and("secrets"))
            .await
        {
            Ok(list) => Ok(SecretList::from_github(list)),
            Err(failure) if is_hidden(&failure) => Ok(SecretList::restricted()),
            Err(failure) => Err(failure),
        }
    }

    /// Saves a secret, sealed with the repo's public key so that only GitHub can open it.
    pub async fn save_secret(
        &self,
        owner: &str,
        repo: &str,
        name: &str,
        value: &str,
    ) -> Result<(), GitHubError> {
        let secrets = actions_address(owner, repo).and("secrets");
        let key: RepoPublicKey = self.get_json(&secrets.clone().and("public-key")).await?;
        let body = json!({ "encrypted_value": seal(&key.key, value)?, "key_id": key.key_id });
        self.change(Method::PUT, &secrets.and(name), Some(&body))
            .await?;
        Ok(())
    }

    pub async fn delete_secret(
        &self,
        owner: &str,
        repo: &str,
        name: &str,
    ) -> Result<(), GitHubError> {
        let address = actions_address(owner, repo).and("secrets").and(name);
        self.change(Method::DELETE, &address, None::<&Value>)
            .await?;
        Ok(())
    }

    pub async fn variables(&self, owner: &str, repo: &str) -> Result<VariableList, GitHubError> {
        match self
            .get_json(&actions_address(owner, repo).and("variables"))
            .await
        {
            Ok(list) => Ok(VariableList::from_github(list)),
            Err(failure) if is_hidden(&failure) => Ok(VariableList::restricted()),
            Err(failure) => Err(failure),
        }
    }

    pub async fn create_variable(
        &self,
        owner: &str,
        repo: &str,
        name: &str,
        value: &str,
    ) -> Result<(), GitHubError> {
        let address = actions_address(owner, repo).and("variables");
        let body = json!({ "name": name, "value": value });
        self.change(Method::POST, &address, Some(&body)).await?;
        Ok(())
    }

    pub async fn update_variable(
        &self,
        owner: &str,
        repo: &str,
        name: &str,
        value: &str,
    ) -> Result<(), GitHubError> {
        let address = actions_address(owner, repo).and("variables").and(name);
        let body = json!({ "value": value });
        self.change(Method::PATCH, &address, Some(&body)).await?;
        Ok(())
    }

    pub async fn delete_variable(
        &self,
        owner: &str,
        repo: &str,
        name: &str,
    ) -> Result<(), GitHubError> {
        let address = actions_address(owner, repo).and("variables").and(name);
        self.change(Method::DELETE, &address, None::<&Value>)
            .await?;
        Ok(())
    }
}

fn run_address(owner: &str, repo: &str, run_id: u64) -> Address {
    actions_address(owner, repo)
        .and("runs")
        .and(&run_id.to_string())
}

#[cfg(test)]
mod tests {
    use crypto_box::SecretKey;

    use super::*;

    #[test]
    fn seals_a_value_that_the_private_key_opens() {
        let secret = SecretKey::generate(&mut OsRng);
        let public = BASE64_STANDARD.encode(secret.public_key().as_bytes());

        let sealed = BASE64_STANDARD
            .decode(seal(&public, "hunter2").unwrap())
            .unwrap();
        assert_eq!(secret.unseal(&sealed).unwrap(), b"hunter2");
    }

    #[test]
    fn refuses_a_key_that_is_not_32_bytes() {
        assert!(seal("c2hvcnQ=", "hunter2").is_err());
    }

    #[test]
    fn counts_and_cuts_lines_as_javascript_splits_them() {
        assert_eq!(
            job_log("one\ntwo\nthree\n", 0),
            JobLog {
                content: "one\ntwo\nthree\n".to_owned(),
                total_lines: 4
            }
        );
        assert_eq!(job_log("one\ntwo\nthree", 2).content, "two\nthree");
        assert_eq!(job_log("one", 5).content, "one");
    }

    #[test]
    fn reads_only_whole_numbers_from_1_as_ids() {
        assert_eq!(parse_id("7123456789"), Some(7_123_456_789));
        assert_eq!(parse_id("0"), None);
        assert_eq!(parse_id("latest"), None);
        assert_eq!(parse_id("+5"), None);
        assert_eq!(WorkflowId::Number(3.0).parse(), Some(3));
        assert_eq!(WorkflowId::Number(3.5).parse(), None);
        assert_eq!(WorkflowId::Text("3".to_owned()).parse(), Some(3));
    }
}
