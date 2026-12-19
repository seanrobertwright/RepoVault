//! What a scan's findings add up to: the score, grade and recommendation, and the
//! dismissals carried over from the user's earlier report of the same repo. The rules are
//! those of the TypeScript code.

use std::collections::{HashMap, HashSet};

use serde::Serialize;
use specta::Type;

use super::checks::{Finding, FindingStatus, Severity};

/// A report keeps at most this many findings.
pub(crate) const MAX_FINDINGS: usize = 500;

/// How many findings have each severity, in the order the JSON column keeps them.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub(crate) struct SeverityCounts {
    critical: i32,
    high: i32,
    medium: i32,
    low: i32,
    info: i32,
}

impl SeverityCounts {
    pub(crate) fn of<'a>(findings: impl IntoIterator<Item = &'a Finding>) -> Self {
        let mut counts = Self::default();
        for finding in findings {
            *match finding.severity {
                Severity::Critical => &mut counts.critical,
                Severity::High => &mut counts.high,
                Severity::Medium => &mut counts.medium,
                Severity::Low => &mut counts.low,
                Severity::Info => &mut counts.info,
            } += 1;
        }
        counts
    }

    /// 100, less 20 for each critical finding, 8 for each high one, 3 for each medium one
    /// and 1 for each low one, and never below 0.
    pub(crate) fn score(&self) -> i32 {
        let deductions = self.critical * 20 + self.high * 8 + self.medium * 3 + self.low;
        (100 - deductions).max(0)
    }

    pub(crate) fn grade(&self) -> Grade {
        let score = self.score();
        if score < 50 || self.critical > 0 {
            Grade::Critical
        } else if score < 80 || self.high > 0 || self.medium >= 5 {
            Grade::Warning
        } else {
            Grade::Healthy
        }
    }
}

/// How a report's findings rate as a whole.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum Grade {
    Critical,
    Warning,
    Healthy,
}

impl Grade {
    /// The text the database and the API keep for the grade.
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Critical => "critical",
            Self::Warning => "warning",
            Self::Healthy => "healthy",
        }
    }

    /// The recommendation for the grade, and why.
    pub(crate) fn recommendation(self) -> (&'static str, &'static str) {
        match self {
            Self::Critical => (
                "reject",
                "Critical security issues found — immediate action required",
            ),
            Self::Warning => (
                "review",
                "Security concerns detected — manual review recommended",
            ),
            Self::Healthy => ("approve", "No significant security issues detected"),
        }
    }
}

/// The score and grade without dismissed findings, once the user has reviewed any.
pub(crate) fn reviewed_score(findings: &[Finding]) -> Option<(i32, Grade)> {
    let reviewed = findings.iter().any(|finding| {
        matches!(
            finding.status,
            Some(FindingStatus::Dismissed | FindingStatus::Acknowledged)
        )
    });
    if !reviewed {
        return None;
    }
    let counts = SeverityCounts::of(
        findings
            .iter()
            .filter(|finding| finding.status != Some(FindingStatus::Dismissed)),
    );
    Some((counts.score(), counts.grade()))
}

/// The findings, the most severe first, cut to [`MAX_FINDINGS`] with a note of how many
/// were left out. The note's count is the one the TypeScript code wrote.
pub(crate) fn capped(findings: Vec<Finding>) -> Vec<Finding> {
    if findings.len() <= MAX_FINDINGS {
        return findings;
    }
    let total = findings.len();
    let mut sorted = findings;
    sorted.sort_by_key(|finding| finding.severity);
    sorted.truncate(MAX_FINDINGS - 1);
    sorted.push(Finding::named(
        "system",
        "System",
        Severity::Info,
        format!(
            "Findings capped at {MAX_FINDINGS}. {} additional findings were omitted.",
            total - MAX_FINDINGS
        ),
    ));
    sorted
}

/// The message of the most severe finding, the first of those as severe.
pub(crate) fn top_concern(findings: &[Finding]) -> Option<String> {
    findings
        .iter()
        .enumerate()
        .min_by_key(|(index, finding)| (finding.severity, *index))
        .map(|(_, finding)| finding.message.clone())
}

/// The check, the file and the message of a finding.
type ProblemKey<'a> = (&'a str, &'a str, &'a str);

/// Findings with the same key are the same problem in the same file, on any line.
fn problem_key(finding: &Finding) -> ProblemKey<'_> {
    (
        &finding.test_id,
        finding.file.as_deref().unwrap_or(""),
        &finding.message,
    )
}

