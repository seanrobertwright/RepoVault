//! The program for the desktop app.

// Otherwise Windows opens a console next to the window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    repovault_desktop::run();
}
