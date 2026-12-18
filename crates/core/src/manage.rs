//! Managing a repo on GitHub, as the user may with their own token: its settings,
//! collaborators and branch protection, creating a branch, saving and deleting a file,
//! and forking, syncing a fork and starring. Where an answer holds GitHub's own objects,
//! they are passed on as GitHub sent them.

use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;

use crate::{
    code::GitHubJson,
    github::{Address, AsUser, GitHubError},
};

fn repo(owner: &str, repo: &str) -> Address {
    Address::new(&["repos", owner, repo])
}

/// What `PATCH /api/github/repos/settings` takes: the repo, and the settings to change.
/// Each setting left out stays as it is. A field that isn't listed here is refused.
#[derive(Clone, Debug, Default, Deserialize, Serialize, Type)]
#[serde(deny_unknown_fields)]
pub struct RepoSettingsChange {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub owner: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub homepage: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub private: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub has_issues: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub has_projects: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub has_wiki: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default_branch: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub allow_squash_merge: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub allow_merge_commit: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub allow_rebase_merge: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delete_branch_on_merge: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub archived: Option<bool>,
}

impl RepoSettingsChange {
    /// The settings as GitHub takes them: without the repo's owner and name.
    pub fn settings(&self) -> Value {
        let settings = Self {
            owner: None,
            repo: None,
            ..self.clone()
        };
        serde_json::to_value(settings).expect("the settings are JSON")
    }
}

/// From `GET /api/github/repos/collaborators`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Collaborators {
    /// GitHub's collaborators, from every page.
    #[specta(type = GitHubJson)]
    pub items: Value,
}

/// What `PUT /api/github/repos/collaborators` takes. The permission is `push` when it's
/// left out or empty.
#[derive(Clone, Debug, Default, Deserialize, Serialize, Type)]
pub struct CollaboratorChange {
    pub owner: Option<String>,
    pub repo: Option<String>,
    pub username: Option<String>,
    pub permission: Option<String>,
}

/// From `PUT /api/github/repos/collaborators`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub struct CollaboratorAdded {
    pub success: bool,
    /// Whether GitHub invited the user, who must accept, rather than adding them at once.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub invited: Option<bool>,
}

/// From `GET /api/github/repos/branch-protection`.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct BranchProtection {
    pub protected: bool,
    /// GitHub's rules, when the branch is protected.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<GitHubJson>)]
    pub rules: Option<Value>,
}

/// What `POST /api/github/repos/branches` takes: a new branch at the commit `sha`.
#[derive(Clone, Debug, Default, Deserialize, Serialize, Type)]
pub struct NewBranch {
    pub owner: Option<String>,
    pub repo: Option<String>,
    pub branch: Option<String>,
    pub sha: Option<String>,
}

/// From `POST /api/github/repos/branches`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct CreatedBranch {
    /// The full name of the branch, such as `refs/heads/fix`.
    #[serde(rename = "ref")]
    pub git_ref: String,
    pub sha: String,
}

/// What `PUT /api/github/repos/contents` takes. `content` is the file's text in base64.
/// Without `sha`, the file must be new. Without `branch`, it goes on the default branch.
#[derive(Clone, Debug, Default, Deserialize, Serialize, Type)]
pub struct FileChange {
    pub owner: Option<String>,
    pub repo: Option<String>,
    pub path: Option<String>,
    pub content: Option<String>,
    pub message: Option<String>,
    /// The blob SHA of the version that the change replaces.
    pub sha: Option<String>,
    pub branch: Option<String>,
}

/// What `DELETE /api/github/repos/contents` takes, in its body.
#[derive(Clone, Debug, Default, Deserialize, Serialize, Type)]
pub struct FileDeletion {
    pub owner: Option<String>,
    pub repo: Option<String>,
    pub path: Option<String>,
    /// The blob SHA of the version to delete.
    pub sha: Option<String>,
    pub message: Option<String>,
    pub branch: Option<String>,
}

/// From `PUT /api/github/repos/contents`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct SavedFile {
    pub content: SavedFileContent,
    pub commit: FileCommit,
}

/// The file as GitHub saved it.
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize, Type)]
pub struct SavedFileContent {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    /// The new blob SHA, which the next change to the file names.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sha: Option<String>,
}

/// The commit that saved or deleted a file.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
pub struct FileCommit {
    pub sha: String,
    pub message: String,
}

/// From `DELETE /api/github/repos/contents`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct DeletedFile {
    pub commit: FileCommit,
}

/// What the fork and star handlers take: a repo as `owner/name`.
#[derive(Clone, Debug, Default, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitHubRepoName {
    pub full_name: Option<String>,
}

/// From `POST /api/github/fork`: the user's fork, which GitHub may still be making.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Fork {
    pub full_name: String,
    pub html_url: String,
}

