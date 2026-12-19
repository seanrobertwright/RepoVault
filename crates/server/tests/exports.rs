//! A security report exported as PDF and Word. The contract suite shows the answers and
//! the Markdown, but a golden file can't hold a PDF or Word file. These read the text in
//! the files and compare it with the files that the Next.js handler made of the same
//! report, in `fixtures/exports`.

use std::collections::BTreeSet;

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use pdf_extract::{Document, Object};
use regex::Regex;
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, MasterKey, github::GitHub,
    security::Scans,
};
use repovault_server::{Build, SESSION_COOKIE, Ui};
use serde_json::Value;
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;
use tower::ServiceExt;

/// The report that the fixtures were made of, with its columns' names.
const REPORT: &str = include_str!("fixtures/exports/report.json");
/// What the Next.js handler made of `REPORT`.
const TODAY_PDF: &[u8] = include_bytes!("fixtures/exports/today.pdf");
const TODAY_DOCX: &[u8] = include_bytes!("fixtures/exports/today.docx");

struct App {
    folder: TempDir,
    router: Router,
    cookie: String,
    user_id: String,
}

/// The API, with Ada signed in.
async fn app() -> App {
    let folder = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(folder.path().join("ui")).unwrap();
    std::fs::write(
        folder.path().join("ui/index.html"),
        "<title>RepoVault</title>",
    )
    .unwrap();
    let database = Database::open(
        DataDir::open(&folder.path().join("data")).unwrap(),
        repovault_core::FieldKey::new(&repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap()),
    )
    .await
    .unwrap();
    let scans = Scans::start(database.clone(), GitHub::new(None))
        .await
        .unwrap();
    let router = repovault_server::router(
        database.clone(),
        Ai::new(
            database.clone(),
            FieldKey::new(&MasterKey::generate()),
            AiConfig::default(),
        ),
        Ui::open(&folder.path().join("ui")).unwrap(),
        Build::Web,
        None,
        None,
        GitHub::new(None),
        scans,
    );
    let user = GitHubUser {
        id: 101,
        login: "ada".to_owned(),
        name: None,
        email: None,
        avatar_url: None,
    };
    let user_id = database
        .sign_in_with_github(&user, &"token-ada".to_owned().into(), "repo")
        .await
        .unwrap()
        .unwrap();
    let (session, _) = database.start_session(&user_id).await.unwrap().unwrap();
    App {
        folder,
        router,
        cookie: format!("{SESSION_COOKIE}={}", session.expose()),
        user_id,
    }
}

impl App {
    /// Saves a finished report of Ada's with the columns of `REPORT`, changed by `change`.
    async fn save_report(&self, id: &str, change: impl FnOnce(&mut Value)) {
        let mut report: Value = serde_json::from_str(REPORT).unwrap();
        change(&mut report);
        let columns = report.as_object().unwrap();
        let names: Vec<&str> = columns.keys().map(String::as_str).collect();
        let sql = format!(
            "INSERT INTO SecurityReport (id, userId, repoUrl, preset, selectedTests, status, \
             totalTests, completedTests, updatedAt, {}) \
             VALUES (?, ?, 'https://github.com/acme/alpha', 'full', '[]', 'completed', 2, 2, \
             '2026-01-01T09:00:00.000+00:00', {})",
            names.join(", "),
            vec!["?"; names.len()].join(", "),
        );
        let mut connection = SqliteConnection::connect_with(
            &SqliteConnectOptions::new().filename(self.folder.path().join("data/dev.db")),
        )
        .await
        .unwrap();
        let mut query = sqlx::query(sqlx::AssertSqlSafe(sql))
            .bind(id.to_owned())
            .bind(self.user_id.clone());
        for value in columns.values() {
            query = match value {
                Value::Number(number) => query.bind(number.as_i64()),
                Value::String(text) => query.bind(text.clone()),
                _ => query.bind(None::<String>),
            };
        }
        query.execute(&mut connection).await.unwrap();
        connection.close().await.unwrap();
    }

