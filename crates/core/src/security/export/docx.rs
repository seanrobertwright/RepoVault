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

use super::{Contents, Item, Severity, file_and_line, review_note, upper_or_none};
use crate::Error;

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
    for (severity, count) in Severity::ALL.iter().zip(&report.counts) {
        rows.push(TableRow::new(vec![
            cell(&severity.label(), false),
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
                    .color(item.level.map_or("000000", Severity::colour)),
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

/// The title, the report's details and the severity table's heading.
fn summary(report: &Contents) -> Vec<Paragraph> {
    let mut paragraphs = vec![
        heading(&format!("Security Report: {}", report.repo_name), "Title"),
        labelled("Date: ", &report.date),
        labelled("Scanner Score: ", &report.scanner_score()),
    ];
    if let Some(reviewed) = report.reviewed_score() {
        paragraphs.push(labelled("Reviewed Score: ", &reviewed));
    }
    paragraphs.push(labelled("Grade: ", &upper_or_none(report.grade.as_ref())));
    paragraphs.push(labelled(
        "Recommendation: ",
        &upper_or_none(report.recommendation.as_ref()),
    ));
    if let Some(reason) = &report.reason {
        paragraphs.push(labelled("Reason: ", reason));
    }
    if let Some(reviewed_on) = &report.reviewed_on {
        paragraphs.push(labelled("Reviewed: ", reviewed_on));
        if let Some(notes) = &report.review_notes {
            paragraphs.push(labelled("Review Notes: ", notes));
        }
    }
    paragraphs.push(
        Paragraph::new()
            .add_run(Run::new().add_text("Tests Passed: ").bold())
            .add_run(Run::new().add_text(report.tests_passed.to_string()))
            .add_run(Run::new().add_text("  |  Tests Failed: ").bold())
            .add_run(Run::new().add_text(report.tests_failed.to_string())),
    );
    paragraphs.push(Paragraph::new());
    paragraphs.push(heading("Severity Summary", "Heading1"));
    paragraphs
}

/// The findings by check, and the footer.
fn findings(report: &Contents) -> Vec<Paragraph> {
    let mut paragraphs = vec![heading("Findings", "Heading1")];
    for group in &report.groups {
        paragraphs.push(heading(&group.name, "Heading2"));
        paragraphs.extend(group.items.iter().flat_map(finding));
    }
    if report.groups.is_empty() {
        paragraphs.push(Paragraph::new().add_run(Run::new().add_text("No findings detected.")));
    }
    paragraphs.push(Paragraph::new());
    paragraphs.push(
        Paragraph::new().align(AlignmentType::Center).add_run(
            Run::new()
                .add_text("Generated by RepoVault Security Scanner")
                .italic()
                .color("9CA3AF"),
        ),
    );
    paragraphs
}

pub(super) fn write(report: &Contents) -> Result<Vec<u8>, Error> {
    let add = |docx: Docx, paragraphs: Vec<Paragraph>| {
        paragraphs.into_iter().fold(docx, Docx::add_paragraph)
    };
    let docx = add(styles(Docx::new()), summary(report)).add_table(severity_table(report));
    let docx = add(docx, findings(report));

    let mut file = Cursor::new(Vec::new());
    docx.build()
        .pack(&mut file)
        .map_err(|error| Error::Export(format!("the Word file couldn't be written: {error}")))?;
    Ok(file.into_inner())
}
