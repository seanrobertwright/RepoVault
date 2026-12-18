//! Security reports in the database. Every query names the user, so another user's
//! report is treated as missing.

use serde::Serialize;
use specta::Type;

use crate::{Database, Error, date::Timestamp, new_id};

/// A report in the list.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "camelCase")]
pub struct ReportSummary {
    pub id: String,
    pub repo_name: String,
    pub repo_url: String,
    pub is_external: bool,
    pub preset: String,
    /// The IDs of the checks, as a JSON list.
    pub selected_tests: String,
    /// `pending`, `running`, `completed` or `failed`.
    pub status: String,
    pub completed_tests: i32,
    pub total_tests: i32,
    pub score: Option<i32>,
    /// `critical`, `warning` or `healthy`.
    pub grade: Option<String>,
    /// `reject`, `review` or `approve`.
    pub recommendation: Option<String>,
    pub top_concern: Option<String>,
    /// How many findings of each severity, as a JSON object.
    pub severity_counts: Option<String>,
    pub tests_passed: Option<i32>,
    pub tests_failed: Option<i32>,
    pub reviewed_score: Option<i32>,
    pub reviewed_grade: Option<String>,
    pub reviewed_at: Option<Timestamp>,
    pub created_at: Timestamp,
}

/// A whole report.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "camelCase")]
pub struct Report {
    pub id: String,
    pub user_id: String,
    pub repo_name: String,
    pub repo_url: String,
    pub is_external: bool,
    pub commit_sha: Option<String>,
    pub preset: String,
    /// The IDs of the checks, as a JSON list.
    pub selected_tests: String,
    /// `pending`, `running`, `completed` or `failed`.
    pub status: String,
    pub completed_tests: i32,
    pub total_tests: i32,
    pub score: Option<i32>,
    pub grade: Option<String>,
    pub recommendation: Option<String>,
    pub recommendation_reason: Option<String>,
    pub top_concern: Option<String>,
    /// How many findings of each severity, as a JSON object.
    pub severity_counts: Option<String>,
    pub tests_passed: Option<i32>,
    pub tests_failed: Option<i32>,
    /// How long the scan took, in milliseconds.
    pub duration: Option<i32>,
    /// The findings, as a JSON list of `Finding`.
    pub findings: Option<String>,
    pub reviewed_score: Option<i32>,
    pub reviewed_grade: Option<String>,
    pub reviewed_at: Option<Timestamp>,
    pub review_notes: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

/// How far a scan has got, from `GET /api/security/reports/{id}/status`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "camelCase")]
pub struct ReportProgress {
    pub status: String,
    pub completed_tests: i32,
    pub total_tests: i32,
    pub score: Option<i32>,
    pub grade: Option<String>,
}

/// Which reports the list shows, and in what order. Unknown values are ignored, as the
/// Next.js handler ignored them.
#[derive(Clone, Debug, Default)]
pub struct ReportFilters {
    /// Text the repo's name has in it, in any case.
    pub search: Option<String>,
    /// `in_progress`, `failed`, or a grade.
    pub status: Option<String>,
    /// `stale` or `fresh`, by the user's staleness setting.
    pub age: Option<String>,
    /// `worst` (the default), `best`, `newest` or `oldest`.
    pub sort: Option<String>,
}

/// A report that a scan is about to fill in.
pub(crate) struct NewReport<'a> {
    pub repo_name: &'a str,
    pub repo_url: &'a str,
    pub is_external: bool,
    pub preset: &'a str,
    pub selected_tests: &'a [String],
    pub status: StartingStatus,
}

/// The status a report is written with when its scan starts.
#[derive(Clone, Copy)]
pub(crate) enum StartingStatus {
    /// A scan of a repo, which waits to be picked up.
    Pending,
    /// A scan of the local skills, which starts at once, as in Next.js.
    Running,
}

impl StartingStatus {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Running => "running",
        }
    }
}

/// Which user's report a scan is, named so the two ids can't change places.
#[derive(sqlx::FromRow)]
pub(crate) struct ScanKey {
    pub user_id: String,
    pub report_id: String,
}

/// What a finished scan writes.
pub(crate) struct ScanResult {
    pub score: i32,
    pub grade: &'static str,
    pub recommendation: &'static str,
    pub recommendation_reason: &'static str,
    pub top_concern: Option<String>,
    pub severity_counts: String,
    pub tests_passed: i32,
    pub tests_failed: i32,
    pub completed_tests: i32,
    pub duration: i32,
    pub findings: String,
    pub reviewed_score: Option<i32>,
    pub reviewed_grade: Option<&'static str>,
}

/// What the database says when a user would have more than two scans running.
const TOO_MANY_RUNNING: &str = "at_most_two_running_scans";
/// How many days old a report is when it counts as stale, unless the user chose.
const DEFAULT_STALENESS_DAYS: i64 = 30;

