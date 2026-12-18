//! What GitHub says about a saved repo, and starring and forking repos, with the user's
//! own token. GitHub's error statuses are passed on to the handlers, which answered each
//! one in their own way in the Next.js version.

use std::cmp::Ordering;

use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::{
    code::{GitHubJson, from_base64},
    github::{Address, Answer, AsUser, GitHubError},
};

/// Either what was asked for, or GitHub's error status, which the handler answers with.
pub type OrStatus<T> = Result<T, u16>;

/// A repo's README, from `GET /api/repos/{id}/readme`.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Readme {
    /// The text, or `null` when the repo has no README.
    pub content: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub html_url: Option<String>,
    /// Why there is no text.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// What `GET /api/repos/{id}/contents` answers: a folder's entries, folders first and
/// then by name, or GitHub's own description of a file.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(untagged)]
pub enum Contents {
    Folder(Folder),
    File(#[specta(type = GitHubJson)] Value),
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Folder {
    #[serde(rename = "type")]
    pub kind: FolderKind,
    pub items: Vec<FolderEntry>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum FolderKind {
    Directory,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct FolderEntry {
    pub name: String,
    pub path: String,
    #[serde(rename = "type")]
    pub kind: EntryKind,
    pub size: i32,
}

/// A submodule or a link counts as a file.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum EntryKind {
    Dir,
    File,
}

/// What GitHub says about a repo, from `GET /api/repos/{id}/github-info`. A field that
/// GitHub left out is `null`.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitHubInfo {
    #[specta(type = String)]
    pub full_name: Value,
    #[specta(type = Option<String>)]
    pub description: Value,
    #[specta(type = Option<String>)]
    pub homepage: Value,
    #[specta(type = Option<String>)]
    pub language: Value,
    #[specta(type = i32)]
    pub stargazers_count: Value,
    #[specta(type = i32)]
    pub forks_count: Value,
    #[specta(type = i32)]
    pub watchers_count: Value,
    #[specta(type = i32)]
    pub open_issues_count: Value,
    #[specta(type = String)]
    pub default_branch: Value,
    pub license: Option<License>,
    #[specta(type = Vec<String>)]
    pub topics: Value,
    #[specta(type = String)]
    pub created_at: Value,
    #[specta(type = String)]
    pub updated_at: Value,
    #[specta(type = Option<String>)]
    pub pushed_at: Value,
    #[specta(type = i32)]
    pub size: Value,
    #[specta(type = bool)]
    pub is_archived: Value,
    #[specta(type = bool)]
    pub is_fork: Value,
    #[specta(type = Option<String>)]
    pub parent_full_name: Value,
    #[specta(type = bool)]
    pub is_template: Value,
    #[specta(type = bool)]
    pub has_wiki: Value,
    #[specta(type = bool)]
    pub has_pages: Value,
    #[specta(type = String)]
    pub html_url: Value,
    #[specta(type = String)]
    pub clone_url: Value,
    #[specta(type = String)]
    pub ssh_url: Value,
    #[specta(type = i32)]
    pub network_count: Value,
    #[specta(type = i32)]
    pub subscribers_count: Value,
    pub owner: GitHubOwner,
    /// What the user may do in the repo. Left out when GitHub didn't say.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub permissions: Option<Permissions>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct License {
    #[specta(type = String)]
    pub name: Value,
    #[specta(type = Option<String>)]
    pub spdx_id: Value,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitHubOwner {
    #[specta(type = String)]
    pub login: Value,
    #[specta(type = String)]
    pub avatar_url: Value,
    #[specta(type = String)]
    pub html_url: Value,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Permissions {
    #[specta(type = bool)]
    pub admin: Value,
    #[specta(type = bool)]
    pub push: Value,
    #[specta(type = bool)]
    pub pull: Value,
}

/// What `PUT` and `DELETE /api/github/star` and `POST /api/github/fork` take.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoByFullName {
    /// `owner/name`.
    #[specta(type = String)]
    pub full_name: Option<Value>,
}

/// A saved repo's image, from `GET /api/repos/{id}/thumbnail`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Thumbnail {
    /// `null` when its README has no image.
    pub url: Option<String>,
}

/// Whether the user starred a repo, from `GET`, `PUT` and `DELETE /api/github/star`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct StarState {
    pub starred: bool,
}

/// Why starring, unstarring or forking failed, from `PUT` and `DELETE /api/github/star`
/// and `POST /api/github/fork`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChangeFailure {
    pub error: String,
    /// For GitHub's rate limit: when it ends, in seconds since 1970, if GitHub said.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<i32>)]
    pub rate_limit_reset: Option<i64>,
    /// GitHub refused the fork: signing in with GitHub again may give the permission.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reauth: Option<bool>,
}

