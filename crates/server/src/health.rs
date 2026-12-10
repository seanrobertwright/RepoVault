use std::time::Duration;

use axum::{Json, extract::State, http::StatusCode};
use repovault_core::Database;
use tokio::time::timeout;

use crate::api::{Health, HealthStatus};

const DATABASE_LIMIT: Duration = Duration::from_secs(3);

/// Says whether the database answers. An open [`Database`] has already been migrated.
pub async fn healthz(State(database): State<Database>) -> (StatusCode, Json<Health>) {
    let (code, status) = match timeout(DATABASE_LIMIT, database.check()).await {
        Ok(Ok(())) => (StatusCode::OK, HealthStatus::Ok),
        failure => {
            tracing::error!(?failure, "The database didn't answer");
            (StatusCode::SERVICE_UNAVAILABLE, HealthStatus::Unavailable)
        }
    };
    (code, Json(Health { status }))
}