/// The columns of [`ReportSummary`].
const SUMMARY: &str = "id, repoName, repoUrl, isExternal, preset, selectedTests, status, \
    completedTests, totalTests, score, grade, recommendation, topConcern, severityCounts, \
    testsPassed, testsFailed, reviewedScore, reviewedGrade, reviewedAt, createdAt";

/// `text` with the characters that `LIKE` treats specially escaped with `\`.
fn like_escaped(text: &str) -> String {
    text.replace('\\', r"\\")
        .replace('%', r"\%")
        .replace('_', r"\_")
}

impl Database {
    /// The user's reports, filtered and sorted.
    pub async fn security_reports(
        &self,
        user_id: &str,
        filters: &ReportFilters,
    ) -> Result<Vec<ReportSummary>, Error> {
        let mut sql = format!("SELECT {SUMMARY} FROM SecurityReport WHERE userId = ?1");
        let search = filters
            .search
            .as_deref()
            .filter(|search| !search.is_empty());
        if search.is_some() {
            sql.push_str(r" AND repoName LIKE '%' || ?2 || '%' ESCAPE '\'");
        }
        let grade = match filters.status.as_deref() {
            Some("in_progress") => {
                sql.push_str(" AND status IN ('pending', 'running')");
                None
            }
            Some("failed") => {
                sql.push_str(" AND status = 'failed'");
                None
            }
            Some(grade @ ("critical" | "warning" | "healthy")) => {
                sql.push_str(" AND grade = ?3 AND status = 'completed'");
                Some(grade)
            }
            _ => None,
        };
        let cutoff = match filters.age.as_deref() {
            Some(age @ ("stale" | "fresh")) => {
                let days: i64 = sqlx::query_scalar(
                    "SELECT securityStalenessDays FROM UserSettings WHERE userId = ?",
                )
                .bind(user_id)
                .fetch_optional(self.pool())
                .await?
                .unwrap_or(DEFAULT_STALENESS_DAYS);
                sql.push_str(if age == "stale" {
                    " AND createdAt < ?4"
                } else {
                    " AND createdAt >= ?4"
                });
                Some(Timestamp::now().plus(chrono::TimeDelta::days(-days)))
            }
            _ => None,
        };
        sql.push_str(match filters.sort.as_deref() {
            Some("best") => " ORDER BY score DESC",
            Some("newest") => " ORDER BY createdAt DESC",
            Some("oldest") => " ORDER BY createdAt ASC",
            _ => " ORDER BY score ASC",
        });
        let reports = sqlx::query_as(sqlx::AssertSqlSafe(sql))
            .bind(user_id)
            .bind(search.map(like_escaped))
            .bind(grade)
            .bind(cutoff)
            .fetch_all(self.pool())
            .await?;
        Ok(reports)
    }

    /// The user's report with this ID.
    pub async fn security_report(&self, user_id: &str, id: &str) -> Result<Option<Report>, Error> {
        let report = sqlx::query_as(
            "SELECT id, userId, repoName, repoUrl, isExternal, commitSha, preset, selectedTests, \
             status, completedTests, totalTests, score, grade, recommendation, \
             recommendationReason, topConcern, severityCounts, testsPassed, testsFailed, \
             duration, findings, reviewedScore, reviewedGrade, reviewedAt, reviewNotes, \
             createdAt, updatedAt
             FROM SecurityReport WHERE id = ? AND userId = ?",
        )
        .bind(id)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?;
        Ok(report)
    }

