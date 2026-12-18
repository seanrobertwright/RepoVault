//! What the TypeScript scanners relied on JavaScript for: regular expressions matched as
//! JavaScript matches them, and values read as JavaScript reads them.

use regex::Regex;
use serde_json::Value;

/// White space as JavaScript's `\s` has it.
pub(super) const SPACE: &str = r"[\t\n\x0B\x0C\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]";
/// Any character but a line end, as JavaScript's `.` has it.
const NOT_LINE_END: &str = r"[^\n\r\x{2028}\x{2029}]";

/// A JavaScript regular expression, without the `u` flag, as a Rust one. `\s`, `\b`, `\w`,
/// `\d` and `.` keep their JavaScript meaning, which for `\b`, `\w` and `\d` is ASCII only.
/// With `ignore_case`, an ASCII letter matches only itself in either case, as in
/// JavaScript, and not the Kelvin sign or the long s that Unicode folds into `k` and `s`.
pub(super) fn js(pattern: &str, ignore_case: bool) -> Regex {
    let mut rust = String::new();
    let mut in_class = false;
    let mut chars = pattern.chars();
    while let Some(c) = chars.next() {
        match c {
            '\\' => {
                let escaped = chars.next().expect("a pattern doesn't end with \\");
                match (escaped, in_class) {
                    ('s', _) => rust.push_str(SPACE),
                    ('b', false) => rust.push_str(r"(?-u:\b)"),
                    ('w', false) => rust.push_str("[0-9A-Za-z_]"),
                    ('w', true) => rust.push_str("0-9A-Za-z_"),
                    ('d', false) => rust.push_str("[0-9]"),
                    ('d', true) => rust.push_str("0-9"),
                    (other, _) => {
                        rust.push('\\');
                        rust.push(other);
                    }
                }
            }
            '[' if !in_class => {
                in_class = true;
                rust.push('[');
            }
            ']' if in_class => {
                in_class = false;
                rust.push(']');
            }
            '.' if !in_class => rust.push_str(NOT_LINE_END),
            letter if ignore_case && letter.is_ascii_alphabetic() => {
                assert!(
                    !in_class,
                    "a class with letters can't ignore case: {pattern}"
                );
                rust.push('[');
                rust.push(letter.to_ascii_lowercase());
                rust.push(letter.to_ascii_uppercase());
                rust.push(']');
            }
            other => rust.push(other),
        }
    }
    Regex::new(&rust).unwrap_or_else(|error| panic!("{pattern} is valid: {error}"))
}

/// The number, from 1, of the line that byte `index` of `content` is on.
pub(super) fn line_number(content: &str, index: usize) -> usize {
    content[..index].matches('\n').count() + 1
}

/// The line and the ones either side of it, each with its number.
pub(super) fn code_snippet(content: &str, line: usize) -> String {
    let lines: Vec<&str> = content.split('\n').collect();
    let start = line.saturating_sub(2);
    let end = lines.len().min(line + 1);
    lines[start..end]
        .iter()
        .enumerate()
        .map(|(index, text)| format!("{} │ {text}", start + index + 1))
        .collect::<Vec<_>>()
        .join("\n")
}

/// `text` without the white space and line ends at either end, as JavaScript's `trim`.
pub(super) fn trim(text: &str) -> &str {
    let space = |c: char| {
        matches!(
            c,
            '\t' | '\n' | '\x0B' | '\x0C' | '\r' | ' ' | '\u{A0}' | '\u{1680}' | '\u{2000}'
                ..='\u{200A}'
                    | '\u{2028}'
                    | '\u{2029}'
                    | '\u{202F}'
                    | '\u{205F}'
                    | '\u{3000}'
                    | '\u{FEFF}'
        )
    };
    text.trim_matches(space)
}

/// Whether JavaScript counts the value as true.
pub(super) fn is_truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(value) => *value,
        Value::Number(number) => number.as_f64().is_some_and(|number| number != 0.0),
        Value::String(text) => !text.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

/// The value as JavaScript's `String` writes it.
pub(super) fn as_javascript_text(value: &Value) -> String {
    match value {
        Value::Null => "null".to_owned(),
        Value::Bool(value) => value.to_string(),
        Value::Number(number) => match number.as_f64() {
            Some(float) if number.is_f64() && float.fract() == 0.0 && float.abs() < 1e21 => {
                format!("{float:.0}")
            }
            _ => number.to_string(),
        },
        Value::String(text) => text.clone(),
        Value::Array(items) => items
            .iter()
            .map(|item| match item {
                Value::Null => String::new(),
                item => as_javascript_text(item),
            })
            .collect::<Vec<_>>()
            .join(","),
        Value::Object(_) => "[object Object]".to_owned(),
    }
}

/// The value as JavaScript's `value || fallback` gives it for text: its text when JavaScript
/// counts it as true.
pub(super) fn text_or(value: Option<&Value>, fallback: &str) -> String {
    value
        .filter(|value| is_truthy(value))
        .map_or_else(|| fallback.to_owned(), as_javascript_text)
}

/// The first `length` UTF-16 units of `text`, as JavaScript's `substring` cuts it.
pub(super) fn utf16_prefix(text: &str, length: usize) -> String {
    let units: Vec<u16> = text.encode_utf16().take(length).collect();
    String::from_utf16_lossy(&units)
}
