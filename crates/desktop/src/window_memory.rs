use std::{
    fs,
    io::{self, ErrorKind, Write},
    path::Path,
};

use serde::{Deserialize, Serialize};
use tempfile::NamedTempFile;

/// In the data folder.
const FILE: &str = "window.json";

/// How much of the title bar has to be on a screen for the user to be able to drag the
/// window, in pixels.
const REACHABLE_WIDTH: i64 = 100;
const TITLE_BAR: i64 = 32;

/// The outside of a window, or the part of a screen that windows can use, in pixels.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub struct Bounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

impl Bounds {
    /// Returns where a window with these bounds opens: there if the user can reach it on one
    /// of the screens, and otherwise in the middle of the main screen.
    pub fn on_screen(self, main: Self, screens: &[Self]) -> Self {
        if screens.iter().any(|screen| self.can_be_reached_on(*screen)) {
            return self;
        }
        let width = self.width.min(main.width);
        let height = self.height.min(main.height);
        Self {
            x: main.x + ((main.width - width) / 2).cast_signed(),
            y: main.y + ((main.height - height) / 2).cast_signed(),
            width,
            height,
        }
    }

    fn can_be_reached_on(self, screen: Self) -> bool {
        let shared = |start: i32, length: i64, other: i32, other_length: u32| {
            let (start, other) = (i64::from(start), i64::from(other));
            (start + length).min(other + i64::from(other_length)) - start.max(other)
        };
        let width = shared(self.x, i64::from(self.width), screen.x, screen.width);
        let height = shared(self.y, TITLE_BAR, screen.y, screen.height);
        width >= REACHABLE_WIDTH && height >= TITLE_BAR / 2
    }
}

/// How the window was when it was last used.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub struct WindowMemory {
    /// Without maximising.
    pub bounds: Bounds,
    pub maximised: bool,
}

impl WindowMemory {
    /// Returns nothing when there is no file, or none that makes sense.
    pub fn read(data_dir: &Path) -> Option<Self> {
        let read = fs::read(data_dir.join(FILE));
        match read.and_then(|text| Ok(serde_json::from_slice(&text)?)) {
            Ok(memory) => Some(memory),
            Err(error) => {
                if error.kind() != ErrorKind::NotFound {
                    tracing::warn!(%error, "The last window can't be read from {FILE}");
                }
                None
            }
        }
    }

    pub fn write(&self, data_dir: &Path) -> io::Result<()> {
        // Replaces the file in one step, so that it's never half written.
        let mut file = NamedTempFile::new_in(data_dir)?;
        file.write_all(&serde_json::to_vec(self)?)?;
        file.persist(data_dir.join(FILE))?;
        Ok(())
    }
}