    /// Exports the report, and returns the file's type and bytes.
    async fn export(&self, id: &str, format: &str) -> (String, Vec<u8>) {
        let request = Request::get(format!("/api/security/reports/{id}/export?format={format}"))
            .header("cookie", &self.cookie)
            .body(Body::empty())
            .unwrap();
        let response = self.router.clone().oneshot(request).await.unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let content_type = response.headers()["content-type"]
            .to_str()
            .unwrap()
            .to_owned();
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (content_type, bytes.to_vec())
    }
}

/// The PDF's text without white space. The two backends break lines and space words
/// differently, and the text reader guesses where a line ends from how far down the
/// next one starts.
fn pdf_text(pdf: &[u8]) -> String {
    without_spaces(&pdf_extract::extract_text_from_mem(pdf).unwrap())
}

fn without_spaces(text: &str) -> String {
    text.split_whitespace().collect()
}

/// The names of the PDF's fonts whose glyphs aren't in the file, so that each machine
/// shows them with whatever font it has.
fn fonts_not_embedded(pdf: &[u8]) -> BTreeSet<String> {
    let document = Document::load_mem(pdf).unwrap();
    let name = |dictionary: &pdf_extract::Dictionary, key: &[u8]| {
        dictionary
            .get(key)
            .and_then(Object::as_name)
            .map(|name| String::from_utf8_lossy(name).into_owned())
            .unwrap_or_default()
    };
    let mut missing = BTreeSet::new();
    for object in document.objects.values() {
        let Ok(dictionary) = object.as_dict() else {
            continue;
        };
        match name(dictionary, b"Type").as_str() {
            "Font"
                if !matches!(name(dictionary, b"Subtype").as_str(), "Type0" | "Type3")
                    && !dictionary.has(b"FontDescriptor") =>
            {
                missing.insert(name(dictionary, b"BaseFont"));
            }
            "FontDescriptor"
                if ![&b"FontFile"[..], b"FontFile2", b"FontFile3"]
                    .iter()
                    .any(|key| dictionary.has(key)) =>
            {
                missing.insert(name(dictionary, b"FontName"));
            }
            _ => {}
        }
    }
    missing
}

/// The text of each paragraph of a Word file, in order, including those in tables.
fn docx_paragraphs(docx: &[u8]) -> Vec<String> {
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(docx)).unwrap();
    let mut xml = String::new();
    std::io::Read::read_to_string(&mut archive.by_name("word/document.xml").unwrap(), &mut xml)
        .unwrap();
    let paragraph = Regex::new(r"(?s)<w:p(?:\s[^>]*)?(?:/>|>(.*?)</w:p>)").unwrap();
    let text = Regex::new(r"(?s)<w:t(?:\s[^>]*)?>(.*?)</w:t>").unwrap();
    paragraph
        .captures_iter(&xml)
        .map(|found| {
            let body = found.get(1).map_or("", |body| body.as_str());
            text.captures_iter(body)
                .map(|run| unescape(&run[1]))
                .collect()
        })
        .collect()
}

/// Each finding's label, such as `[HIGH]`, with its colour, in a Word file.
fn label_colours(docx: &[u8]) -> BTreeSet<(String, String)> {
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(docx)).unwrap();
    let mut xml = String::new();
    std::io::Read::read_to_string(&mut archive.by_name("word/document.xml").unwrap(), &mut xml)
        .unwrap();
    let colour = Regex::new(r#"<w:color w:val="([0-9A-Fa-f]{6})""#).unwrap();
    let label = Regex::new(r"<w:t(?:\s[^>]*)?>(\[[A-Z]+\])").unwrap();
    xml.split("</w:r>")
        .filter_map(|run| {
            let label = label.captures(run)?[1].to_owned();
            let colour = colour.captures(run)?[1].to_uppercase();
            Some((label, colour))
        })
        .collect()
}

