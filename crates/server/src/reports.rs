//! `/api/security/reports`: starting a security scan, following it, and listing, opening,
//! exporting, reviewing and deleting reports. `/api/security/scan-local-skills`: scanning the skills
//! installed in the home folder.

use axum::{
    Json,
    body::Bytes,
    extract::{FromRef, Path, Query, State},
    http::{HeaderValue, StatusCode, header},
    response::IntoResponse,
};
use repovault_core::{
    Database,
    security::{
        ExportFormat, NewScan, ReportFilters, ReviewRefused, Scans, Started, export,
        parse_finding_index, parse_finding_review, parse_sign_off,
    },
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

#[derive(Deserialize)]
pub(crate) struct ExportQuery {
    format: Option<String>,
}

/// `GET /api/security/reports/{id}/export?format=md`: a finished report as a Markdown,
/// PDF (`pdf`) or Word (`docx`) file to download. No format, or an empty one, is
/// Markdown.
pub(crate) async fn export_report(
    State(state): State<ReportsState>,
    User(user): User,
    Path(id): Path<String>,
    Query(query): Query<ExportQuery>,
) -> Answer {
    let Some(report) = state.database.security_report(&user, &id).await.or_500()? else {
        return Err(error(StatusCode::NOT_FOUND, NO_REPORT));
    };
    if report.status != "completed" {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "Report is not yet completed",
        ));
    }
    let Some(format) = ExportFormat::parse(query.format.as_deref()) else {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "Invalid format. Use md, pdf, or docx.",
        ));
    };
    // Laying out a PDF takes a while, so it runs off the async threads.
    let file = tokio::task::spawn_blocking(move || export(&report, format))
        .await
        .map_err(|failure| {
            tracing::error!(%failure, "An export stopped");
            error(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
        })?
        .or_500()?;
    let disposition = format!("attachment; filename=\"{}\"", file.file_name);
    let mut response = file.bytes.into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(file.content_type),
    );
    // The name holds only ASCII letters, digits, `-`, `_` and `.`.
    if let Ok(disposition) = HeaderValue::from_str(&disposition) {
        headers.insert(header::CONTENT_DISPOSITION, disposition);
    }
    Ok(response)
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

/// The answer for a review that can't be carried out.
fn refused(refusal: &ReviewRefused) -> axum::response::Response {
    let status = match refusal {
        ReviewRefused::Invalid(_) => StatusCode::BAD_REQUEST,
        ReviewRefused::NoReport | ReviewRefused::NoFinding => StatusCode::NOT_FOUND,
        ReviewRefused::NotCompleted | ReviewRefused::Busy => StatusCode::CONFLICT,
    };
    error(status, &refusal.to_string())
}

/// `PATCH /api/security/reports/{id}/findings/{index}`: sets a finding's status and
/// note, with the score of the report without dismissed findings. Only a completed report
/// can be reviewed.
pub(crate) async fn review_finding(
    State(state): State<ReportsState>,
    User(user): User,
    Path((id, index)): Path<(String, String)>,
    body: Bytes,
) -> Answer {
    let index = parse_finding_index(&index).map_err(|refusal| refused(&refusal))?;
    let review = parse_finding_review(&body).map_err(|refusal| refused(&refusal))?;
    let reviewed = state
        .database
        .review_security_finding(&user, &id, index, &review)
        .await
        .or_500()?
        .map_err(|refusal| refused(&refusal))?;
    Ok(Json(reviewed).into_response())
}

/// `POST /api/security/reports/{id}/sign-off`: signs off a completed report, with
/// optional notes. Signing off again replaces the time and the notes.
pub(crate) async fn sign_off(
    State(state): State<ReportsState>,
    User(user): User,
    Path(id): Path<String>,
    body: Bytes,
) -> Answer {
    let sign_off = parse_sign_off(&body).map_err(|refusal| refused(&refusal))?;
    let signed = state
        .database
        .sign_off_security_report(&user, &id, sign_off)
        .await
        .or_500()?
        .map_err(|refusal| refused(&refusal))?;
    Ok(Json(signed).into_response())
}
