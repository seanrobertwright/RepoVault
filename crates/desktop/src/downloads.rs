use std::{
    fs::{self, File},
    io::{self, ErrorKind},
    path::PathBuf,
    sync::{Mutex, PoisonError},
};

use percent_encoding::percent_decode_str;
use tauri::Url;

/// The folder that files are saved in.
pub struct Downloads {
    folder: PathBuf,
    /// What WebView2 is still saving, and where.
    running: Mutex<Vec<(Url, PathBuf)>>,
}

impl Downloads {
    pub fn new(folder: PathBuf) -> Self {
        Self {
            folder,
            running: Mutex::default(),
        }
    }

    /// Returns the file that WebView2 should save a download in.
    pub fn start(&self, url: &Url, name: &str) -> io::Result<PathBuf> {
        let (_, path) = self.reserve(name)?;
        let mut running = self.running.lock().unwrap_or_else(PoisonError::into_inner);
        running.push((url.clone(), path.clone()));
        Ok(path)
    }

    /// Removes the file of a download that failed. Returns whether a download that was
    /// started has failed.
    pub fn finish(&self, url: &Url, succeeded: bool) -> bool {
        let mut running = self.running.lock().unwrap_or_else(PoisonError::into_inner);
        let Some(index) = running.iter().position(|(started, _)| started == url) else {
            return false;
        };
        let (_, path) = running.swap_remove(index);
        if !succeeded && let Err(error) = fs::remove_file(path) {
            tracing::warn!(%error, "The file of a failed download is still there");
        }
        !succeeded
    }

    /// Makes an empty file with this name. If there is one already, the new one gets a
    /// number after its name, as in a browser.
    pub fn reserve(&self, name: &str) -> io::Result<(File, PathBuf)> {
        let name = valid_name(name);
        let (stem, extension) = match name.rsplit_once('.') {
            Some((stem, extension)) if !stem.is_empty() => (stem, format!(".{extension}")),
            _ => (name.as_str(), String::new()),
        };
        let mut path = self.folder.join(&name);
        for number in 1.. {
            match File::create_new(&path) {
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                    path = self.folder.join(format!("{stem} ({number}){extension}"));
                }
                file => return file.map(|file| (file, path)),
            }
        }
        unreachable!("some number is free")
    }
}

/// Keeps only the last part of a path, without what Windows doesn't accept in a name.
fn valid_name(name: &str) -> String {
    let name = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let name = name.replace(
        |character: char| character.is_control() || r#"<>:"|?*"#.contains(character),
        "_",
    );
    let name = name.trim_start().trim_end_matches(['.', ' ']);
    if name.is_empty() {
        return "download".to_owned();
    }
    if is_device(name) {
        return format!("_{name}");
    }
    name.to_owned()
}

/// Windows opens a device instead of a file for these names, whatever comes after a dot.
fn is_device(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or_default().trim_end();
    let stem = stem.to_ascii_uppercase();
    let numbered = |prefix| {
        let number = stem.strip_prefix(prefix);
        number.is_some_and(|rest| rest.chars().count() == 1 && "0123456789¹²³".contains(rest))
    };
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") || numbered("COM") || numbered("LPT")
}

/// The file name in a `Content-Disposition` header.
pub fn name_in(disposition: &str) -> Option<String> {
    let parameters = parameters(disposition);
    let find = |wanted: &str| {
        let mut matching = parameters.iter().filter(|(name, _)| name == wanted);
        matching.next().map(|(_, value)| value.as_str())
    };
    // The second form, which can hold any character, wins.
    let encoded = find("filename*").and_then(|value| {
        let (charset, rest) = value.split_once('\'')?;
        let (_language, name) = rest.split_once('\'')?;
        let name = percent_decode_str(name).decode_utf8().ok()?;
        charset
            .eq_ignore_ascii_case("utf-8")
            .then(|| name.into_owned())
    });
    encoded.or_else(|| find("filename").map(str::to_owned))
}

/// Splits a header at each `;` outside quotes. The names are in lower case.
fn parameters(header: &str) -> Vec<(String, String)> {
    let mut parts = vec![String::new()];
    let mut quoted = false;
    let mut characters = header.chars();
    while let Some(character) = characters.next() {
        let part = parts.last_mut().expect("there is always a part");
        match character {
            '"' => quoted = !quoted,
            '\\' if quoted => part.extend(characters.next()),
            ';' if !quoted => parts.push(String::new()),
            _ => part.push(character),
        }
    }
    parts
        .iter()
        .filter_map(|part| part.split_once('='))
        .map(|(name, value)| (name.trim().to_ascii_lowercase(), value.trim().to_owned()))
        .collect()
}
