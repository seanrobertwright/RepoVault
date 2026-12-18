//! The secrets, licence and dependency scanners give the findings that the Next.js ones
//! gave on the repos in `fixtures/scan-repos.json`, which the TypeScript tests read too.

use std::{fs, path::Path};

use repovault_core::security::{Check, Finding, scan_folder};
use serde_json::Value;

const SHARED: &str = include_str!("fixtures/scan-repos.json");

/// A file's content: text, or parts that are joined together.
fn content(file: &Value) -> String {
    match file {
        Value::String(text) => text.clone(),
        Value::Array(parts) => parts
            .iter()
            .map(|part| match part {
                Value::String(text) => text.clone(),
                part => part["repeat"]
                    .as_str()
                    .unwrap()
                    .repeat(part["times"].as_u64().unwrap() as usize),
            })
            .collect(),
        other => panic!("a file is text or a list of parts, not {other}"),
    }
}

fn write_repo(folder: &Path, files: &serde_json::Map<String, Value>) {
    for (path, file) in files {
        let path = folder.join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, content(file)).unwrap();
    }
}

/// The findings as JSON, in an order that doesn't depend on the order of the files.
fn sorted(findings: Vec<Value>) -> Vec<Value> {
    let mut findings = findings;
    findings.sort_by_key(|finding| finding.to_string());
    findings
}

#[test]
fn give_the_findings_of_the_next_js_scanners_on_the_shared_repos() {
    let shared: Value = serde_json::from_str(SHARED).unwrap();
    for repo in shared["repos"].as_array().unwrap() {
        let name = repo["name"].as_str().unwrap();
        let folder = tempfile::tempdir().unwrap();
        write_repo(folder.path(), repo["files"].as_object().unwrap());
        for (id, expected) in repo["findings"].as_object().unwrap() {
            let check: Check = id.parse().unwrap();
            let findings: Vec<Finding> = scan_folder(check, folder.path()).unwrap();
            let found = findings
                .iter()
                .map(|finding| serde_json::to_value(finding).unwrap())
                .collect();
            assert_eq!(
                sorted(found),
                sorted(expected.as_array().unwrap().clone()),
                "{id} on {name}"
            );
        }
    }
}

#[test]
fn are_the_ones_that_have_moved() {
    let moved: Vec<&str> = Check::ALL
        .iter()
        .filter(|check| check.has_moved())
        .map(|check| check.id())
        .collect();
    assert_eq!(moved, ["secrets", "license", "dependency-health"]);
}
