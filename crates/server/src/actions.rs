//! GitHub Actions with the signed-in user's token: workflows, runs, jobs, logs, artifacts,
//! runners, environments, manual runs, secrets and variables.
//!
//! Each handler first checks that the user has a GitHub token, as the Next.js handlers
//! did, and then reads its parameters. IDs in the path are whole numbers from 1, checked
//! before they reach GitHub.

use std::collections::BTreeMap;

use axum::{
    Json,
    body::Bytes,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use repovault_core::{
    actions::{self, ActionsValue, RunAction, RunChange, RunFilters, WorkflowDispatch},
    non_empty,
};
use serde::Deserialize;

use crate::{
    code::{CodeState, as_user, bad_request, failed, number},
    vault::{Answer, Body, User, error, success},
};

#[derive(Deserialize)]
pub(crate) struct RepoQuery {
    owner: Option<String>,
    repo: Option<String>,
    name: Option<String>,
    branch: Option<String>,
    event: Option<String>,
    status: Option<String>,
    workflow_id: Option<String>,
    page: Option<String>,
    per_page: Option<String>,
    tail: Option<String>,
}

impl RepoQuery {
    fn repo(&self) -> Option<(&str, &str)> {
        Some((
            non_empty(self.owner.as_deref())?,
            non_empty(self.repo.as_deref())?,
        ))
    }
}

/// The owner and repo of the query, or the Next.js handler's answer without them.
fn repo<'q>(query: &'q RepoQuery, message: &str) -> Result<(&'q str, &'q str), Response> {
    query.repo().ok_or_else(|| bad_request(message))
}

// The two messages differ only in punctuation because each keeps the exact message of
// the Next.js handlers it replaced, which the contract cases record.

/// The workflows, runs, environments, runners, secrets and variables lists' message.
const OWNER_AND_REPO: &str = "owner and repo required";
/// The message of the handlers under a run, job or artifact ID.
const OWNER_REPO: &str = "owner, repo required";

/// The ID in the path, or a `400` naming it.
fn id(text: &str, name: &str) -> Result<u64, Response> {
    actions::parse_id(text)
        .ok_or_else(|| bad_request(&format!("{name} must be a whole number from 1")))
}

fn json<T: serde::Serialize>(answer: T) -> Answer {
    Ok(Json(answer).into_response())
}

/// `GET /api/github/actions/workflows?owner&repo`
pub(crate) async fn workflows(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_AND_REPO)?;
    github
        .workflows(owner, repo)
        .await
        .map_err(failed)
        .and_then(json)
}

/// `GET /api/github/actions/runs?owner&repo[&workflow_id][&branch][&event][&status][&page][&per_page]`
pub(crate) async fn runs(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_AND_REPO)?;
    let workflow_id = match non_empty(query.workflow_id.as_deref()) {
        None => None,
        Some(text) => Some(id(text, "workflow_id")?),
    };
    let Some(page) = number(query.page.clone(), 1, 1, u32::MAX) else {
        return Err(bad_request("page must be a whole number from 1"));
    };
    let Some(per_page) = number(query.per_page.clone(), 20, 1, 100) else {
        return Err(bad_request("per_page must be a whole number from 1 to 100"));
    };
    let filters = RunFilters {
        workflow_id,
        branch: non_empty(query.branch.as_deref()),
        event: non_empty(query.event.as_deref()),
        status: non_empty(query.status.as_deref()),
        page,
        per_page,
    };
    github
        .workflow_runs(owner, repo, &filters)
        .await
        .map_err(failed)
        .and_then(json)
}

/// `GET /api/github/actions/runs/{runId}?owner&repo`: GitHub's workflow run.
pub(crate) async fn run(
    State(state): State<CodeState>,
    user: User,
    Path(run_id): Path<String>,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_REPO)?;
    let run_id = id(&run_id, "runId")?;
    github
        .workflow_run(owner, repo, run_id)
        .await
        .map_err(failed)
        .and_then(json)
}

