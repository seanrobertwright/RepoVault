//! Finding a program: at the path in settings, then on `PATH`, then in the folders its
//! installers use.

use std::{
    ffi::{OsStr, OsString},
    path::{Path, PathBuf},
};

use super::CliProgram;

/// The program's file name on this system. On Windows only an `.exe` counts: a `.cmd` or
/// `.ps1` needs a shell, and programs are never started through one.
fn file_name(program: CliProgram) -> String {
    if cfg!(windows) {
        format!("{}.exe", program.name())
    } else {
        program.name().to_owned()
    }
}

/// Whether the path is a file the server may start.
fn runnable(path: &Path) -> bool {
    let is_file = path.is_file();
    if cfg!(windows) {
        is_file
            && path
                .extension()
                .is_some_and(|extension| extension.eq_ignore_ascii_case("exe"))
    } else {
        is_file
    }
}

/// Where the program is: `configured`, else the first folder of `path_variable` that has
/// it, else the first of `known_folders` that has it.
pub(super) fn locate(
    program: CliProgram,
    configured: Option<&Path>,
    path_variable: Option<&OsStr>,
    known_folders: &[PathBuf],
) -> Option<PathBuf> {
    if let Some(configured) = configured.filter(|path| runnable(path)) {
        return Some(configured.to_path_buf());
    }
    let name = file_name(program);
    path_variable
        .map(std::env::split_paths)
        .into_iter()
        .flatten()
        .chain(known_folders.iter().cloned())
        .map(|folder| folder.join(&name))
        .find(|candidate| runnable(candidate))
}

/// The folders that the programs' own installers put them in, below the home and
/// application data folders that `variable` gives.
pub(super) fn known_folders(variable: &dyn Fn(&str) -> Option<OsString>) -> Vec<PathBuf> {
    let under = |name: &str, parts: &[&str]| {
        variable(name).map(|base| {
            parts
                .iter()
                .fold(PathBuf::from(base), |path, part| path.join(part))
        })
    };
    let folders: Vec<Option<PathBuf>> = if cfg!(windows) {
        vec![
            // `claude`'s native installer.
            under("USERPROFILE", &[".local", "bin"]),
            // `codex`'s installer.
            under("LOCALAPPDATA", &["Programs", "OpenAI", "Codex", "bin"]),
            // `codex` from npm, which keeps its own program here.
            under(
                "APPDATA",
                &[
                    "npm",
                    "node_modules",
                    "@openai",
                    "codex",
                    "vendor",
                    "x86_64-pc-windows-msvc",
                    "codex",
                ],
            ),
            // Antigravity's installer.
            under("LOCALAPPDATA", &["agy", "bin"]),
            // `gh`'s installer, and WinGet.
            under("ProgramFiles", &["GitHub CLI"]),
            under("LOCALAPPDATA", &["Microsoft", "WinGet", "Links"]),
        ]
    } else {
        vec![
            under("HOME", &[".local", "bin"]),
            under("HOME", &[".claude", "local"]),
            under("HOME", &[".npm-global", "bin"]),
            Some(PathBuf::from("/usr/local/bin")),
            Some(PathBuf::from("/opt/homebrew/bin")),
            Some(PathBuf::from("/usr/bin")),
        ]
    };
    folders.into_iter().flatten().collect()
}
