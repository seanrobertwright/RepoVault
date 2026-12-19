//! The program that runs RepoVault's side of `agy` in the tests: the MCP bridge and the
//! hook. The desktop app runs the same code, from its own program.

use std::process::ExitCode;

fn main() -> ExitCode {
    let arguments: Vec<std::ffi::OsString> = std::env::args_os().collect();
    repovault_core::run_agy_helper(&arguments).unwrap_or(ExitCode::from(2))
}