/// `POST /api/github/actions/runs/{runId}?owner&repo`: runs it again, or cancels it. An
/// empty body runs it again.
pub(crate) async fn change_run(
    State(state): State<CodeState>,
    user: User,
    Path(run_id): Path<String>,
    Query(query): Query<RepoQuery>,
    body: Bytes,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_REPO)?;
    let run_id = id(&run_id, "runId")?;
    let change: RunChange = if body.iter().all(u8::is_ascii_whitespace) {
        RunChange::default()
    } else {
        let body: serde_json::Value = serde_json::from_slice(&body)
            .map_err(|_| error(StatusCode::BAD_REQUEST, "Invalid request body"))?;
        serde_json::from_value(body)
            .map_err(|_| bad_request("action must be one of: rerun, rerun-failed, cancel"))?
    };
    let action = change.action.unwrap_or(RunAction::Rerun);
    github
        .change_run(owner, repo, run_id, action)
        .await
        .map_err(failed)?;
    Ok(success())
}

/// `GET /api/github/actions/runs/{runId}/jobs?owner&repo`: every job of the run.
pub(crate) async fn run_jobs(
    State(state): State<CodeState>,
    user: User,
    Path(run_id): Path<String>,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_REPO)?;
    let run_id = id(&run_id, "runId")?;
    github
        .run_jobs(owner, repo, run_id)
        .await
        .map_err(failed)
        .and_then(json)
}

/// `GET /api/github/actions/runs/{runId}/artifacts?owner&repo`
pub(crate) async fn run_artifacts(
    State(state): State<CodeState>,
    user: User,
    Path(run_id): Path<String>,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_REPO)?;
    let run_id = id(&run_id, "runId")?;
    github
        .run_artifacts(owner, repo, run_id)
        .await
        .map_err(failed)
        .and_then(json)
}

/// `GET /api/github/actions/jobs/{jobId}/logs?owner&repo[&tail]`: a job's log, or its last
/// `tail` lines. A long log can pass the desktop app's 50 MB limit for a response; see
/// `repovault_core::actions`.
pub(crate) async fn job_log(
    State(state): State<CodeState>,
    user: User,
    Path(job_id): Path<String>,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_REPO)?;
    let job_id = id(&job_id, "jobId")?;
    let Some(tail) = number(query.tail.clone(), 0, 0, u32::MAX) else {
        return Err(bad_request("tail must be a whole number"));
    };
    match github.job_log_text(owner, repo, job_id).await {
        Ok(Some(log)) => json(actions::job_log(
            &log,
            usize::try_from(tail).unwrap_or(usize::MAX),
        )),
        Ok(None) => Err(error(
            StatusCode::BAD_GATEWAY,
            "Couldn't download the job log",
        )),
        Err(failure) => Err(failed(failure)),
    }
}

/// `GET /api/github/actions/artifacts/{artifactId}?owner&repo`: the signed address of the
/// artifact's zip, which the browser downloads from GitHub.
pub(crate) async fn artifact(
    State(state): State<CodeState>,
    user: User,
    Path(artifact_id): Path<String>,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_REPO)?;
    let artifact_id = id(&artifact_id, "artifactId")?;
    match github.artifact_download(owner, repo, artifact_id).await {
        Ok(Some(download)) => json(download),
        Ok(None) => Err(error(
            StatusCode::BAD_GATEWAY,
            "GitHub returned no download address",
        )),
        Err(failure) => Err(failed(failure)),
    }
}

/// `POST /api/github/actions/dispatch`: starts a workflow by hand.
pub(crate) async fn dispatch(
    State(state): State<CodeState>,
    user: User,
    Body(body): Body<WorkflowDispatch>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let required = || bad_request("owner, repo, workflow_id, ref required");
    let (Some(owner), Some(repo), Some(workflow_id), Some(git_ref)) = (
        non_empty(body.owner.as_deref()),
        non_empty(body.repo.as_deref()),
        body.workflow_id.as_ref(),
        non_empty(body.git_ref.as_deref()),
    ) else {
        return Err(required());
    };
    if matches!(workflow_id, actions::WorkflowId::Text(text) if text.is_empty()) {
        return Err(required());
    }
    let Some(workflow_id) = workflow_id.parse() else {
        return Err(bad_request("workflow_id must be a whole number from 1"));
    };
    let inputs = body.inputs.clone().unwrap_or_else(BTreeMap::new);
    github
        .dispatch_workflow(owner, repo, workflow_id, git_ref, &inputs)
        .await
        .map_err(failed)?;
    Ok(success())
}

/// `GET /api/github/actions/environments?owner&repo`
pub(crate) async fn environments(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_AND_REPO)?;
    github
        .environments(owner, repo)
        .await
        .map_err(failed)
        .and_then(json)
}

