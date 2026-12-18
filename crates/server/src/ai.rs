//! `/api/settings/ai`, `/api/settings/ai/usage`, `/api/ai/spend`, `/api/ai/chat` and
//! `/api/ai/search`: each user's AI settings, usage and spend, single answers, and AI search
//! of their own embeddings.

use axum::{
    Json,
    extract::{FromRef, Query, State},
    http::{HeaderValue, StatusCode, header::RETRY_AFTER},
    response::{IntoResponse, Response},
};
use repovault_core::{
    Ai, AiSearch, AiSearchError, AiSettingsChange, AnswerError, Database, ProviderError, Question,
    SaveError, UsageRange, date::Timestamp,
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
        Err(refused) => Err(error(StatusCode::BAD_REQUEST, &refused.to_string())),
    }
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
        Err(AiSearchError::Answer(AnswerError::Database(failure))) => Err(server_error(&failure)),
        Err(AiSearchError::Answer(AnswerError::Provider(failure))) => {
            Err(provider_failure(failure))
        }
        Err(refused) => Err(error(StatusCode::BAD_REQUEST, &refused.to_string())),
    }
}

/// A typed answer for each way a provider can fail, so the UI can say whether to wait or
/// to switch.
fn provider_failure(failure: ProviderError) -> Response {
    match failure {
        ProviderError::RateLimited { retry_after } => {
            let mut response = error(
                StatusCode::TOO_MANY_REQUESTS,
                "The AI provider is limiting requests. Try again later.",
            );
            if let Some(value) = retry_after.and_then(|value| HeaderValue::from_str(&value).ok()) {
                response.headers_mut().insert(RETRY_AFTER, value);
            }
            response
        }
        ProviderError::TimedOut => error(
            StatusCode::GATEWAY_TIMEOUT,
            "The AI provider didn't answer in time.",
        ),
        ProviderError::Unreachable => {
            error(StatusCode::BAD_GATEWAY, "The AI provider can't be reached.")
        }
        ProviderError::Refused { status, message } => error(
            StatusCode::BAD_GATEWAY,
            &format!("The AI provider answered {status}: {message}"),
        ),
        ProviderError::BadOutput => error(
            StatusCode::BAD_GATEWAY,
            "The AI provider's answer can't be read.",
        ),
    }
}
