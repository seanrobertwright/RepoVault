//! `/api/settings/sync`: the signed-in user's settings, which syncing and many pages read.

use axum::{Json, extract::State, http::StatusCode, response::IntoResponse};
use repovault_core::{Database, SettingsChange};
use serde_json::Value;

use crate::vault::{Answer, Body, OrServerError, User, error};

/// `GET /api/settings/sync`: the user's settings, or the defaults.
pub(crate) async fn get(State(database): State<Database>, User(user): User) -> Answer {
    let settings = database.user_settings(&user).await.or_500()?;
    Ok(Json(settings).into_response())
}

/// `PUT /api/settings/sync`: changes the settings in the body, and answers with all of
/// them. See [`SettingsChange::read`] for what is left out and what is refused.
pub(crate) async fn change(
    State(database): State<Database>,
    User(user): User,
    Body(body): Body<Value>,
) -> Answer {
    let change = SettingsChange::read(&body)
        .map_err(|invalid| error(StatusCode::BAD_REQUEST, &invalid.to_string()))?;
    let settings = database
        .change_user_settings(&user, &change)
        .await
        .or_500()?;
    Ok(Json(settings).into_response())
}
