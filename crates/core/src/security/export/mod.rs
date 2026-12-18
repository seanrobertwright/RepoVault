//! A finished security report as a file to share: Markdown, Word or PDF. Each file has
//! the sections, findings and scores that the Next.js exports had.
//!
//! Text from a scanned repo, such as a finding's message, is only ever text in the file.
//! Markdown escapes it, Word writes it as XML text, and the PDF's layout reads it as
//! data, never as markup.

mod docx;
mod markdown;
mod pdf;

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use super::{Report, Severity};
use crate::Error;

/// The kinds of file a report can be exported as.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum ExportFormat {
    Md,
    Pdf,
    Docx,
}

impl ExportFormat {
    /// Reads the `format` of a request. None or an empty one is Markdown, and anything
    /// else that isn't a format is `None`.
    pub fn parse(text: Option<&str>) -> Option<Self> {
        match text.unwrap_or_default() {
            "" | "md" => Some(Self::Md),
            "pdf" => Some(Self::Pdf),
            "docx" => Some(Self::Docx),
            _ => None,
        }
    }

    fn extension(self) -> &'static str {
        match self {
            Self::Md => "md",
            Self::Pdf => "pdf",
            Self::Docx => "docx",
        }
    }

    fn content_type(self) -> &'static str {
        match self {
            Self::Md => "text/markdown",
            Self::Pdf => "application/pdf",
            Self::Docx => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }
    }
}

/// An exported report.
#[derive(Debug)]
pub struct ExportedReport {
    /// `security-report-acme-alpha-<id>.md`, for the download.
    pub file_name: String,
    pub content_type: &'static str,
    pub bytes: Vec<u8>,
}

/// The report as a file. It takes a while for a PDF, so call it off the async threads.
pub fn export(report: &Report, format: ExportFormat) -> Result<ExportedReport, Error> {
    let contents = Contents::of(report)?;
    let bytes = match format {
        ExportFormat::Md => markdown::write(&contents).into_bytes(),
        ExportFormat::Pdf => pdf::write(&contents)?,
        ExportFormat::Docx => docx::write(&contents)?,
    };
    Ok(ExportedReport {
        file_name: file_name(report, format),
        content_type: format.content_type(),
        bytes,
    })
}

/// `security-report-acme-alpha-<id>.md`. The first `/` of the repo's name becomes `-`,
/// as it did in Next.js. Any character that a GitHub name or an ID can't hold becomes
/// `_`, so that the name can't end the download's header early.
fn file_name(report: &Report, format: ExportFormat) -> String {
    let name = format!(
        "security-report-{}-{}",
        report.repo_name.replacen('/', "-", 1),
        report.id
    );
    let safe: String = name
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.') {
                character
            } else {
                '_'
            }
        })
        .collect();
    format!("{safe}.{}", format.extension())
}

/// A finding as the export reads it from the report's JSON. Every field may be missing,
/// as it could be in the Next.js code.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct StoredFinding {
    test_id: Option<String>,
    test_name: Option<String>,
    severity: String,
    message: String,
    file: Option<String>,
    line: Option<i64>,
    code_snippet: Option<String>,
    remediation: Option<String>,
    status: Option<String>,
    review_note: Option<String>,
    dismissed_from: Option<String>,
}

/// One finding, with only what the files show.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Item {
    /// As the scan wrote it, such as `high`.
    severity: String,
    /// `severity` when it is one the scans give. A report's JSON may hold any text.
    #[serde(skip)]
    level: Option<Severity>,
    message: String,
    dismissed: bool,
    /// Shown only for a dismissed finding.
    review_note: Option<String>,
    /// Whether the dismissal was carried over from an earlier scan.
    auto_dismissed: bool,
    file: Option<String>,
    /// Zero counts as no line, as it did in Next.js.
    line: Option<i64>,
    code_snippet: Option<String>,
    remediation: Option<String>,
}

/// The findings of one check, in the order the report holds them.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Group {
    name: String,
    items: Vec<Item>,
}

/// What every kind of file shows. Each kind writes the labels itself, as its Next.js
/// code did.
#[derive(Clone, Debug)]
struct Contents {
    repo_name: String,
    /// `January 1, 2026`.
    date: String,
    score: Option<i32>,
    /// The reviewed score and grade, when the review changed the score.
    reviewed: Option<(i32, Option<String>)>,
    grade: Option<String>,
    recommendation: Option<String>,
    reason: Option<String>,
    tests_passed: i32,
    tests_failed: i32,
    reviewed_on: Option<String>,
    review_notes: Option<String>,
    /// The number of critical, high, medium, low and info findings, as text.
    counts: [String; 5],
    groups: Vec<Group>,
}

impl Severity {
    /// The severities, in the order the files list them.
    const ALL: [Self; 5] = [
        Self::Critical,
        Self::High,
        Self::Medium,
        Self::Low,
        Self::Info,
    ];