fn unescape(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

#[tokio::test]
async fn the_pdf_holds_the_same_text_as_today() {
    let app = app().await;
    app.save_report("report-1", |_| {}).await;

    let (content_type, pdf) = app.export("report-1", "pdf").await;

    assert_eq!(content_type, "application/pdf");
    assert_eq!(pdf_text(&pdf), pdf_text(TODAY_PDF));
}

#[tokio::test]
async fn the_pdf_carries_its_fonts() {
    let app = app().await;
    app.save_report("report-1", |_| {}).await;

    let (_, pdf) = app.export("report-1", "pdf").await;

    assert_eq!(fonts_not_embedded(&pdf), BTreeSet::new());
    // Today's PDF uses the reader's own Helvetica and Courier.
    assert!(fonts_not_embedded(TODAY_PDF).contains("Helvetica"));
}

#[tokio::test]
async fn the_same_report_gives_the_same_files() {
    let app = app().await;
    app.save_report("report-1", |_| {}).await;

    for format in ["pdf", "docx"] {
        let (_, first) = app.export("report-1", format).await;
        let (_, second) = app.export("report-1", format).await;
        assert!(first == second, "two {format} files of one report differ");
    }
}

#[tokio::test]
async fn the_word_file_holds_the_same_paragraphs_as_today() {
    let app = app().await;
    app.save_report("report-1", |_| {}).await;

    let (content_type, docx) = app.export("report-1", "docx").await;

    assert_eq!(
        content_type,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    let mut today = docx_paragraphs(TODAY_DOCX);
    // Today's file puts the "Findings" heading above the severity table, which belongs
    // to "Severity Summary". The table now comes first.
    let findings = today.iter().position(|text| text == "Findings").unwrap();
    let heading = today.remove(findings);
    let after_table = today.iter().position(|text| text == "Info").unwrap() + 2;
    today.insert(after_table, heading);
    assert_eq!(docx_paragraphs(&docx), today);
}

#[tokio::test]
async fn the_word_file_colours_each_severity_as_today() {
    let app = app().await;
    app.save_report("report-1", |_| {}).await;

    let (_, docx) = app.export("report-1", "docx").await;

    let today = label_colours(TODAY_DOCX);
    assert!(!today.is_empty(), "today's file has no coloured labels");
    assert_eq!(label_colours(&docx), today);
}

/// Typst markup, Word's XML and line breaks, as a scanned repo could write them.
const HOSTILE: &str = "#set page(width: 1cm) = Heading *bold* </w:t></w:r><w:r><w:t>injected";

#[tokio::test]
async fn text_from_the_repo_stays_text() {
    let app = app().await;
    app.save_report("report-1", |report| {
        let finding = serde_json::json!([{
            "testId": "secrets",
            "testName": "Secrets #strong[x]",
            "severity": "high",
            "message": HOSTILE,
            "file": "]] #panic()",
            "codeSnippet": "```\n#pagebreak()",
            "remediation": "\\ $ x $ @label <tag>",
        }]);
        report["findings"] = Value::String(finding.to_string());
        report["reviewNotes"] = Value::String("#include \"/etc/passwd\"".to_owned());
    })
    .await;

    let (_, pdf) = app.export("report-1", "pdf").await;
    let text = pdf_text(&pdf);
    for part in [
        HOSTILE,
        "Secrets #strong[x]",
        "File: ]] #panic()",
        "``` #pagebreak()",
        "Remediation: \\ $ x $ @label <tag>",
        "#include \"/etc/passwd\"",
    ] {
        assert!(
            text.contains(&without_spaces(part)),
            "the PDF lost {part:?}: {text}"
        );
    }
    assert_eq!(
        pdf_extract::extract_text_from_mem_by_pages(&pdf)
            .unwrap()
            .len(),
        1
    );

    let (_, docx) = app.export("report-1", "docx").await;
    let paragraphs = docx_paragraphs(&docx);
    assert!(
        paragraphs.contains(&format!("[HIGH] {HOSTILE}")),
        "{paragraphs:?}"
    );
    assert!(!paragraphs.contains(&"injected".to_owned()));
}
