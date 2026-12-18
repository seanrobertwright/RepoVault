//! The report as Markdown, line for line as the Next.js export wrote it.
//!
//! Text from the report goes through `inline`, `code_span` or `code_block`, so that it
//! can't start a heading, list or table of its own, or leave the code it is shown in.
//! Text without line breaks or Markdown's own characters comes out as it did before.

use super::{Contents, SEVERITIES};

/// `🔴 Critical` for `critical`. Other severities are shown as they are.
fn badge(severity: &str) -> String {
    match severity {
        "critical" => "🔴 Critical".to_owned(),
        "high" => "🟠 High".to_owned(),
        "medium" => "🟡 Medium".to_owned(),
        "low" => "🔵 Low".to_owned(),
        "info" => "ℹ️ Info".to_owned(),
        other => inline(other),
    }
}

/// `CRITICAL` for the grades the scan gives. Other grades are shown as they are.
fn grade_label(grade: Option<&String>) -> String {
    match grade.map(String::as_str) {
        Some(grade @ ("critical" | "warning" | "healthy")) => grade.to_uppercase(),
        Some(grade) => inline(grade),
        None => "N/A".to_owned(),
    }
}

/// Text on one line, with each character that Markdown reads as markup escaped.
fn inline(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for character in text.chars() {
        match character {
            '\r' | '\n' => escaped.push(' '),
            '\\' | '`' | '*' | '_' | '[' | ']' | '<' | '>' | '~' => {
                escaped.push('\\');
                escaped.push(character);
            }
            _ => escaped.push(character),
        }
    }
    escaped
}

/// The longest run of backticks in the text.
fn longest_backtick_run(text: &str) -> usize {
    text.split(|character| character != '`')
        .map(str::len)
        .max()
        .unwrap_or(0)
}

/// Text as inline code, between more backticks than it holds.
fn code_span(text: &str) -> String {
    let text = text.replace(['\r', '\n'], " ");
    let fence = "`".repeat(longest_backtick_run(&text) + 1);
    let padding = if text.starts_with('`') || text.ends_with('`') {
        " "
    } else {
        ""
    };
    format!("{fence}{padding}{text}{padding}{fence}")
}

/// Text as a code block in a list item, between more backticks than it holds.
fn code_block(lines: &mut Vec<String>, text: &str) {
    let fence = format!("  {}", "`".repeat(longest_backtick_run(text).max(2) + 1));
    lines.push(fence.clone());
    for line in text.lines() {
        lines.push(format!("  {line}"));
    }
    lines.push(fence);
}

pub(super) fn write(report: &Contents) -> String {
    let mut lines: Vec<String> = Vec::new();
    let mut push = |line: String| lines.push(line);

    push(format!("# Security Report: {}", inline(&report.repo_name)));
    push(String::new());
    push(format!("**Date:** {}", report.date));
    push(format!(
        "**Scanner Score:** {} / 100",
        report
            .score
            .map_or("N/A".to_owned(), |score| score.to_string())
    ));
    if let Some((score, grade)) = &report.reviewed {
        push(format!(
            "**Reviewed Score:** {score} / 100 ({})",
            grade_label(grade.as_ref())
        ));
    }
    push(format!("**Grade:** {}", grade_label(report.grade.as_ref())));
    push(format!(
        "**Recommendation:** {}",
        report
            .recommendation
            .as_ref()
            .map_or("N/A".to_owned(), |recommendation| inline(
                &recommendation.to_uppercase()
            ))
    ));
    if let Some(reason) = &report.reason {
        push(format!("**Reason:** {}", inline(reason)));
    }
    push(format!(
        "**Tests Passed:** {} | **Tests Failed:** {}",
        report.tests_passed, report.tests_failed
    ));
    if let Some(reviewed_on) = &report.reviewed_on {
        push(format!("**Reviewed:** {reviewed_on}"));
        if let Some(notes) = &report.review_notes {
            push(format!("**Review Notes:** {}", inline(notes)));
        }
    }
    push(String::new());

    push("## Severity Summary".to_owned());
    push(String::new());
    push("| Severity | Count |".to_owned());
    push("|----------|-------|".to_owned());
    for (severity, count) in SEVERITIES.iter().zip(&report.counts) {
        push(format!("| {} | {} |", badge(severity), inline(count)));
    }
    push(String::new());

    push("## Findings".to_owned());
    push(String::new());
    if report.groups.is_empty() {
        push("No findings detected.".to_owned());
        push(String::new());
    }
    for group in &report.groups {
        lines.push(format!("### {}", inline(&group.name)));
        lines.push(String::new());
        for item in &group.items {
            let (before, after) = if item.dismissed {
                ("~~", "~~ [DISMISSED]")
            } else {
                ("", "")
            };
            lines.push(format!(
                "- {before}{}: {}{after}",
                badge(&item.severity),
                inline(&item.message)
            ));
            if let Some(note) = &item.review_note {
                let carried = if item.auto_dismissed {
                    " *(auto-dismissed from previous scan)*"
                } else {
                    ""
                };
                lines.push(format!("  - **Review Note:** {}{carried}", inline(note)));
            }
            if let Some(file) = &item.file {
                let line = item
                    .line
                    .map_or(String::new(), |line| format!(" (line {line})"));
                lines.push(format!("  - **File:** {}{line}", code_span(file)));
            }
            if let Some(snippet) = &item.code_snippet {
                code_block(&mut lines, snippet);
            }
            if let Some(remediation) = &item.remediation {
                lines.push(format!("  - **Remediation:** {}", inline(remediation)));
            }
        }
        lines.push(String::new());
    }

    lines.push("---".to_owned());
    lines.push("*Generated by RepoVault Security Scanner*".to_owned());
    lines.join("\n")
}