    /// `critical`, as reports store it.
    fn name(self) -> &'static str {
        match self {
            Self::Critical => "critical",
            Self::High => "high",
            Self::Medium => "medium",
            Self::Low => "low",
            Self::Info => "info",
        }
    }

    /// The severity a report's text names, if it names one.
    fn named(text: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|severity| severity.name() == text)
    }

    /// `Critical`.
    fn label(self) -> String {
        capitalised(self.name())
    }

    /// The colour of its label in Word and PDF, as hex RGB.
    fn colour(self) -> &'static str {
        match self {
            Self::Critical => "DC2626",
            Self::High => "EA580C",
            Self::Medium => "CA8A04",
            Self::Low => "2563EB",
            Self::Info => "6B7280",
        }
    }
}

/// Some text, or `None` for no text or an empty one.
fn filled(text: Option<&String>) -> Option<String> {
    text.filter(|text| !text.is_empty()).cloned()
}

impl Contents {
    fn of(report: &Report) -> Result<Self, Error> {
        let unreadable = |what: &str, error: serde_json::Error| {
            Error::Export(format!("the report's {what} aren't readable: {error}"))
        };
        let counts: HashMap<String, Value> = match filled(report.severity_counts.as_ref()) {
            Some(json) => serde_json::from_str(&json).map_err(|e| unreadable("counts", e))?,
            None => HashMap::new(),
        };
        let findings: Vec<StoredFinding> = match filled(report.findings.as_ref()) {
            Some(json) => serde_json::from_str(&json).map_err(|e| unreadable("findings", e))?,
            None => Vec::new(),
        };
        Ok(Self {
            repo_name: report.repo_name.clone(),
            date: report.created_at.long_date(),
            score: report.score,
            reviewed: report
                .reviewed_score
                .filter(|reviewed| Some(*reviewed) != report.score)
                .map(|reviewed| (reviewed, filled(report.reviewed_grade.as_ref()))),
            grade: filled(report.grade.as_ref()),
            recommendation: filled(report.recommendation.as_ref()),
            reason: filled(report.recommendation_reason.as_ref()),
            tests_passed: report.tests_passed.unwrap_or(0),
            tests_failed: report.tests_failed.unwrap_or(0),
            reviewed_on: report.reviewed_at.map(|date| date.long_date()),
            review_notes: filled(report.review_notes.as_ref()),
            counts: Severity::ALL.map(|severity| match counts.get(severity.name()) {
                Some(Value::String(text)) => text.clone(),
                Some(value) => value.to_string(),
                // When there are counts, the Next.js code showed a missing one so.
                None if !counts.is_empty() => "undefined".to_owned(),
                None => "0".to_owned(),
            }),
            groups: groups(findings),
        })
    }
}

/// The findings grouped by check, in the order each check first appears.
fn groups(findings: Vec<StoredFinding>) -> Vec<Group> {
    let mut groups: Vec<Group> = Vec::new();
    for finding in findings {
        let name = filled(finding.test_name.as_ref())
            .or(finding.test_id.clone())
            .unwrap_or_default();
        let dismissed = finding.status.as_deref() == Some("dismissed");
        let item = Item {
            level: Severity::named(&finding.severity),
            severity: finding.severity,
            message: finding.message,
            dismissed,
            review_note: filled(finding.review_note.as_ref()).filter(|_| dismissed),
            auto_dismissed: finding.dismissed_from.as_deref() == Some("auto"),
            file: filled(finding.file.as_ref()),
            line: finding.line.filter(|line| *line != 0),
            code_snippet: filled(finding.code_snippet.as_ref()),
            remediation: filled(finding.remediation.as_ref()),
        };
        match groups.iter_mut().find(|group| group.name == name) {
            Some(group) => group.items.push(item),
            None => groups.push(Group {
                name,
                items: vec![item],
            }),
        }
    }
    groups
}

impl Contents {
    /// `80 / 100`, or `N/A / 100` without a score.
    fn scanner_score(&self) -> String {
        let score = self
            .score
            .map_or("N/A".to_owned(), |score| score.to_string());
        format!("{score} / 100")
    }

    /// `70 / 100 (WARNING)`, when the review changed the score.
    fn reviewed_score(&self) -> Option<String> {
        let (score, grade) = self.reviewed.as_ref()?;
        let grade = grade.as_deref().unwrap_or_default().to_uppercase();
        Some(format!("{score} / 100 ({grade})"))
    }
}

/// The text in capitals, or `N/A` without one.
fn upper_or_none(text: Option<&String>) -> String {
    text.map_or("N/A".to_owned(), |text| text.to_uppercase())
}

/// `File: install.sh (line 3)`'s text after the label.
fn file_and_line(item: &Item) -> Option<String> {
    let file = item.file.as_ref()?;
    Some(match item.line {
        Some(line) => format!("{file} (line {line})"),
        None => file.clone(),
    })
}

/// `Review note: Fixed input (auto-dismissed from previous scan)`'s text after the label.
fn review_note(item: &Item) -> Option<String> {
    let note = item.review_note.as_ref()?;
    Some(if item.auto_dismissed {
        format!("{note} (auto-dismissed from previous scan)")
    } else {
        note.clone()
    })
}

/// `Critical` for `critical`.
fn capitalised(severity: &str) -> String {
    let mut letters = severity.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_uppercase().chain(letters).collect()
    })
}