    /// How far the user's scan with this ID has got.
    pub async fn security_report_progress(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<ReportProgress>, Error> {
        let progress = sqlx::query_as(
            "SELECT status, completedTests, totalTests, score, grade
             FROM SecurityReport WHERE id = ? AND userId = ?",
        )
        .bind(id)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?;
        Ok(progress)
    }

    /// Deletes the user's report with this ID. Returns whether there was one.
    pub(crate) async fn delete_security_report(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<bool, Error> {
        let deleted = sqlx::query("DELETE FROM SecurityReport WHERE id = ? AND userId = ?")
            .bind(id)
            .bind(user_id)
            .execute(self.pool())
            .await?;
        Ok(deleted.rows_affected() > 0)
    }

    /// Adds a report of a scan that hasn't ended. `None` when the user already has two
    /// scans that haven't ended, which the database checks.
    pub(crate) async fn create_security_report(
        &self,
        user_id: &str,
        new: &NewReport<'_>,
    ) -> Result<Option<String>, Error> {
        let id = new_id();
        let now = Timestamp::now();
        let selected_tests =
            serde_json::to_string(new.selected_tests).expect("a list of text is JSON");
        let created = sqlx::query(
            "INSERT INTO SecurityReport (id, userId, repoName, repoUrl, isExternal, preset, \
             selectedTests, status, completedTests, totalTests, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)",
        )
        .bind(&id)
        .bind(user_id)
        .bind(new.repo_name)
        .bind(new.repo_url)
        .bind(new.is_external)
        .bind(new.preset)
        .bind(selected_tests)
        .bind(new.status.as_str())
        .bind(i32::try_from(new.selected_tests.len()).unwrap_or(i32::MAX))
        .bind(now)
        .bind(now)
        .execute(self.pool())
        .await;
        match created {
            Ok(_) => Ok(Some(id)),
            Err(error)
                if error
                    .as_database_error()
                    .is_some_and(|error| error.message().contains(TOO_MANY_RUNNING)) =>
            {
                Ok(None)
            }
            Err(error) => Err(error.into()),
        }
    }

    /// Marks a pending scan as running.
    pub(crate) async fn start_security_scan(&self, user_id: &str, id: &str) -> Result<(), Error> {
        sqlx::query(
            "UPDATE SecurityReport SET status = 'running', updatedAt = ?
             WHERE id = ? AND userId = ? AND status = 'pending'",
        )
        .bind(Timestamp::now())
        .bind(id)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// Records how many checks of a running scan have finished.
    pub(crate) async fn record_scan_progress(
        &self,
        user_id: &str,
        id: &str,
        completed_tests: i32,
    ) -> Result<(), Error> {
        sqlx::query(
            "UPDATE SecurityReport SET completedTests = ?, updatedAt = ?
             WHERE id = ? AND userId = ? AND status IN ('pending', 'running')",
        )
        .bind(completed_tests)
        .bind(Timestamp::now())
        .bind(id)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// Writes what a scan found, unless it ended another way meanwhile.
    pub(crate) async fn complete_security_scan(
        &self,
        user_id: &str,
        id: &str,
        result: &ScanResult,
    ) -> Result<(), Error> {
        sqlx::query(
            "UPDATE SecurityReport SET status = 'completed', score = ?, grade = ?, \
             recommendation = ?, recommendationReason = ?, topConcern = ?, severityCounts = ?, \
             testsPassed = ?, testsFailed = ?, completedTests = ?, duration = ?, findings = ?, \
             reviewedScore = ?, reviewedGrade = ?, updatedAt = ?
             WHERE id = ? AND userId = ? AND status IN ('pending', 'running')",
        )
        .bind(result.score)
        .bind(result.grade)
        .bind(result.recommendation)
        .bind(result.recommendation_reason)
        .bind(&result.top_concern)
        .bind(&result.severity_counts)
        .bind(result.tests_passed)
        .bind(result.tests_failed)
        .bind(result.completed_tests)
        .bind(result.duration)
        .bind(&result.findings)
        .bind(result.reviewed_score)
        .bind(result.reviewed_grade)
        .bind(Timestamp::now())
        .bind(id)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// Marks a scan that hasn't ended as failed, with the reason. Returns whether it was
    /// still going.
    pub(crate) async fn fail_security_scan(
        &self,
        user_id: &str,
        id: &str,
        reason: &str,
        duration: Option<i32>,
    ) -> Result<bool, Error> {
        let failed = sqlx::query(
            "UPDATE SecurityReport SET status = 'failed', recommendationReason = ?, \
             duration = coalesce(?, duration), updatedAt = ?
             WHERE id = ? AND userId = ? AND status IN ('pending', 'running')",
        )
        .bind(reason)
        .bind(duration)
        .bind(Timestamp::now())
        .bind(id)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        Ok(failed.rows_affected() > 0)
    }

    /// The scans, of any user, that haven't ended and haven't changed since `before`, or
    /// all of them without it.
    pub(crate) async fn unfinished_security_scans(
        &self,
        before: Option<&Timestamp>,
    ) -> Result<Vec<ScanKey>, Error> {
        let scans = sqlx::query_as(
            "SELECT id AS report_id, userId AS user_id FROM SecurityReport
             WHERE status IN ('pending', 'running') AND (?1 IS NULL OR updatedAt < ?1)",
        )
        .bind(before)
        .fetch_all(self.pool())
        .await?;
        Ok(scans)
    }

    /// The findings of the user's latest other completed report of the same repo.
    pub(crate) async fn earlier_findings(
        &self,
        user_id: &str,
        id: &str,
        repo_name: &str,
    ) -> Result<Option<(String, Option<String>)>, Error> {
        let earlier = sqlx::query_as(
            "SELECT id, findings FROM SecurityReport
             WHERE repoName = ? AND userId = ? AND status = 'completed' AND id <> ?
             ORDER BY createdAt DESC LIMIT 1",
        )
        .bind(repo_name)
        .bind(user_id)
        .bind(id)
        .fetch_optional(self.pool())
        .await?;
        Ok(earlier)
    }
}