/// What `POST /api/github/sync-fork` takes. Without `branch`, the fork's default branch
/// is synced.
#[derive(Clone, Debug, Default, Deserialize, Serialize, Type)]
pub struct ForkSync {
    pub owner: Option<String>,
    pub repo: Option<String>,
    pub branch: Option<String>,
}

/// From `POST /api/github/sync-fork`: GitHub's own words for what it did.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ForkSynced {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// `fast-forward`, `merge` or `none`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub merge_type: Option<String>,
}

/// From the star handlers: whether the user has starred the repo.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Starred {
    pub starred: bool,
}

impl AsUser<'_> {
    /// The repo as GitHub describes it, with its settings.
    pub async fn repo_settings(&self, owner: &str, name: &str) -> Result<Value, GitHubError> {
        self.get_json(&repo(owner, name)).await
    }

    /// Changes the repo's settings, and returns the repo as GitHub describes it after.
    pub async fn change_repo_settings(
        &self,
        owner: &str,
        name: &str,
        settings: &Value,
    ) -> Result<Value, GitHubError> {
        self.change(Method::PATCH, &repo(owner, name), Some(settings))
            .await?
            .json()
    }

    pub async fn delete_repo(&self, owner: &str, name: &str) -> Result<(), GitHubError> {
        self.change(Method::DELETE, &repo(owner, name), None::<&Value>)
            .await
            .map(drop)
    }

    /// Everyone who may work on the repo, from every page of GitHub's list.
    pub async fn collaborators(
        &self,
        owner: &str,
        name: &str,
    ) -> Result<Collaborators, GitHubError> {
        let address = repo(owner, name).and("collaborators").with("per_page", 100);
        let items = self.get_all_pages(&address).await?;
        Ok(Collaborators {
            items: Value::Array(items),
        })
    }

    /// Gives `username` the permission on the repo, or invites them with it.
    pub async fn add_collaborator(
        &self,
        owner: &str,
        name: &str,
        username: &str,
        permission: &str,
    ) -> Result<CollaboratorAdded, GitHubError> {
        let address = repo(owner, name).and("collaborators").and(username);
        let answer = self
            .change(
                Method::PUT,
                &address,
                Some(&json!({ "permission": permission })),
            )
            .await?;
        Ok(CollaboratorAdded {
            success: true,
            invited: match answer.status {
                201 => Some(true),
                204 => Some(false),
                _ => None,
            },
        })
    }

    pub async fn remove_collaborator(
        &self,
        owner: &str,
        name: &str,
        username: &str,
    ) -> Result<(), GitHubError> {
        let address = repo(owner, name).and("collaborators").and(username);
        self.change(Method::DELETE, &address, None::<&Value>)
            .await
            .map(drop)
    }

    /// The branch's protection rules. GitHub answers `404` for a branch without any.
    pub async fn branch_protection(
        &self,
        owner: &str,
        name: &str,
        branch: &str,
    ) -> Result<BranchProtection, GitHubError> {
        match self.get_json(&protection(owner, name, branch)).await {
            Ok(rules) => Ok(BranchProtection {
                protected: true,
                rules: Some(rules),
            }),
            Err(failure) if failure.refusal(404).is_some() => Ok(BranchProtection {
                protected: false,
                rules: None,
            }),
            Err(failure) => Err(failure),
        }
    }

    /// Sets the branch's protection to `rules`, as GitHub takes them, and returns the
    /// rules as GitHub describes them after.
    pub async fn protect_branch(
        &self,
        owner: &str,
        name: &str,
        branch: &str,
        rules: &Value,
    ) -> Result<Value, GitHubError> {
        self.change(Method::PUT, &protection(owner, name, branch), Some(rules))
            .await?
            .json()
    }

    pub async fn unprotect_branch(
        &self,
        owner: &str,
        name: &str,
        branch: &str,
    ) -> Result<(), GitHubError> {
        self.change(
            Method::DELETE,
            &protection(owner, name, branch),
            None::<&Value>,
        )
        .await
        .map(drop)
    }

    /// Creates `branch` at the commit `sha`.
    pub async fn create_branch(
        &self,
        owner: &str,
        name: &str,
        branch: &str,
        sha: &str,
    ) -> Result<CreatedBranch, GitHubError> {
        #[derive(Deserialize)]
        struct Reference {
            #[serde(rename = "ref")]
            git_ref: String,
            object: Target,
        }
        #[derive(Deserialize)]
        struct Target {
            sha: String,
        }
        let body = json!({ "ref": format!("refs/heads/{branch}"), "sha": sha });
        let created: Reference = self
            .change(
                Method::POST,
                &repo(owner, name).and("git").and("refs"),
                Some(&body),
            )
            .await?
            .json()?;
        Ok(CreatedBranch {
            git_ref: created.git_ref,
            sha: created.object.sha,
        })
    }

    /// Saves the file at `path` in one commit with `message`. `change` says what is
    /// optional: the SHA of the version it replaces, and the branch.
    pub async fn save_file(
        &self,
        owner: &str,
        name: &str,
        path: &str,
        change: FileWrite<'_>,
    ) -> Result<SavedFile, GitHubError> {
        #[derive(Deserialize)]
        struct Saved {
            content: Option<SavedFileContent>,
            commit: FileCommit,
        }
        let mut body = json!({ "message": change.message, "content": change.content });
        put_some(&mut body, "sha", change.sha);
        put_some(&mut body, "branch", change.branch);
        let saved: Saved = self
            .change(Method::PUT, &contents(owner, name, path), Some(&body))
            .await?
            .json()?;
        Ok(SavedFile {
            content: saved.content.unwrap_or_default(),
            commit: saved.commit,
        })
    }

    /// Deletes the file at `path` in one commit. `change` names the version it deletes,
    /// the commit message, and optionally the branch.
    pub async fn delete_file(
        &self,
        owner: &str,
        name: &str,
        path: &str,
        change: FileDelete<'_>,
    ) -> Result<DeletedFile, GitHubError> {
        #[derive(Deserialize)]
        struct Deleted {
            commit: FileCommit,
        }
        let mut body = json!({ "message": change.message, "sha": change.sha });
        put_some(&mut body, "branch", change.branch);
        let deleted: Deleted = self
            .change(Method::DELETE, &contents(owner, name, path), Some(&body))
            .await?
            .json()?;
        Ok(DeletedFile {
            commit: deleted.commit,
        })
    }

    /// Forks the repo to the user's account. GitHub makes the fork in the background.
    pub async fn fork(&self, owner: &str, name: &str) -> Result<Fork, GitHubError> {
        #[derive(Deserialize)]
        struct Forked {
            full_name: String,
            html_url: String,
        }
        let forked: Forked = self
            .change(
                Method::POST,
                &repo(owner, name).and("forks"),
                None::<&Value>,
            )
            .await?
            .json()?;
        Ok(Fork {
            full_name: forked.full_name,
            html_url: forked.html_url,
        })
    }

    /// Brings the fork's `branch`, or its default branch, up to date with its parent.
    pub async fn sync_fork(
        &self,
        owner: &str,
        name: &str,
        branch: Option<&str>,
    ) -> Result<ForkSynced, GitHubError> {
        #[derive(Deserialize)]
        struct Repo {
            default_branch: String,
        }
        #[derive(Deserialize)]
        struct Merged {
            message: Option<String>,
            merge_type: Option<String>,
        }
        let branch = match branch {
            Some(branch) => branch.to_owned(),
            None => {
                let fork: Repo = self.get_json(&repo(owner, name)).await?;
                fork.default_branch
            }
        };
        let address = repo(owner, name).and("merge-upstream");
        let merged: Merged = self
            .change(Method::POST, &address, Some(&json!({ "branch": branch })))
            .await?
            .json()?;
        Ok(ForkSynced {
            message: merged.message,
            merge_type: merged.merge_type,
        })
    }

    /// Whether the user has starred the repo. GitHub answers `404` when they haven't, and
    /// any refusal counts as not starred.
    pub async fn is_starred(&self, owner: &str, name: &str) -> Result<bool, GitHubError> {
        match self.get(&starred(owner, name)).await {
            Ok(answer) => Ok(answer.status == 204),
            Err(GitHubError::Refused(_)) => Ok(false),
            Err(failure) => Err(failure),
        }
    }

    pub async fn star(&self, owner: &str, name: &str) -> Result<(), GitHubError> {
        self.change(Method::PUT, &starred(owner, name), None::<&Value>)
            .await
            .map(drop)
    }

    pub async fn unstar(&self, owner: &str, name: &str) -> Result<(), GitHubError> {
        self.change(Method::DELETE, &starred(owner, name), None::<&Value>)
            .await
            .map(drop)
    }
}

/// A file's new text, in base64, and how to commit it.
#[derive(Clone, Copy, Debug)]
pub struct FileWrite<'a> {
    pub content: &'a str,
    pub message: &'a str,
    pub sha: Option<&'a str>,
    pub branch: Option<&'a str>,
}

/// Which version of a file to delete, and how to commit the deletion.
#[derive(Clone, Copy, Debug)]
pub struct FileDelete<'a> {
    pub sha: &'a str,
    pub message: &'a str,
    pub branch: Option<&'a str>,
}

fn protection(owner: &str, name: &str, branch: &str) -> Address {
    Address::new(&["repos", owner, name, "branches", branch, "protection"])
}

fn contents(owner: &str, name: &str, path: &str) -> Address {
    Address::new(&["repos", owner, name, "contents", path])
}

fn starred(owner: &str, name: &str) -> Address {
    Address::new(&["user", "starred", owner, name])
}

/// Adds `name` to the JSON object `body` when there is a value.
fn put_some(body: &mut Value, name: &str, value: Option<&str>) {
    if let (Some(value), Value::Object(body)) = (value, body) {
        body.insert(name.to_owned(), Value::String(value.to_owned()));
    }
}