/// What starring, unstarring or forking ran into, other than success.
#[derive(Debug, PartialEq, Eq)]
pub enum ChangeRefused {
    /// GitHub's primary rate limit, with its reset in seconds since 1970 if it said.
    RateLimited(Option<i64>),
    /// Any other status that isn't success.
    Status(u16),
}

/// A fork, from `POST /api/github/fork`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Fork {
    #[specta(type = String)]
    pub full_name: Value,
    #[specta(type = String)]
    pub html_url: Value,
}

/// Whether JavaScript counts the value as true.
fn truthy(value: Option<&Value>) -> bool {
    match value {
        None | Some(Value::Null) => false,
        Some(Value::Bool(value)) => *value,
        Some(Value::Number(number)) => number.as_f64().is_some_and(|n| n != 0.0 && !n.is_nan()),
        Some(Value::String(text)) => !text.is_empty(),
        Some(_) => true,
    }
}

/// A field of GitHub's answer, or `null` when it left it out.
fn field(data: &Value, name: &str) -> Value {
    data.get(name).cloned().unwrap_or(Value::Null)
}

/// A repo's address on GitHub from `owner/name` as the user gave it. Each part between
/// slashes is one part of the path, as when the Next.js handler put the text in the
/// address.
fn full_name_parts(full_name: &str) -> Vec<&str> {
    full_name.split('/').collect()
}

/// The order of JavaScript's `localeCompare` for file names: letters in any case
/// together, and a lowercase letter before its capital.
fn by_name(a: &str, b: &str) -> Ordering {
    a.to_lowercase()
        .cmp(&b.to_lowercase())
        .then_with(|| b.cmp(a))
}

/// The address of the first image in a README: a Markdown image, or else an HTML one.
/// A relative address is read from the default branch.
pub fn first_image(readme: &str, owner: &str, repo: &str) -> Option<String> {
    let markdown = markdown_image(readme).map(|found| {
        found
            .split_whitespace()
            .next()
            .unwrap_or_default()
            .to_owned()
    });
    let image = match markdown {
        Some(image) => image,
        None => html_image(readme)?.trim().to_owned(),
    };
    if image.is_empty() {
        return None;
    }
    if image.starts_with("http://") || image.starts_with("https://") {
        return Some(image);
    }
    let path = image
        .strip_prefix("./")
        .or_else(|| image.strip_prefix('/'))
        .unwrap_or(&image);
    Some(format!(
        "https://raw.githubusercontent.com/{owner}/{repo}/HEAD/{path}"
    ))
}

/// What the regular expression `!\[[\s\S]*?\]\((.*?)\)` finds first.
fn markdown_image(text: &str) -> Option<&str> {
    for (start, _) in text.match_indices("![") {
        let rest = &text[start + 2..];
        for (close, _) in rest.match_indices("](") {
            let target = &rest[close + 2..];
            let line = target.split('\n').next().unwrap_or_default();
            if let Some(end) = line.find(')') {
                return Some(&line[..end]);
            }
        }
    }
    None
}