/// The indexes of the findings with each key, the keys in the order they first appear.
fn group_by_problem(findings: &[Finding]) -> Vec<(ProblemKey<'_>, Vec<usize>)> {
    let mut groups: Vec<(ProblemKey<'_>, Vec<usize>)> = Vec::new();
    let mut positions: HashMap<ProblemKey<'_>, usize> = HashMap::new();
    for (index, finding) in findings.iter().enumerate() {
        let key = problem_key(finding);
        match positions.get(&key) {
            Some(&position) => groups[position].1.push(index),
            None => {
                positions.insert(key, groups.len());
                groups.push((key, vec![index]));
            }
        }
    }
    groups
}

fn is_dismissed(finding: &Finding) -> bool {
    finding.status == Some(FindingStatus::Dismissed)
}

/// Reviewed and not dismissed. A finding that nobody reviewed has no status.
fn is_reopened(finding: &Finding) -> bool {
    matches!(
        finding.status,
        Some(FindingStatus::Open | FindingStatus::Acknowledged)
    )
}

fn lines_of<'a>(findings: impl Iterator<Item = &'a Finding>) -> Vec<i32> {
    let mut lines: Vec<i32> = findings.map(|finding| finding.line.unwrap_or(0)).collect();
    lines.sort_unstable();
    lines
}

/// The dismissals of an earlier report, applied to new findings with the same problem
/// and file. A finding that the user reopened isn't dismissed again. Only its line tells
/// it apart from dismissed ones like it, so once their lines change, none of them is
/// dismissed.
pub(crate) fn apply_dismissals(
    findings: Vec<Finding>,
    earlier_id: &str,
    earlier: &[Finding],
) -> Vec<Finding> {
    let before: HashMap<_, _> = group_by_problem(earlier).into_iter().collect();
    let mut dismissals: HashMap<usize, usize> = HashMap::new();
    let mut kept_open: HashSet<usize> = HashSet::new();

    for (key, group) in group_by_problem(&findings) {
        let earlier_group: &[usize] = before.get(&key).map_or(&[], Vec::as_slice);
        let Some(&any_dismissal) = earlier_group
            .iter()
            .find(|&&index| is_dismissed(&earlier[index]))
        else {
            continue;
        };
        let reopened = earlier_group
            .iter()
            .any(|&index| is_reopened(&earlier[index]));
        if reopened
            && lines_of(group.iter().map(|&index| &findings[index]))
                != lines_of(earlier_group.iter().map(|&index| &earlier[index]))
        {
            continue;
        }
        for &index in &group {
            let on_same_line: Vec<usize> = earlier_group
                .iter()
                .copied()
                .filter(|&other| earlier[other].line == findings[index].line)
                .collect();
            if on_same_line
                .iter()
                .any(|&other| is_reopened(&earlier[other]))
            {
                kept_open.insert(index);
            } else {
                let dismissal = on_same_line
                    .iter()
                    .copied()
                    .find(|&other| is_dismissed(&earlier[other]))
                    .unwrap_or(any_dismissal);
                dismissals.insert(index, dismissal);
            }
        }
    }

    findings
        .into_iter()
        .enumerate()
        .map(|(index, mut finding)| {
            // The status tells the scan after this one that the user reopened it.
            if kept_open.contains(&index) {
                finding.status = Some(FindingStatus::Open);
            } else if let Some(&dismissal) = dismissals.get(&index) {
                let dismissal = &earlier[dismissal];
                finding.status = Some(FindingStatus::Dismissed);
                finding.review_note = dismissal.review_note.clone();
                finding.reviewed_at = dismissal.reviewed_at.clone();
                finding.dismissed_from = Some("auto".to_owned());
                finding.previous_report_id = Some(earlier_id.to_owned());
            }
            finding
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn counts(critical: i32, high: i32, medium: i32) -> SeverityCounts {
        SeverityCounts {
            critical,
            high,
            medium,
            ..SeverityCounts::default()
        }
    }

    #[test]
    fn each_grade_has_its_own_recommendation() {
        let graded = |counts: SeverityCounts| {
            let grade = counts.grade();
            (grade.as_str(), grade.recommendation().0)
        };
        assert_eq!(graded(counts(1, 0, 0)), ("critical", "reject"));
        assert_eq!(graded(counts(0, 1, 0)), ("warning", "review"));
        assert_eq!(graded(counts(0, 0, 5)), ("warning", "review"));
        assert_eq!(graded(counts(0, 0, 0)), ("healthy", "approve"));
    }
}
