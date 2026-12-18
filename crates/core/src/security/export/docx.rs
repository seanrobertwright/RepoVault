//! The report as a Word file, with the paragraphs of the Next.js export. Its severity
//! table now comes under "Severity Summary", where the Next.js file had put the
//! "Findings" heading above it.
//!
//! docx-rs writes all text as XML text, so text from the report can't add markup.

use std::io::Cursor;

use docx_rs::{
    AlignmentType, BorderType, Docx, Paragraph, Run, RunFonts, Style, StyleType, Table, TableCell,
    TableCellBorder, TableCellBorderPosition, TableCellBorders, TableRow, WidthType,
};

use super::{Contents, Item, SEVERITIES, capitalised, file_and_line, review_note};
use crate::Error;

/// Colours of the severities' labels.
fn colour(severity: &str) -> &'static str {
    match severity {
        "critical" => "DC2626",
        "high" => "EA580C",
        "medium" => "CA8A04",
        "low" => "2563EB",
        "info" => "6B7280",
        _ => "000000",
    }
}

/// Indents a finding's details, in twentieths of a point.
const DETAIL_INDENT: i32 = 360;
const GREY: &str = "6B7280";

fn heading(text: &str, style: &str) -> Paragraph {
    Paragraph::new()
        .style(style)
        .add_run(Run::new().add_text(text))
}

/// `Label: value`, with the label in bold.
fn labelled(label: &str, value: &str) -> Paragraph {
    Paragraph::new()
        .add_run(Run::new().add_text(label).bold())
        .add_run(Run::new().add_text(value))
}

fn upper_or_none(text: Option<&String>) -> String {
    text.map_or("N/A".to_owned(), |text| text.to_uppercase())
}

fn cell(text: &str, header: bool) -> TableCell {
    let border = |position| {
        TableCellBorder::new(position)
            .border_type(BorderType::Single)
            .size(1)
            .color("CCCCCC")
    };
    let borders = [
        TableCellBorderPosition::Top,
        TableCellBorderPosition::Bottom,
        TableCellBorderPosition::Left,
        TableCellBorderPosition::Right,
    ]
    .into_iter()
    .fold(TableCellBorders::new(), |borders, position| {
        borders.set(border(position))
    });
    let run = Run::new().add_text(text);
    TableCell::new()
        .add_paragraph(Paragraph::new().add_run(if header { run.bold() } else { run }))
        // Fiftieths of a percent: half the table each.
        .width(2500, WidthType::Pct)
        .set_borders(borders)
}

fn severity_table(report: &Contents) -> Table {
    let mut rows = vec![TableRow::new(vec![
        cell("Severity", true),
        cell("Count", true),
    ])];
    for (severity, count) in SEVERITIES.iter().zip(&report.counts) {
        rows.push(TableRow::new(vec![
            cell(&capitalised(severity), false),
            cell(count, false),
        ]));
    }
    // Half the page's width.
    Table::new(rows).width(2500, WidthType::Pct)
}

fn finding(item: &Item) -> Vec<Paragraph> {
    let strike = |run: Run| if item.dismissed { run.strike() } else { run };
    let dismissed = if item.dismissed { " [DISMISSED]" } else { "" };
    let detail = || Paragraph::new().indent(Some(DETAIL_INDENT), None, None, None);
    let mut paragraphs = vec![
        Paragraph::new()
            .add_run(strike(
                Run::new()
                    .add_text(format!("[{}]{dismissed} ", item.severity.to_uppercase()))
                    .bold()
                    .color(colour(&item.severity)),
            ))
            .add_run(strike(Run::new().add_text(&item.message))),
    ];
    if let Some(note) = review_note(item) {
        let grey = |text: &str| Run::new().add_text(text).italic().size(18).color(GREY);
        paragraphs.push(
            detail()
                .add_run(grey("Review note: ").bold())
                .add_run(grey(&note)),
        );
    }
    if let Some(file) = file_and_line(item) {
        paragraphs.push(
            detail()
                .add_run(Run::new().add_text("File: ").bold().size(18))
                .add_run(Run::new().add_text(file).size(18)),
        );
    }
    if let Some(snippet) = &item.code_snippet {
        paragraphs.push(
            detail().add_run(
                Run::new()
                    .add_text(snippet)
                    .fonts(RunFonts::new().ascii("Courier New").hi_ansi("Courier New"))
                    .size(16),
            ),
        );
    }
    if let Some(remediation) = &item.remediation {
        paragraphs.push(
            detail()
                .add_run(
                    Run::new()
                        .add_text("Remediation: ")
                        .bold()
                        .color("059669")
                        .size(18),
                )
                .add_run(Run::new().add_text(remediation).size(18)),
        );
    }
    paragraphs
}

