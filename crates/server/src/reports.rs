//! `/api/security/reports`: starting a security scan, following it, and listing, opening
//! and deleting reports. `/api/security/scan-local-skills`: scanning the skills installed
//! in the home folder.

use axum::{
    Json,
    extract::{FromRef, Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
};
use repovault_core::{
    Database,
    security::{NewScan, ReportFilters, Scans, Started},
};
use serde::Deserialize;

use crate::{
    api::ScanStarted,
    vault::{Answer, Body, OrServerError, User, error, success},
};

const NO_REPORT: &str = "Report not found";

#[derive(Clone)]
pub(crate) struct ReportsState {
    pub database: Database,
    pub scans: Scans,
}

impl FromRef<ReportsState> for Database {
    fn from_ref(state: &ReportsState) -> Self {
        state.database.clone()
    }
}

#[derive(Deserialize)]
pub(crate) struct ListQuery {
    search: Option<String>,
    status: Option<String>,
    age: Option<String>,
    sort: Option<String>,
}

/// `GET /api/security/reports`: the user's reports, filtered and sorted. It never changes
/// a report: stuck scans are cleaned up in the background.
pub(crate) async fn list(
    State(state): State<ReportsState>,
    User(user): User,
    Query(query): Query<ListQuery>,
) -> Answer {
    let filters = ReportFilters {
        search: query.search,
        status: query.status,
        age: query.age,
        sort: query.sort,
    };
    let reports = state
        .database
        .security_reports(&user, &filters)
        .await
        .or_500()?;
    Ok(Json(reports).into_response())
}

/// `POST /api/security/reports`: starts a scan, which runs in the background. A user has
/// at most two running.
pub(crate) async fn create(
    State(state): State<ReportsState>,
    User(user): User,
    Body(new): Body<NewScan>,
) -> Answer {
    match state.scans.begin(&user, new).await.or_500()? {
        Started::Scan(id) => Ok((StatusCode::CREATED, Json(ScanStarted { id })).into_response()),
        Started::TooMany => Err(error(
            StatusCode::TOO_MANY_REQUESTS,
            "Maximum concurrent reports reached. Wait for current scans to finish.",
        )),
        Started::Invalid(invalid) => Err(error(StatusCode::BAD_REQUEST, &invalid.to_string())),
    }
}

/// `GET /api/security/reports/{id}`: the whole report.
pub(crate) async fn detail(
    State(state): State<ReportsState>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    match state.database.security_report(&user, &id).await.or_500()? {
        Some(report) => Ok(Json(report).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_REPORT)),
    }
}

/// `DELETE /api/security/reports/{id}`: deletes a report, and stops its scan if it is
/// still running.
pub(crate) async fn delete(
    State(state): State<ReportsState>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    if state.scans.delete(&user, &id).await.or_500()? {
        Ok(success())
    } else {
        Err(error(StatusCode::NOT_FOUND, NO_REPORT))
    }
}

/// `GET /api/security/reports/{id}/status`: how far the scan has got.
pub(crate) async fn status(
    State(state): State<ReportsState>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    match state
        .database
        .security_report_progress(&user, &id)
        .await
        .or_500()?
    {
        Some(progress) => Ok(Json(progress).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_REPORT)),
    }
}

/// `POST /api/security/scan-local-skills`: starts a scan of the skills installed in the
/// home folder, which runs in the background. It counts towards the user's two running
/// scans. A body is ignored.
pub(crate) async fn scan_local_skills(
    State(state): State<ReportsState>,
    User(user): User,
) -> Answer {
    match state.scans.begin_local_skills(&user).await.or_500()? {
        Started::Scan(id) => Ok((StatusCode::CREATED, Json(ScanStarted { id })).into_response()),
        Started::TooMany => Err(error(
            StatusCode::TOO_MANY_REQUESTS,
            "Maximum concurrent scans reached. Wait for a scan to finish.",
        )),
        Started::Invalid(invalid) => Err(error(StatusCode::BAD_REQUEST, &invalid.to_string())),
    }
}
