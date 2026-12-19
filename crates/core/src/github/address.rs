//! Addresses of GitHub's REST API, built from parts that may come from a user.

use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};

/// The origin of GitHub's REST API.
pub(crate) const API: &str = "https://api.github.com";

/// Everything but the characters RFC 3986 leaves unreserved, as Octokit encodes a path
/// parameter or a query value. A `/` inside a part stays inside it.
const PART: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'.')
    .remove(b'_')
    .remove(b'~');

/// An address of GitHub's REST API, such as `/repos/{owner}/{repo}/branches?per_page=100`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Address {
    path: String,
    query: Vec<(String, String)>,
    /// A part was `.` or `..`, which would lead to another address of GitHub's.
    leaves_path: bool,
}

impl Address {
    /// `parts` are joined with `/`, each one encoded, so that a `/` or `?` in a name
    /// can't change which address is asked for.
    pub fn new<S: AsRef<str>>(parts: &[S]) -> Self {
        let mut path = String::new();
        let mut leaves_path = false;
        for part in parts {
            let part = part.as_ref();
            leaves_path |= part == "." || part == "..";
            path.push('/');
            path.extend(utf8_percent_encode(part, PART));
        }
        Self {
            path,
            query: Vec::new(),
            leaves_path,
        }
    }

    /// Adds one more part to the path. An empty one adds nothing, as with Octokit.
    pub fn and(mut self, part: &str) -> Self {
        if part.is_empty() {
            return self;
        }
        let next = Self::new(&[part]);
        self.path.push_str(&next.path);
        self.leaves_path |= next.leaves_path;
        self
    }

    /// Adds the part that compares `base` with the branch `head` of `owner`'s fork, as in
    /// `/compare/{base}...{owner}:{head}`. Each name is encoded, and the `...` and `:`
    /// between them are kept.
    pub fn and_comparison(mut self, base: &str, owner: &str, head: &str) -> Self {
        self.path.push('/');
        self.path.extend(utf8_percent_encode(base, PART));
        self.path.push_str("...");
        self.path.extend(utf8_percent_encode(owner, PART));
        self.path.push(':');
        self.path.extend(utf8_percent_encode(head, PART));
        self
    }

    /// Ends the path with `/`, as in `/repos/{owner}/{repo}/contents/` for the top folder.
    pub fn ending_in_slash(mut self) -> Self {
        self.path.push('/');
        self
    }

    /// Adds a query parameter.
    pub fn with(mut self, name: &str, value: impl ToString) -> Self {
        self.query.push((name.to_owned(), value.to_string()));
        self
    }

    /// Adds a query parameter when there is a value.
    pub fn with_some(self, name: &str, value: Option<&str>) -> Self {
        match value {
            Some(value) => self.with(name, value),
            None => self,
        }
    }

    /// Whether a part was `.` or `..`. GitHub's servers and HTTP clients read those as
    /// steps in the path, so such an address is never sent.
    pub(crate) fn leaves_path(&self) -> bool {
        self.leaves_path
    }

    /// The full address at GitHub.
    pub(crate) fn url(&self) -> String {
        let mut url = format!("{API}{}", self.path);
        for (index, (name, value)) in self.query.iter().enumerate() {
            url.push(if index == 0 { '?' } else { '&' });
            url.extend(utf8_percent_encode(name, PART));
            url.push('=');
            url.extend(utf8_percent_encode(value, PART));
        }
        url
    }
}
