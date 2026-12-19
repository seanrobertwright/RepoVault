//! Reviewing a finished security report by hand: setting a finding's status and note, and
//! signing the whole report off. Every query names the user, so another user's report is
//! treated as missing. The rules and messages are those of the Next.js handlers.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use specta::Type;

use super::{
    checks::{Finding, FindingStatus},
    results::{Grade, reviewed_score},
};
use crate::{Database, Error, date::Timestamp};

/// A note can have at most this many characters, counted as JavaScript counts them.
const MAX_REVIEW_NOTE_LENGTH: usize = 2000;

/// Every failed attempt to save a review means another change was saved, so only a
/// constant stream of them uses all of these up.
const MAX_ATTEMPTS: usize = 100;

// `parse_finding_review` reads and checks this body by hand, not through serde, to keep the
// Next.js handler's messages, and trims the note. `Deserialize` carries the serde attributes
// that shape the generated TypeScript, and the tests below check that it reads a body as the
// hand parser does.
/// The body of `PATCH /api/security/reports/{id}/findings/{index}`.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FindingReview {
    pub status: FindingStatus,
    /// Left out, the note stays as it is. Blank, it is removed. Required to dismiss.
    #[serde(default)]
    pub review_note: Option<String>,
}

// `parse_sign_off` reads and checks this body by hand, as `parse_finding_review` does, and
// trims the notes. `Deserialize` is there for the same reasons as on `FindingReview`.
/// The body of `POST /api/security/reports/{id}/sign-off`.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Type)]
pub struct SignOff {
    /// Blank or left out, the sign-off has no notes.
    #[serde(default)]
    pub notes: Option<String>,
}

/// The answer to a review of one finding.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FindingReviewed {
    pub finding: Finding,
    /// The score without dismissed findings, or null while no finding has been reviewed.
    pub reviewed_score: Option<i32>,
    /// Null while no finding has been reviewed.
    pub reviewed_grade: Option<Grade>,
}

/// The answer to a sign-off.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SignedOff {
    pub reviewed_at: Timestamp,
    pub review_notes: Option<String>,
}

/// Why a review can't be carried out.
#[derive(Clone, Debug, PartialEq, Eq, thiserror::Error)]
pub enum ReviewRefused {
    /// The input is wrong, with the message that says how.
    #[error("{0}")]
    Invalid(String),
    #[error("Report not found")]
    NoReport,
    #[error("Finding not found")]
    NoFinding,
    #[error("Only a completed report can be reviewed")]
    NotCompleted,
    #[error("This report is being changed too often. Try again")]
    Busy,
}

/// The finding's index in the path: digits only, as the Next.js handler took. One too
/// large to count is past the last finding.
pub fn parse_finding_index(text: &str) -> Result<usize, ReviewRefused> {
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(ReviewRefused::Invalid(
            "The finding index must be a whole number".to_owned(),
        ));
    }
    Ok(text.parse().unwrap_or(usize::MAX))
}

/// The fields of a JSON object body.
fn object(body: &[u8]) -> Result<Map<String, Value>, ReviewRefused> {
    let value: Value = serde_json::from_slice(body)
        .map_err(|_| ReviewRefused::Invalid("The request body must be valid JSON".to_owned()))?;
    match value {
        Value::Object(fields) => Ok(fields),
        _ => Err(ReviewRefused::Invalid(
            "The request body must be a JSON object".to_owned(),
        )),
    }
}

/// A note, trimmed. `None` when the field is left out.
fn note(fields: &Map<String, Value>, name: &str) -> Result<Option<String>, ReviewRefused> {
    match fields.get(name) {
        None => Ok(None),
        Some(Value::String(text)) => {
            let note = text.trim();
            if note.encode_utf16().count() > MAX_REVIEW_NOTE_LENGTH {
                return Err(ReviewRefused::Invalid(format!(
                    "{name} can have at most {MAX_REVIEW_NOTE_LENGTH} characters"
                )));
            }
            Ok(Some(note.to_owned()))
        }
        Some(_) => Err(ReviewRefused::Invalid(format!("{name} must be text"))),
    }
}

/// The body of a review of a finding. Fields it doesn't know are ignored.
pub fn parse_finding_review(body: &[u8]) -> Result<FindingReview, ReviewRefused> {
    let fields = object(body)?;
    let status = match fields.get("status").and_then(Value::as_str) {
        Some("open") => FindingStatus::Open,
        Some("acknowledged") => FindingStatus::Acknowledged,
        Some("dismissed") => FindingStatus::Dismissed,
        _ => {
            return Err(ReviewRefused::Invalid(
                "status must be one of: open, acknowledged, dismissed".to_owned(),
            ));
        }
    };
    let review_note = note(&fields, "reviewNote")?;
    if status == FindingStatus::Dismissed && review_note.as_deref().is_none_or(str::is_empty) {
        return Err(ReviewRefused::Invalid(
            "Add a note that says why you are dismissing this finding".to_owned(),
        ));
    }
    Ok(FindingReview {
        status,
        review_note,
    })
}

/// The notes of a sign-off, trimmed, and `None` when blank or left out.
pub fn parse_sign_off(body: &[u8]) -> Result<SignOff, ReviewRefused> {
    Ok(SignOff {
        notes: note(&object(body)?, "notes")?.filter(|notes| !notes.is_empty()),
    })
}