/// What the regular expression `<img[^>]+src=["']([^"']+)["']` finds first, in any case.
fn html_image(text: &str) -> Option<&str> {
    let lower = text.to_ascii_lowercase();
    for (start, _) in lower.match_indices("<img") {
        let tag_end = lower[start + 4..]
            .find('>')
            .map_or(lower.len(), |end| start + 4 + end);
        // `[^>]+` needs at least one character before `src=`.
        let inside = &lower[start + 4..tag_end];
        // `[^>]+` is greedy, so the last `src=` in the tag wins.
        for (at, _) in inside.rmatch_indices("src=") {
            if at == 0 {
                continue;
            }
            let value_start = start + 4 + at + 4;
            let Some(quote) = text[value_start..].chars().next() else {
                continue;
            };
            if quote != '"' && quote != '\'' {
                continue;
            }
            let value = &text[value_start + 1..];
            let end = value.find(['"', '\'']).unwrap_or(0);
            if end > 0 {
                return Some(&value[..end]);
            }
        }
    }
    None
}

impl AsUser<'_> {
    /// A repo's README as text.
    pub async fn readme(&self, owner: &str, repo: &str) -> Result<OrStatus<Readme>, GitHubError> {
        let answer = self
            .ask_or_404(&Address::new(&["repos", owner, repo, "readme"]))
            .await?;
        match answer {
            Err(404) => Ok(Ok(Readme {
                content: None,
                message: Some("No README found".to_owned()),
                ..Readme::default()
            })),
            Err(status) => Ok(Err(status)),
            Ok(answer) => {
                let data: Value = answer.json()?;
                let text = |name: &str| data.get(name).and_then(Value::as_str).map(str::to_owned);
                let content = match (text("content"), text("encoding").as_deref()) {
                    (Some(content), Some("base64")) => from_base64(&content).unwrap_or_default(),
                    _ => String::new(),
                };
                Ok(Ok(Readme {
                    content: Some(content),
                    name: text("name"),
                    path: text("path"),
                    html_url: text("html_url"),
                    message: None,
                }))
            }
        }
    }

    /// The image that shows a repo: the first one in its README. `None` when it has no
    /// README or no image in it.
    pub async fn readme_image(
        &self,
        owner: &str,
        repo: &str,
    ) -> Result<Option<String>, GitHubError> {
        match self.readme(owner, repo).await? {
            Ok(Readme {
                content: Some(text),
                ..
            }) => Ok(first_image(&text, owner, repo)),
            Ok(_) => Ok(None),
            Err(status) => Err(GitHubError::Failed(format!(
                "GitHub answered {status} for the README"
            ))),
        }
    }

    /// A folder's entries or a file in a repo. `path` is the parts of the path, and
    /// empty for the top folder.
    pub async fn saved_repo_contents(
        &self,
        owner: &str,
        repo: &str,
        path: &[&str],
        git_ref: Option<&str>,
    ) -> Result<OrStatus<Contents>, GitHubError> {
        let mut address = Address::new(&["repos", owner, repo, "contents"]);
        if path.is_empty() {
            address = address.ending_in_slash();
        }
        for part in path {
            address = address.and(part);
        }
        let answer = match self.ask_or_404(&address.with_some("ref", git_ref)).await? {
            Ok(answer) => answer,
            Err(status) => return Ok(Err(status)),
        };
        let data: Value = answer.json()?;
        let Value::Array(entries) = data else {
            return Ok(Ok(Contents::File(data)));
        };
        let mut items: Vec<FolderEntry> = entries
            .iter()
            .map(|entry| {
                let text = |name: &str| {
                    entry
                        .get(name)
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_owned()
                };
                FolderEntry {
                    kind: if text("type") == "dir" {
                        EntryKind::Dir
                    } else {
                        EntryKind::File
                    },
                    name: text("name"),
                    path: text("path"),
                    size: entry
                        .get("size")
                        .and_then(Value::as_i64)
                        .and_then(|size| i32::try_from(size).ok())
                        .unwrap_or(0),
                }
            })
            .collect();
        // Folders first.
        items.sort_by(|a, b| a.kind.cmp(&b.kind).then_with(|| by_name(&a.name, &b.name)));
        Ok(Ok(Contents::Folder(Folder {
            kind: FolderKind::Directory,
            items,
        })))
    }

    /// What GitHub says about a repo.
    pub async fn github_info(
        &self,
        owner: &str,
        repo: &str,
    ) -> Result<OrStatus<GitHubInfo>, GitHubError> {
        let answer = match self
            .ask_or_404(&Address::new(&["repos", owner, repo]))
            .await?
        {
            Ok(answer) => answer,
            Err(status) => return Ok(Err(status)),
        };
        let data: Value = answer.json()?;
        let license = data.get("license").filter(|license| truthy(Some(license)));
        let permissions = data
            .get("permissions")
            .filter(|permissions| truthy(Some(permissions)));
        let owner = data.get("owner").cloned().unwrap_or(Value::Null);
        let parent_name = data
            .get("parent")
            .and_then(|parent| parent.get("full_name"));
        Ok(Ok(GitHubInfo {
            full_name: field(&data, "full_name"),
            description: field(&data, "description"),
            homepage: field(&data, "homepage"),
            language: field(&data, "language"),
            stargazers_count: field(&data, "stargazers_count"),
            forks_count: field(&data, "forks_count"),
            watchers_count: field(&data, "watchers_count"),
            open_issues_count: field(&data, "open_issues_count"),
            default_branch: field(&data, "default_branch"),
            license: license.map(|license| License {
                name: field(license, "name"),
                spdx_id: field(license, "spdx_id"),
            }),
            topics: data
                .get("topics")
                .filter(|topics| truthy(Some(topics)))
                .cloned()
                .unwrap_or_else(|| Value::Array(Vec::new())),
            created_at: field(&data, "created_at"),
            updated_at: field(&data, "updated_at"),
            pushed_at: field(&data, "pushed_at"),
            size: field(&data, "size"),
            is_archived: field(&data, "archived"),
            is_fork: field(&data, "fork"),
            parent_full_name: parent_name
                .filter(|name| truthy(Some(name)))
                .cloned()
                .unwrap_or(Value::Null),
            is_template: field(&data, "is_template"),
            has_wiki: field(&data, "has_wiki"),
            has_pages: field(&data, "has_pages"),
            html_url: field(&data, "html_url"),
            clone_url: field(&data, "clone_url"),
            ssh_url: field(&data, "ssh_url"),
            network_count: field(&data, "network_count"),
            subscribers_count: field(&data, "subscribers_count"),
            owner: GitHubOwner {
                login: field(&owner, "login"),
                avatar_url: field(&owner, "avatar_url"),
                html_url: field(&owner, "html_url"),
            },
            permissions: permissions.map(|permissions| Permissions {
                admin: field(permissions, "admin"),
                push: field(permissions, "push"),
                pull: field(permissions, "pull"),
            }),
        }))
    }

    /// Whether the user starred the repo `full_name`. Any answer but GitHub's `204`
    /// counts as not starred.
    pub async fn starred(&self, full_name: &str) -> Result<bool, GitHubError> {
        let address =
            Address::new(&[&["user", "starred"][..], &full_name_parts(full_name)].concat());
        Ok(matches!(self.ask_or_404(&address).await?, Ok(answer) if answer.status == 204))
    }

    /// Stars the repo `full_name` for the user, or unstars it.
    pub async fn set_star(
        &self,
        full_name: &str,
        starred: bool,
    ) -> Result<Result<(), ChangeRefused>, GitHubError> {
        let address =
            Address::new(&[&["user", "starred"][..], &full_name_parts(full_name)].concat());
        let method = if starred { Method::PUT } else { Method::DELETE };
        let answer = match self.change(method, &address).await? {
            Ok(answer) => answer,
            Err(refused) => return Ok(Err(refused)),
        };
        Ok(if answer.status == 204 {
            Ok(())
        } else {
            Err(ChangeRefused::Status(answer.status))
        })
    }

    /// Forks the repo `full_name` to the user's account.
    pub async fn fork(&self, full_name: &str) -> Result<Result<Fork, ChangeRefused>, GitHubError> {
        let address =
            Address::new(&[&["repos"][..], &full_name_parts(full_name), &["forks"]].concat());
        let answer = match self.change(Method::POST, &address).await? {
            Ok(answer) => answer,
            Err(refused) => return Ok(Err(refused)),
        };
        if !matches!(answer.status, 200..=202) {
            return Ok(Err(ChangeRefused::Status(answer.status)));
        }
        let data: Value = answer.json()?;
        Ok(Ok(Fork {
            full_name: field(&data, "full_name"),
            html_url: field(&data, "html_url"),
        }))
    }

    /// Whether GitHub shows the user the repo with this GitHub ID, such as a private one.
    /// An answer that isn't success counts as no.
    pub async fn sees_repository(&self, github_id: i32) -> Result<bool, GitHubError> {
        let address = Address::new(&["repositories", &github_id.to_string()]);
        match self.ask(Method::GET, &address).await {
            Ok(answer) => Ok((200..300).contains(&answer.status)),
            Err(GitHubError::Failed(failure)) => {
                tracing::warn!(%failure, "GitHub couldn't say whether the user sees a repo");
                Ok(false)
            }
            Err(failure) => Err(failure),
        }
    }

    /// A `GET` that answers its status unless it is success. An address that would
    /// leave its path is `404`, as GitHub answers for an address it doesn't have.
    async fn ask_or_404(&self, address: &Address) -> Result<OrStatus<Answer>, GitHubError> {
        match self.ask(Method::GET, address).await {
            Ok(answer) if (200..300).contains(&answer.status) => Ok(Ok(answer)),
            Ok(answer) => Ok(Err(answer.status)),
            Err(failure) if failure.refusal(404).is_some() => Ok(Err(404)),
            Err(failure) => Err(failure),
        }
    }

    /// A change that answers GitHub's primary rate limit apart from other refusals.
    async fn change(
        &self,
        method: Method,
        address: &Address,
    ) -> Result<Result<Answer, ChangeRefused>, GitHubError> {
        let answer = match self.ask(method, address).await {
            Ok(answer) => answer,
            Err(failure) if failure.refusal(404).is_some() => {
                return Ok(Err(ChangeRefused::Status(404)));
            }
            Err(failure) => return Err(failure),
        };
        let refusal = answer.as_refusal();
        if answer.status == 403 && refusal.is_used_up() {
            return Ok(Err(ChangeRefused::RateLimited(refusal.reset())));
        }
        Ok(Ok(answer))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_first_markdown_image_and_reads_a_relative_one_from_the_default_branch() {
        let readme = "# A\n\n![logo](./docs/logo.png \"Logo\")\n![other](https://x.example/o.png)";
        assert_eq!(
            first_image(readme, "acme", "alpha").as_deref(),
            Some("https://raw.githubusercontent.com/acme/alpha/HEAD/docs/logo.png")
        );
    }

    #[test]
    fn prefers_a_markdown_image_to_an_html_one_and_keeps_an_absolute_address() {
        let readme = "<img src=\"https://x.example/html.png\">\n![md](https://x.example/md.png)";
        assert_eq!(
            first_image(readme, "acme", "alpha").as_deref(),
            Some("https://x.example/md.png")
        );
    }

    #[test]
    fn finds_an_html_image_in_any_case_with_either_quote() {
        assert_eq!(
            first_image("<P><IMG alt='x' SRC='/img/a.png'></P>", "acme", "alpha").as_deref(),
            Some("https://raw.githubusercontent.com/acme/alpha/HEAD/img/a.png")
        );
        assert_eq!(first_image("<img src=a.png>", "acme", "alpha"), None);
    }

    #[test]
    fn needs_the_closing_bracket_of_a_markdown_image_on_its_line() {
        assert_eq!(first_image("![a](b\n)", "acme", "alpha"), None);
        assert_eq!(first_image("no images", "acme", "alpha"), None);
    }

    #[test]
    fn orders_names_as_locale_compare_does() {
        let mut names = vec!["src", "Docs", "build.rs", "README.md", "a", "A"];
        names.sort_by(|a, b| by_name(a, b));
        assert_eq!(names, ["a", "A", "build.rs", "Docs", "README.md", "src"]);
    }
}
