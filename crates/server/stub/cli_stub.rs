//! A stand-in for `claude`, `codex` and `gh` in the tests. Copied into a folder under the
//! name of the program it stands in for, it reads what to do from `script.json` beside
//! it, and writes each time it was run to `calls.jsonl` beside it.
//!
//! `script.json`:
//!
//! - `version`: what `--version` prints.
//! - `signed_in`: whether `claude auth status`, `codex login status` and `gh auth token`
//!   succeed.
//! - `token`: what `gh auth token` prints.
//! - `runs`: for any other run, the first whose `when` is in the text on standard input
//!   (or that has no `when`) says what to do:
//!   - `lines`: printed one by one. `{file}` in a line becomes the contents of the file
//!     whose path follows `read_after` in the input.
//!   - `delay_ms`: the wait before each line.
//!   - `stderr`: printed to standard error.
//!   - `exit`: the exit code, 0 when left out.
//!   - `child`: starts a child of its own first, which appends to `heartbeat` beside
//!     the program every 20 ms until it is stopped.
//!   - `hang`: waits for ever after the lines.

use std::{
    env, fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, ExitCode, Stdio},
    thread,
    time::Duration,
};

use serde_json::{Value, json};

fn main() -> ExitCode {
    let arguments: Vec<String> = env::args().skip(1).collect();
    let folder = folder();
    if arguments.first().map(String::as_str) == Some("__heartbeat") {
        loop {
            let mut file = fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(folder.join("heartbeat"))
                .unwrap();
            file.write_all(b".").unwrap();
            drop(file);
            thread::sleep(Duration::from_millis(20));
        }
    }
    let script: Value =
        serde_json::from_str(&fs::read_to_string(folder.join("script.json")).unwrap()).unwrap();
    let signed_in = script["signed_in"].as_bool().unwrap_or(true);
    let words: Vec<&str> = arguments.iter().map(String::as_str).collect();
    match words.as_slice() {
        ["--version"] => {
            record(&folder, &arguments, "");
            println!("{}", script["version"].as_str().unwrap_or("1.0.0"));
            return ExitCode::SUCCESS;
        }
        ["auth", "status", ..] | ["login", "status"] => {
            record(&folder, &arguments, "");
            if signed_in {
                println!("{}", json!({ "loggedIn": true }));
                return ExitCode::SUCCESS;
            }
            println!("{}", json!({ "loggedIn": false }));
            eprintln!("Not logged in");
            return ExitCode::from(1);
        }
        ["auth", "token"] => {
            record(&folder, &arguments, "");
            if signed_in {
                println!("{}", script["token"].as_str().unwrap_or("gho_stub"));
                return ExitCode::SUCCESS;
            }
            eprintln!("no oauth token found for github.com");
            return ExitCode::from(1);
        }
        _ => {}
    }

    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).unwrap();
    record(&folder, &arguments, &input);
    let empty = Vec::new();
    let runs = script["runs"].as_array().unwrap_or(&empty);
    let Some(run) = runs
        .iter()
        .find(|run| run["when"].as_str().is_none_or(|when| input.contains(when)))
    else {
        eprintln!("The script has no run for this input");
        return ExitCode::from(2);
    };
    if run["child"].as_bool() == Some(true) {
        // The child is meant to outlive this program, as one a real CLI leaves behind.
        #[allow(clippy::zombie_processes)]
        Command::new(env::current_exe().unwrap())
            .arg("__heartbeat")
            .stdin(Stdio::null())
            .spawn()
            .unwrap();
        // Lets the child start before anything can stop this program.
        while !folder.join("heartbeat").exists() {
            thread::sleep(Duration::from_millis(10));
        }
    }
    let file = run["read_after"].as_str().map(|marker| {
        let after = input.split(marker).nth(1).unwrap_or_default();
        let path = after.split_whitespace().next().unwrap_or_default();
        fs::read_to_string(path).unwrap_or_default()
    });
    let delay = Duration::from_millis(run["delay_ms"].as_u64().unwrap_or_default());
    let mut stdout = std::io::stdout();
    for line in run["lines"].as_array().unwrap_or(&empty) {
        thread::sleep(delay);
        let mut line = line
            .as_str()
            .map_or_else(|| line.to_string(), str::to_owned);
        if let Some(file) = &file {
            line = line.replace("{file}", &file.replace('"', "\\\"").replace('\n', "\\n"));
        }
        writeln!(stdout, "{line}").unwrap();
        stdout.flush().unwrap();
    }
    if let Some(message) = run["stderr"].as_str() {
        eprintln!("{message}");
    }
    if run["hang"].as_bool() == Some(true) {
        loop {
            thread::sleep(Duration::from_secs(1));
        }
    }
    let code = run["exit"].as_u64().unwrap_or_default();
    ExitCode::from(u8::try_from(code).unwrap_or(1))
}

/// The folder the program was copied into.
fn folder() -> PathBuf {
    env::current_exe().unwrap().parent().unwrap().to_path_buf()
}

/// Adds this run to `calls.jsonl`: its arguments, its input, its working folder and what
/// was in it, and its environment.
fn record(folder: &Path, arguments: &[String], input: &str) {
    let cwd = env::current_dir().unwrap();
    let entries: Vec<String> = fs::read_dir(&cwd)
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .map(|entry| entry.file_name().to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default();
    let environment: serde_json::Map<String, Value> = env::vars_os()
        .map(|(name, value)| {
            (
                name.to_string_lossy().into_owned(),
                Value::String(value.to_string_lossy().into_owned()),
            )
        })
        .collect();
    let line = json!({
        "program": env::current_exe().unwrap().file_stem().unwrap().to_string_lossy(),
        "arguments": arguments,
        "input": input,
        "cwd": cwd.to_string_lossy(),
        "cwd_entries": entries,
        "environment": environment,
    });
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(folder.join("calls.jsonl"))
        .unwrap();
    writeln!(file, "{line}").unwrap();
}
