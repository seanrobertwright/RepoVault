//! Where the window opens, given where it was and the screens there are now.

use std::fs;

use repovault_desktop::{Bounds, WindowMemory};

const MAIN: Bounds = bounds(0, 0, 1920, 1040);
const ON_THE_LEFT: Bounds = bounds(-2560, -200, 2560, 1400);

const fn bounds(x: i32, y: i32, width: u32, height: u32) -> Bounds {
    Bounds {
        x,
        y,
        width,
        height,
    }
}

#[test]
fn a_window_whose_title_bar_can_be_reached_opens_where_it_was() {
    for saved in [
        bounds(100, 80, 1280, 800),
        // Windows adds an invisible border, so a window at the edge starts outside.
        bounds(-8, 0, 1280, 800),
        bounds(-1200, 80, 1400, 800),
        bounds(1700, 900, 1280, 800),
        bounds(-2000, -150, 1280, 800),
    ] {
        assert_eq!(saved.on_screen(MAIN, &[MAIN, ON_THE_LEFT]), saved);
    }
}

#[test]
fn a_window_that_would_be_off_screen_opens_centred_on_the_main_screen() {
    let centred = bounds(320, 120, 1280, 800);
    for saved in [
        // Its screen was unplugged.
        bounds(-2000, -150, 1280, 800),
        bounds(1900, 80, 1280, 800),
        bounds(100, 1035, 1280, 800),
        // Only its title bar is out of reach, so it couldn't be moved.
        bounds(100, -400, 1280, 800),
        bounds(-32000, -32000, 1280, 800),
        bounds(i32::MAX, i32::MIN, 1280, 800),
    ] {
        assert_eq!(saved.on_screen(MAIN, &[MAIN]), centred, "{saved:?}");
    }
    // The main screen isn't always the one at 0, 0.
    let saved = bounds(5000, 5000, 1280, 800);
    assert_eq!(
        saved.on_screen(ON_THE_LEFT, &[MAIN, ON_THE_LEFT]),
        bounds(-1920, 100, 1280, 800)
    );
}

#[test]
fn a_window_larger_than_the_main_screen_is_made_to_fit_when_it_moves_there() {
    let saved = bounds(-2500, -150, 2500, 1300);
    assert_eq!(saved.on_screen(MAIN, &[MAIN]), MAIN);
}

#[test]
fn the_last_window_is_read_from_the_data_folder() {
    let folder = tempfile::tempdir().unwrap();
    assert_eq!(WindowMemory::read(folder.path()), None);

    for maximised in [true, false] {
        let memory = WindowMemory {
            bounds: bounds(-40, 80, 1280, 800),
            maximised,
        };
        memory.write(folder.path()).unwrap();
        assert_eq!(WindowMemory::read(folder.path()), Some(memory));
    }
}

#[test]
fn a_damaged_file_counts_as_none() {
    let folder = tempfile::tempdir().unwrap();
    for text in ["", "{", r#"{"bounds":{"x":1},"maximised":false}"#] {
        fs::write(folder.path().join("window.json"), text).unwrap();
        assert_eq!(WindowMemory::read(folder.path()), None, "{text}");
    }
}
