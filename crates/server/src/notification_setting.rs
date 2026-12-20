//! `/api/settings/notifications`, on desktop only: whether the app tells the signed-in
//! user, with a Windows notification, when long work ends while they are in another
//! window.

use axum::{Json, extract::State, response::IntoResponse};
use repovault_core::{Database, NotificationSetting};

use crate::vault::{Answer, Body, OrServerError, User};

/// `GET /api/settings/notifications`: the user's setting, on unless they turned it off.
pub(crate) async fn get(State(database): State<Database>, User(user): User) -> Answer {
    let setting = database.notification_setting(&user).await.or_500()?;
    Ok(Json(setting).into_response())
}

/// `PUT /api/settings/notifications`: saves `{ "enabled": true | false }`, and answers
/// with it. Any other body is refused with a `400`.
pub(crate) async fn change(
    State(database): State<Database>,
    User(user): User,
    Body(setting): Body<NotificationSetting>,
) -> Answer {
    database
        .change_notification_setting(&user, setting)
        .await
        .or_500()?;
    Ok(Json(setting).into_response())
}
