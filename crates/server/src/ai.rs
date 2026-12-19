//! `/api/settings/ai`, `/api/settings/ai/usage`, `/api/ai/spend`, `/api/ai/chat`,
//! `/api/ai/search` and `/api/ai/cli-status`: each user's AI settings, usage and spend,
//! single answers, AI search of their own embeddings, and whether the providers that run
//! programs on this computer can answer.

use axum::{
    Json,
    extract::{FromRef, Query, State},
    http::{HeaderValue, StatusCode, header::RETRY_AFTER},
    response::{IntoResponse, Response},
};
use repovault_core::{
    Ai, AiSearch, AiSearchError, AiSettingsChange, AnswerError, CliError, Database, ProviderError,
    Question, SaveError, UsageRange, date::Timestamp,
};
use serde::Deserialize;

use crate::vault::{Answer, Body, OrServerError, User, error, non_empty, server_error, success};

/// What the AI handlers need.
#[derive(Clone)]
pub(crate) struct AiState {
    pub database: Database,
    pub ai: Ai,
}

impl FromRef<AiState> for Database {
    fn from_ref(state: &AiState) -> Self {
        state.database.clone()
    }
}

/// `GET /api/settings/ai`: the user's provider, model, address and features, and whether
/// they have a key. Never the key itself.
pub(crate) async fn settings(State(state): State<AiState>, User(user): User) -> Answer {
    let settings = state.ai.settings(&user).await.or_500()?;
    Ok(Json(settings).into_response())
}

/// `PUT /api/settings/ai`: saves the fields the body has, in the user's own settings. The
/// key is encrypted.
pub(crate) async fn save(
    State(state): State<AiState>,
    User(user): User,
    Body(change): Body<AiSettingsChange>,
) -> Answer {
    match state.ai.save_settings(&user, &change).await {
        Ok(()) => Ok(success()),
        Err(SaveError::Database(failure)) => Err(server_error(&failure)),
        Err(refused) => Err(error(StatusCode::BAD_REQUEST, &refused.to_string())),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UsageQuery {
    start_date: Option<String>,
    end_date: Option<String>,
}

/// `GET /api/settings/ai/usage?startDate=&endDate=`: the user's latest AI calls and their
/// totals. Either date can be left out.
pub(crate) async fn usage(
    State(state): State<AiState>,
    User(user): User,
    Query(query): Query<UsageQuery>,
) -> Answer {
    let date = |text: Option<String>, name: &str| -> Result<Option<Timestamp>, Response> {
        non_empty(text)
            .map(|text| text.parse::<Timestamp>())
            .transpose()
            .map_err(|_| {
                let message = format!("{name} must be a date, such as 2026-03-01T09:30:00Z");
                error(StatusCode::BAD_REQUEST, &message)
            })
    };
    let range = UsageRange {
        start: date(query.start_date, "startDate")?,
        end: date(query.end_date, "endDate")?,
    };
    let usage = state.database.ai_usage(&user, range).await.or_500()?;
    Ok(Json(usage).into_response())
}

/// `GET /api/ai/spend`: what the user's own AI calls cost in the last day, and their
/// daily limit.
pub(crate) async fn spend(State(state): State<AiState>, User(user): User) -> Answer {
    let spend = state
        .database
        .ai_spend(&user, Timestamp::now())
        .await
        .or_500()?;
    Ok(Json(spend).into_response())
}

/// `POST /api/ai/chat`: one answer from the user's provider. Records what it cost to the
/// user.
pub(crate) async fn chat(
    State(state): State<AiState>,
    User(user): User,
    Body(question): Body<Question>,
) -> Answer {
    match state.ai.answer(&user, &question).await {
        Ok(answer) => Ok(Json(answer).into_response()),
        Err(AnswerError::Database(failure)) => Err(server_error(&failure)),
        Err(AnswerError::Provider(failure)) => Err(provider_failure(failure)),
        Err(AnswerError::Cli(failure)) => Err(cli_failure(&failure)),
        Err(refused) => Err(error(StatusCode::BAD_REQUEST, &refused.to_string())),
    }
}

#[derive(Deserialize)]
pub(crate) struct StatusQuery {
    refresh: Option<String>,
}

/// `GET /api/ai/cli-status?refresh=true`: whether each provider that runs a program on
/// this computer can answer, and the exact command that fixes it when it can't. Checked
/// again with `refresh`, or once the last check is a minute old. There are no sign-in
/// endpoints: the user runs the command.
pub(crate) async fn cli_status(
    State(state): State<AiState>,
    User(_user): User,
    Query(query): Query<StatusQuery>,
) -> Answer {
    let refresh = match query.refresh.as_deref() {
        None | Some("false") => false,
        Some("true") => true,
        Some(_) => {
            return Err(error(
                StatusCode::BAD_REQUEST,
                "refresh must be true or false",
            ));
        }
    };
    Ok(Json(state.ai.cli_statuses(refresh).await).into_response())
}

/// `POST /api/ai/search`: the user's own content closest to the query, closest first. The
/// user's provider makes the query's embedding, and the call is recorded to the user.
pub(crate) async fn search(
    State(state): State<AiState>,
    User(user): User,
    Body(search): Body<AiSearch>,
) -> Answer {
    match state.ai.search(&user, &search).await {
        Ok(results) => Ok(Json(results).into_response()),
        Err(AiSearchError::Database(failure)) => Err(server_error(&failure)),
        Err(AiSearchError::Answer(AnswerError::Provider(failure))) => {
            Err(provider_failure(failure))
        }
        Err(AiSearchError::Answer(AnswerError::Cli(failure))) => Err(cli_failure(&failure)),
        Err(refused) => Err(error(StatusCode::BAD_REQUEST, &refused.to_string())),
    }
}

/// A typed answer for each way a provider can fail, so the UI can say whether to wait or
/// to switch.
fn provider_failure(failure: ProviderError) -> Response {
    let status = match &failure {
        ProviderError::RateLimited { .. } => StatusCode::TOO_MANY_REQUESTS,
        ProviderError::TimedOut => StatusCode::GATEWAY_TIMEOUT,
        ProviderError::Unreachable
        | ProviderError::Refused { .. }
        | ProviderError::BadOutput
        | ProviderError::Stopped(_) => StatusCode::BAD_GATEWAY,
    };
    let mut response = error(status, &failure.to_string());
    if let ProviderError::RateLimited {
        retry_after: Some(retry_after),
    } = failure
        && let Ok(value) = HeaderValue::from_str(&retry_after)
    {
        response.headers_mut().insert(RETRY_AFTER, value);
    }
    response
}

/// A typed answer for each way a program can fail. Nothing is retried.
pub(crate) fn cli_failure(failure: &CliError) -> Response {
    error(cli_failure_status(failure), &failure.to_string())
}

/// The status that answers each way a program can fail.
pub(crate) fn cli_failure_status(failure: &CliError) -> StatusCode {
    match failure {
        CliError::RateLimited(_) => StatusCode::TOO_MANY_REQUESTS,
        CliError::TimedOut(_) => StatusCode::GATEWAY_TIMEOUT,
        CliError::Busy(_) | CliError::Cancelled(_) => StatusCode::SERVICE_UNAVAILABLE,
        CliError::BadOutput(_) | CliError::UsedOwnTool(_) => StatusCode::BAD_GATEWAY,
        CliError::NotInstalled(_)
        | CliError::NotSignedIn(_)
        | CliError::Unusable(_)
        | CliError::Off(_) => StatusCode::BAD_REQUEST,
    }
}
