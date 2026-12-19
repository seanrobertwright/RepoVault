//! `GET /api/trending`: GitHub's trending repos, with the ones recommended for the user.

use std::{collections::HashMap, sync::Arc};

use axum::{
    Json,
    extract::{FromRef, Query, State},
    http::StatusCode,
    response::IntoResponse,
};
use repovault_core::{
    Ai, Database, TrendingCache, TrendingQuery, TrendingSources, date::Timestamp,
};

use crate::{
    github_handler::{CodeState, as_user_or_403, failed},
    vault::{Answer, User, error},
};

/// What the trending handler needs.
#[derive(Clone)]
pub(crate) struct TrendingState {
    pub code: CodeState,
    pub ai: Ai,
    pub cache: Arc<TrendingCache>,
}

impl FromRef<TrendingState> for Database {
    fn from_ref(state: &TrendingState) -> Self {
        state.code.database.clone()
    }
}

/// `GET /api/trending?window&language&sort&refresh&limit&recommendedLimit&recentlyViewed`:
/// the user's kept answer of the last five minutes, or GitHub's trending repos ranked for
/// them. GitHub's search rate limit is an answer of its own, with status 200.
pub(crate) async fn trending(
    State(state): State<TrendingState>,
    user: User,
    Query(parameters): Query<HashMap<String, String>>,
) -> Answer {
    let github = as_user_or_403(&state.code, &user).await?;
    let query = TrendingQuery::read(&parameters)
        .map_err(|invalid| error(StatusCode::BAD_REQUEST, &invalid.to_string()))?;
    let sources = TrendingSources {
        database: &state.code.database,
        ai: &state.ai,
        github: &github,
        cache: &state.cache,
    };
    match repovault_core::trending(&sources, &user.0, &query, Timestamp::now()).await {
        Ok(answer) => Ok(Json(answer).into_response()),
        Err(failure) => Err(failed(failure)),
    }
}
