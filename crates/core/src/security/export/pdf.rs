//! The report as a PDF, laid out by Typst with the fonts built into the program, so it
//! looks the same on every machine. It has the lines of the Next.js export.
//!
//! The layout in `report.typ` reads the report from JSON, so text from a scanned repo is
//! always data, never Typst markup.

use std::{path::PathBuf, sync::LazyLock};

use serde::Serialize;
use typst::{
    Library, LibraryExt, World,
    diag::{FileError, FileResult, SourceDiagnostic},
    foundations::{Bytes, Datetime, Duration},
    syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot},
    text::{Font, FontBook},
    utils::LazyHash,
};
use typst_layout::PagedDocument;
use typst_pdf::PdfOptions;

use super::{Contents, Group, Item, SEVERITIES, capitalised, file_and_line, review_note};
use crate::Error;

const LAYOUT: &str = include_str!("report.typ");

/// A label and its value, on one line.
#[derive(Serialize)]
struct Row {
    label: String,
    value: String,
}

#[derive(Serialize)]
struct Finding {
    /// Its colour.
    severity: String,
    /// `[HIGH] API key`.
    headline: String,
    dismissed: bool,
    note: Option<String>,
    file: Option<String>,
    snippet: Option<String>,
    remediation: Option<String>,
}

#[derive(Serialize)]
struct FindingGroup {
    name: String,
    findings: Vec<Finding>,
}

/// What `report.typ` reads.
#[derive(Serialize)]
struct Data {
    title: String,
    rows: Vec<Row>,
    severities: Vec<Row>,
    groups: Vec<FindingGroup>,
}

fn row(label: &str, value: String) -> Row {
    Row {
        label: label.to_owned(),
        value,
    }
}

fn upper_or_none(text: Option<&String>) -> String {
    text.map_or("N/A".to_owned(), |text| text.to_uppercase())
}

fn finding(item: &Item) -> Finding {
    let dismissed = if item.dismissed { " [DISMISSED]" } else { "" };
    Finding {
        severity: item.severity.clone(),
        headline: format!(
            "[{}]{dismissed} {}",
            item.severity.to_uppercase(),
            item.message
        ),
        dismissed: item.dismissed,
        note: review_note(item).map(|note| format!("Review note: {note}")),
        file: file_and_line(item).map(|file| format!("File: {file}")),
        snippet: item.code_snippet.clone(),
        remediation: item
            .remediation
            .as_ref()
            .map(|remediation| format!("Remediation: {remediation}")),
    }
}

fn data(report: &Contents) -> Data {
    let mut rows = vec![
        row("Date:", report.date.clone()),
        row(
            "Scanner Score:",
            format!(
                "{} / 100",
                report
                    .score
                    .map_or("N/A".to_owned(), |score| score.to_string())
            ),
        ),
    ];
    if let Some((score, grade)) = &report.reviewed {
        let grade = grade.as_deref().unwrap_or_default().to_uppercase();
        rows.push(row("Reviewed Score:", format!("{score} / 100 ({grade})")));
    }
    rows.push(row("Grade:", upper_or_none(report.grade.as_ref())));
    rows.push(row(
        "Recommendation:",
        upper_or_none(report.recommendation.as_ref()),
    ));
    if let Some(reviewed_on) = &report.reviewed_on {
        rows.push(row("Reviewed:", reviewed_on.clone()));
        if let Some(notes) = &report.review_notes {
            rows.push(row("Review Notes:", notes.clone()));
        }
    }
    Data {
        title: format!("Security Report: {}", report.repo_name),
        rows,
        severities: SEVERITIES
            .iter()
            .zip(&report.counts)
            .map(|(severity, count)| Row {
                label: capitalised(severity),
                value: count.clone(),
            })
            .collect(),
        groups: report
            .groups
            .iter()
            .map(|Group { name, items }| FindingGroup {
                name: name.clone(),
                findings: items.iter().map(finding).collect(),
            })
            .collect(),
    }
}

/// The standard library and the built-in fonts, made once.
struct Shared {
    library: LazyHash<Library>,
    book: LazyHash<FontBook>,
    fonts: Vec<Font>,
}

static SHARED: LazyLock<Shared> = LazyLock::new(|| {
    let fonts: Vec<Font> = typst_assets::fonts()
        .flat_map(|data| Font::iter(Bytes::new(data)))
        .collect();
    Shared {
        library: LazyHash::new(<Library as LibraryExt>::default()),
        book: LazyHash::new(FontBook::from_fonts(&fonts)),
        fonts,
    }
});

fn file_id(path: &str) -> FileId {
    FileId::new(RootedPath::new(
        VirtualRoot::Project,
        VirtualPath::new(path).expect("the path is valid"),
    ))
}

/// The files Typst can see: the layout and the report. It has no others, and no fonts
/// but the built-in ones.
struct ReportWorld {
    main: Source,
    data_id: FileId,
    data: Bytes,
}

impl World for ReportWorld {
    fn library(&self) -> &LazyHash<Library> {
        &SHARED.library
    }

    fn book(&self) -> &LazyHash<FontBook> {
        &SHARED.book
    }

    fn main(&self) -> FileId {
        self.main.id()
    }

    fn source(&self, id: FileId) -> FileResult<Source> {
        if id == self.main.id() {
            Ok(self.main.clone())
        } else {
            Err(not_found(id))
        }
    }

    fn file(&self, id: FileId) -> FileResult<Bytes> {
        if id == self.data_id {
            Ok(self.data.clone())
        } else {
            Err(not_found(id))
        }
    }

    fn font(&self, index: usize) -> Option<Font> {
        SHARED.fonts.get(index).cloned()
    }

    /// The PDF doesn't depend on the day it is made.
    fn today(&self, _offset: Option<Duration>) -> Option<Datetime> {
        None
    }
}

fn not_found(id: FileId) -> FileError {
    FileError::NotFound(PathBuf::from(id.vpath().get_with_slash()))
}

pub(super) fn write(report: &Contents) -> Result<Vec<u8>, Error> {
    let failed = |what: &str, messages: Vec<String>| {
        Error::Export(format!(
            "the PDF couldn't be {what}: {}",
            messages.join("; ")
        ))
    };
    let data = serde_json::to_vec(&data(report))
        .map_err(|error| failed("written", vec![error.to_string()]))?;
    let world = ReportWorld {
        main: Source::new(file_id("/main.typ"), LAYOUT.to_owned()),
        data_id: file_id("/report.json"),
        data: Bytes::new(data),
    };
    let document = typst::compile::<PagedDocument>(&world)
        .output
        .map_err(|errors| failed("laid out", messages(&errors)))?;
    typst_pdf::pdf(&document, &PdfOptions::default())
        .map_err(|errors| failed("written", messages(&errors)))
}

fn messages(diagnostics: &[SourceDiagnostic]) -> Vec<String> {
    diagnostics
        .iter()
        .map(|diagnostic| diagnostic.message.to_string())
        .collect()
}