/// `GET /api/github/actions/runners?owner&repo`
pub(crate) async fn runners(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_AND_REPO)?;
    github
        .runners(owner, repo)
        .await
        .map_err(failed)
        .and_then(json)
}

/// `GET /api/github/actions/secrets?owner&repo`: the names of the repo's secrets.
pub(crate) async fn secrets(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_AND_REPO)?;
    github
        .secrets(owner, repo)
        .await
        .map_err(failed)
        .and_then(json)
}

/// The owner, repo, name and value of a secret or variable request.
struct NamedValue<'b> {
    owner: &'b str,
    repo: &'b str,
    name: &'b str,
    value: &'b str,
}

/// A secret's request. Its value may not be empty.
fn secret_value(body: &ActionsValue) -> Result<NamedValue<'_>, Response> {
    named_value(body, non_empty(body.value.as_deref()))
}

/// A variable's request. Its value may be empty.
fn variable_value(body: &ActionsValue) -> Result<NamedValue<'_>, Response> {
    named_value(body, body.value.as_deref())
}

/// The body's owner, repo and name with `value`, or the Next.js handler's answer when
/// one is missing.
fn named_value<'b>(
    body: &'b ActionsValue,
    value: Option<&'b str>,
) -> Result<NamedValue<'b>, Response> {
    match (
        non_empty(body.owner.as_deref()),
        non_empty(body.repo.as_deref()),
        non_empty(body.name.as_deref()),
        value,
    ) {
        (Some(owner), Some(repo), Some(name), Some(value)) => Ok(NamedValue {
            owner,
            repo,
            name,
            value,
        }),
        _ => Err(bad_request("owner, repo, name, value required")),
    }
}

/// The owner, repo and name of a query, as for a delete.
fn named(query: &RepoQuery) -> Result<(&str, &str, &str), Response> {
    match (query.repo(), non_empty(query.name.as_deref())) {
        (Some((owner, repo)), Some(name)) => Ok((owner, repo, name)),
        _ => Err(bad_request("owner, repo, name required")),
    }
}

/// `PUT /api/github/actions/secrets`: saves a secret, sealed for GitHub.
pub(crate) async fn save_secret(
    State(state): State<CodeState>,
    user: User,
    Body(body): Body<ActionsValue>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let NamedValue {
        owner,
        repo,
        name,
        value,
    } = secret_value(&body)?;
    github
        .save_secret(owner, repo, name, value)
        .await
        .map_err(failed)?;
    Ok(success())
}

/// `DELETE /api/github/actions/secrets?owner&repo&name`
pub(crate) async fn delete_secret(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo, name) = named(&query)?;
    github
        .delete_secret(owner, repo, name)
        .await
        .map_err(failed)?;
    Ok(success())
}

/// `GET /api/github/actions/variables?owner&repo`
pub(crate) async fn variables(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo) = repo(&query, OWNER_AND_REPO)?;
    github
        .variables(owner, repo)
        .await
        .map_err(failed)
        .and_then(json)
}

/// `POST /api/github/actions/variables`
pub(crate) async fn create_variable(
    State(state): State<CodeState>,
    user: User,
    Body(body): Body<ActionsValue>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let NamedValue {
        owner,
        repo,
        name,
        value,
    } = variable_value(&body)?;
    github
        .create_variable(owner, repo, name, value)
        .await
        .map_err(failed)?;
    Ok(success())
}

/// `PATCH /api/github/actions/variables`
pub(crate) async fn update_variable(
    State(state): State<CodeState>,
    user: User,
    Body(body): Body<ActionsValue>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let NamedValue {
        owner,
        repo,
        name,
        value,
    } = variable_value(&body)?;
    github
        .update_variable(owner, repo, name, value)
        .await
        .map_err(failed)?;
    Ok(success())
}

/// `DELETE /api/github/actions/variables?owner&repo&name`
pub(crate) async fn delete_variable(
    State(state): State<CodeState>,
    user: User,
    Query(query): Query<RepoQuery>,
) -> Answer {
    let github = as_user(&state, &user).await?;
    let (owner, repo, name) = named(&query)?;
    github
        .delete_variable(owner, repo, name)
        .await
        .map_err(failed)?;
    Ok(success())
}