/// The heading styles that Word's own templates have.
fn styles(docx: Docx) -> Docx {
    let style = |id: &str, name: &str, size: usize| {
        Style::new(id, StyleType::Paragraph)
            .name(name)
            .based_on("Normal")
            .next("Normal")
            .q_format(true)
            .size(size)
    };
    docx.add_style(style("Title", "Title", 56))
        .add_style(style("Heading1", "heading 1", 32).bold().color("2E74B5"))
        .add_style(style("Heading2", "heading 2", 26).bold().color("2E74B5"))
}

pub(super) fn write(report: &Contents) -> Result<Vec<u8>, Error> {
    let mut docx = styles(Docx::new());
    let mut add = |paragraph: Paragraph| docx = std::mem::take(&mut docx).add_paragraph(paragraph);

    add(heading(
        &format!("Security Report: {}", report.repo_name),
        "Title",
    ));
    add(labelled("Date: ", &report.date));
    add(labelled(
        "Scanner Score: ",
        &format!(
            "{} / 100",
            report
                .score
                .map_or("N/A".to_owned(), |score| score.to_string())
        ),
    ));
    if let Some((score, grade)) = &report.reviewed {
        let grade = grade.as_deref().unwrap_or_default().to_uppercase();
        add(labelled(
            "Reviewed Score: ",
            &format!("{score} / 100 ({grade})"),
        ));
    }
    add(labelled("Grade: ", &upper_or_none(report.grade.as_ref())));
    add(labelled(
        "Recommendation: ",
        &upper_or_none(report.recommendation.as_ref()),
    ));
    if let Some(reason) = &report.reason {
        add(labelled("Reason: ", reason));
    }
    if let Some(reviewed_on) = &report.reviewed_on {
        add(labelled("Reviewed: ", reviewed_on));
        if let Some(notes) = &report.review_notes {
            add(labelled("Review Notes: ", notes));
        }
    }
    add(Paragraph::new()
        .add_run(Run::new().add_text("Tests Passed: ").bold())
        .add_run(Run::new().add_text(report.tests_passed.to_string()))
        .add_run(Run::new().add_text("  |  Tests Failed: ").bold())
        .add_run(Run::new().add_text(report.tests_failed.to_string())));
    add(Paragraph::new());
    add(heading("Severity Summary", "Heading1"));
    docx = docx.add_table(severity_table(report));

    let mut add = |paragraph: Paragraph| docx = std::mem::take(&mut docx).add_paragraph(paragraph);
    add(heading("Findings", "Heading1"));
    for group in &report.groups {
        add(heading(&group.name, "Heading2"));
        for item in &group.items {
            finding(item).into_iter().for_each(&mut add);
        }
    }
    if report.groups.is_empty() {
        add(Paragraph::new().add_run(Run::new().add_text("No findings detected.")));
    }
    add(Paragraph::new());
    add(Paragraph::new().align(AlignmentType::Center).add_run(
        Run::new()
            .add_text("Generated by RepoVault Security Scanner")
            .italic()
            .color("9CA3AF"),
    ));

    let mut file = Cursor::new(Vec::new());
    docx.build()
        .pack(&mut file)
        .map_err(|error| Error::Export(format!("the Word file couldn't be written: {error}")))?;
    Ok(file.into_inner())
}
