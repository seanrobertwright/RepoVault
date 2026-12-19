//! The program for the desktop app.

// Otherwise Windows opens a console next to the window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() -> std::process::ExitCode {
    // `agy` starts this program as RepoVault's MCP bridge and as its session hook. Those
    // runs never open a window, and come before the check for a second instance.
    let arguments: Vec<std::ffi::OsString> = std::env::args_os().collect();
    if let Some(code) = repovault_core::run_agy_helper(&arguments) {
        return code;
    }
    repovault_desktop::run();
    std::process::ExitCode::SUCCESS
}