/// The finding after a review by hand. It no longer counts as dismissed by an earlier
/// report.
fn apply_review(mut finding: Finding, review: &FindingReview, at: Timestamp) -> Finding {
    if let Some(note) = &review.review_note {
        finding.review_note = Some(note.clone());
    }
    finding.review_note = finding.review_note.filter(|note| !note.is_empty());
    finding.status = Some(review.status);
    finding.reviewed_at = Some(at.iso_utc());
    finding.dismissed_from =
        (review.status == FindingStatus::Dismissed).then(|| "manual".to_owned());
    finding.previous_report_id = None;
    finding
}

impl Database {
    /// The findings of the user's report, read for a review or a sign-off. Refuses a
    /// report that is missing or not completed.
    async fn reviewable_report_findings(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Result<Option<String>, ReviewRefused>, Error> {
        let report: Option<(String, Option<String>)> = sqlx::query_as(
            "SELECT status, findings FROM SecurityReport WHERE id = ? AND userId = ?",
        )
        .bind(id)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?;
        Ok(match report {
            None => Err(ReviewRefused::NoReport),
            Some((status, _)) if status != "completed" => Err(ReviewRefused::NotCompleted),
            Some((_, findings)) => Ok(findings),
        })
    }

    /// Saves a review of one finding of the user's completed report, with the score that
    /// results from it. All findings of a report share one column, so the update applies
    /// only if that column still holds what was read. If another request changed it in
    /// between, this starts again from the new findings.
    pub async fn review_security_finding(
        &self,
        user_id: &str,
        id: &str,
        index: usize,
        review: &FindingReview,
    ) -> Result<Result<FindingReviewed, ReviewRefused>, Error> {
        for _ in 0..MAX_ATTEMPTS {
            let stored = match self.reviewable_report_findings(user_id, id).await? {
                Ok(stored) => stored,
                Err(refused) => return Ok(Err(refused)),
            };
            let mut findings: Vec<Finding> =
                serde_json::from_str(stored.as_deref().unwrap_or("[]"))
                    .map_err(|error| Error::DamagedFindings(error.to_string()))?;
            let Some(old) = findings.get(index).cloned() else {
                return Ok(Err(ReviewRefused::NoFinding));
            };
            let now = Timestamp::now();
            let finding = apply_review(old, review, now);
            findings[index] = finding.clone();
            let reviewed = reviewed_score(&findings);
            let reviewed_score = reviewed.map(|(score, _)| score);
            let reviewed_grade = reviewed.map(|(_, grade)| grade);
            let saved = sqlx::query(
                "UPDATE SecurityReport SET findings = ?, reviewedScore = ?, reviewedGrade = ?, \
                 updatedAt = ?
                 WHERE id = ? AND userId = ? AND status = 'completed' AND findings IS ?",
            )
            .bind(serde_json::to_string(&findings).expect("findings are JSON"))
            .bind(reviewed_score)
            .bind(reviewed_grade.map(Grade::as_str))
            .bind(now)
            .bind(id)
            .bind(user_id)
            .bind(&stored)
            .execute(self.pool())
            .await?;
            if saved.rows_affected() > 0 {
                return Ok(Ok(FindingReviewed {
                    finding,
                    reviewed_score,
                    reviewed_grade,
                }));
            }
        }
        Ok(Err(ReviewRefused::Busy))
    }

    /// Records when the user signed their completed report off. Signing off again
    /// replaces the time and the notes.
    pub async fn sign_off_security_report(
        &self,
        user_id: &str,
        id: &str,
        sign_off: SignOff,
    ) -> Result<Result<SignedOff, ReviewRefused>, Error> {
        let SignOff { notes } = sign_off;
        if let Err(refused) = self.reviewable_report_findings(user_id, id).await? {
            return Ok(Err(refused));
        }
        let now = Timestamp::now();
        let signed = sqlx::query(
            "UPDATE SecurityReport SET reviewedAt = ?, reviewNotes = ?, updatedAt = ?
             WHERE id = ? AND userId = ? AND status = 'completed'",
        )
        .bind(now)
        .bind(&notes)
        .bind(now)
        .bind(id)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        if signed.rows_affected() == 0 {
            return Ok(Err(ReviewRefused::NoReport));
        }
        Ok(Ok(SignedOff {
            reviewed_at: now,
            review_notes: notes,
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The hand parser and the serde shape the TypeScript is generated from read the same
    /// field names.
    #[test]
    fn a_finding_review_reads_as_its_generated_type_says() {
        for body in [
            r#"{"status":"acknowledged"}"#,
            r#"{"status":"dismissed","reviewNote":"A test fixture"}"#,
            r#"{"status":"open","reviewNote":""}"#,
        ] {
            assert_eq!(
                parse_finding_review(body.as_bytes()),
                Ok(serde_json::from_str::<FindingReview>(body).expect("a valid body")),
                "{body}"
            );
        }
    }

    #[test]
    fn a_sign_off_reads_as_its_generated_type_says() {
        for body in [r#"{}"#, r#"{"notes":"Looked at every finding"}"#] {
            assert_eq!(
                parse_sign_off(body.as_bytes()),
                Ok(serde_json::from_str::<SignOff>(body).expect("a valid body")),
                "{body}"
            );
        }
    }
}
