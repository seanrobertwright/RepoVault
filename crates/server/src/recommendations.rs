//! Recommendations: the user's feedback on recommended repos, and the ones they dismissed.

use axum::{
    Json,
    extract::State,
    response::{IntoResponse, Response},
};
use repovault_core::{Database, NewFeedback, RecommendedRepo};

use crate::{
    saved_repos::{bad_request, text},
    vault::{Answer, Body, OrServerError, User, success},
};

/// `POST /api/feedback`: thumbs up or down on a recommended repo, in place of earlier
/// feedback.
pub(crate) async fn give_feedback(
    State(database): State<Database>,
    User(user): User,
    Body(body): Body<NewFeedback>,
) -> Answer {
    let feedback =
        text(body.feedback.as_ref()).filter(|feedback| matches!(*feedback, "up" | "down"));
    let (Some(repo), Some(feedback)) = (text(body.repo_full_name.as_ref()), feedback) else {
        return Err(bad_request(
            "Invalid request. Need repoFullName and feedback ('up'|'down').",
        ));
    };
    let saved = database
        .give_feedback(&user, repo, feedback)
        .await
        .or_500()?;
    Ok(Json(saved).into_response())
}

/// The repo that the body names, or the answer for a body without one.
fn repo_named(body: &RecommendedRepo) -> Result<&str, Response> {
    text(body.repo_full_name.as_ref()).ok_or_else(|| bad_request("repoFullName required"))
}

/// `DELETE /api/feedback`: removes the user's feedback on a repo.
pub(crate) async fn remove_feedback(
    State(database): State<Database>,
    User(user): User,
    Body(body): Body<RecommendedRepo>,
) -> Answer {
    database
        .remove_feedback(&user, repo_named(&body)?)
        .await
        .or_500()?;
    Ok(success())
}

/// `POST /api/dismissed`: dismisses a recommended repo.
pub(crate) async fn dismiss(
    State(database): State<Database>,
    User(user): User,
    Body(body): Body<RecommendedRepo>,
) -> Answer {
    let dismissal = database.dismiss(&user, repo_named(&body)?).await.or_500()?;
    Ok(Json(dismissal).into_response())
}

/// `DELETE /api/dismissed`: brings back a dismissed repo.
pub(crate) async fn undismiss(
    State(database): State<Database>,
    User(user): User,
    Body(body): Body<RecommendedRepo>,
) -> Answer {
    database
        .undismiss(&user, repo_named(&body)?)
        .await
        .or_500()?;
    Ok(success())
}
