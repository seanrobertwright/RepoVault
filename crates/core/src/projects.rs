//! A user's projects: the repos they use, evaluate, plan or have dropped for something
//! they build, and the pages that show them.
//!
//! Every query names the user, so another user's project is treated as missing. A
//! project can hold a repo of another user's, put there before each user had their own
//! entry for a GitHub repo. The user sees only its public details.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{
    Database, Error,
    collections::present,
    database::is_unique_violation,
    date::Timestamp,
    github::{Address, AsUser, GitHubError},
    new_id, non_empty,
};

/// What a repo is to a project. Requests and the database carry it as its name.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RepoStatus {
    Using,
    Evaluating,
    Planned,
    Deprecated,
}

impl RepoStatus {
    /// Every status, in the order the export lists them.
    pub const ALL: [Self; 4] = [
        Self::Using,
        Self::Evaluating,
        Self::Planned,
        Self::Deprecated,
    ];

    /// The status with this name. `None` for any other text.
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|status| status.name() == name)
    }

    /// The name requests and the database use.
    pub fn name(self) -> &'static str {
        match self {
            Self::Using => "using",
            Self::Evaluating => "evaluating",
            Self::Planned => "planned",
            Self::Deprecated => "deprecated",
        }
    }

    /// The heading of its repos in the Markdown export.
    fn heading(self) -> &'static str {
        match self {
            Self::Using => "[USING] Using",
            Self::Evaluating => "[EVAL] Evaluating",
            Self::Planned => "[PLANNED] Planned",
            Self::Deprecated => "[DEPRECATED] Deprecated",
        }
    }
}

/// How many repos each project in the list shows.
const PREVIEW_REPOS: i32 = 3;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    #[sqlx(rename = "isPinned")]
    pub is_pinned: bool,
    #[sqlx(rename = "isArchived")]
    pub is_archived: bool,
    /// Where it goes in the list, after the pinned ones, lowest first.
    #[sqlx(rename = "sortOrder")]
    pub sort_order: i32,
    #[sqlx(rename = "userId")]
    pub user_id: String,
    #[sqlx(rename = "createdAt")]
    pub created_at: Timestamp,
    #[sqlx(rename = "updatedAt")]
    pub updated_at: Timestamp,
}

const PROJECT_COLUMNS: &str = "p.id, p.name, p.description, p.isPinned, p.isArchived, \
     p.sortOrder, p.userId, p.createdAt, p.updatedAt";

/// That a project holds a repo, and what the repo is to it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRepo {
    pub id: String,
    #[sqlx(rename = "projectId")]
    pub project_id: String,
    #[sqlx(rename = "repoId")]
    pub repo_id: String,
    /// One of `using`, `evaluating`, `planned` and `deprecated`.
    pub status: String,
    pub notes: Option<String>,
    /// Where it goes in the project, lowest first.
    #[sqlx(rename = "sortOrder")]
    pub sort_order: i32,
    #[sqlx(rename = "createdAt")]
    pub created_at: Timestamp,
    #[sqlx(rename = "updatedAt")]
    pub updated_at: Timestamp,
}

const PROJECT_REPO_COLUMNS: &str = "pr.id, pr.projectId, pr.repoId, pr.status, pr.notes, \
     pr.sortOrder, pr.createdAt, pr.updatedAt";

/// What the project list shows of a repo.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PreviewRepo {
    pub name: String,
    pub language: Option<String>,
    #[sqlx(rename = "fullName")]
    pub full_name: String,
}

/// One of the first repos of a project in the list.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PreviewLink {
    #[serde(flatten)]
    pub link: ProjectRepo,
    pub repo: PreviewRepo,
}

/// How many repos a project holds, in the form the Next.js version sent it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRepoCount {
    pub project_repos: i32,
}

/// A project in `GET /api/projects`, with its first three repos.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectWithRepos {
    #[serde(flatten)]
    pub project: Project,
    /// The same number as `repoCount`.
    #[serde(rename = "_count")]
    pub count: ProjectRepoCount,
    /// The first three repos, with what the project holds them for.
    pub project_repos: Vec<PreviewLink>,
    pub repo_count: i32,
    /// The same repos as in `projectRepos`.
    pub preview_repos: Vec<PreviewRepo>,
}

/// What GitHub shows of a repo in a project, as `GET /api/projects/{id}` sends it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRepoDetails {
    pub id: String,
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub description: Option<String>,
    pub language: Option<String>,
    pub stargazers_count: i32,
    pub url: String,
    /// The topics, as the JSON text of a list.
    pub topics: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectLink {
    #[serde(flatten)]
    pub link: ProjectRepo,
    pub repo: ProjectRepoDetails,
}

/// `GET /api/projects/{id}`: a project with its repos in order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDetail {
    #[serde(flatten)]
    pub project: Project,
    pub project_repos: Vec<ProjectLink>,
    /// For each repo that is in more of the user's projects, how many others.
    pub project_counts: BTreeMap<String, i32>,
}

/// What `POST /api/projects` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
pub struct NewProject {
    pub name: Option<String>,
    pub description: Option<String>,
}

/// What `PATCH /api/projects/{id}` takes. Fields left out don't change.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectChanges {
    /// Without spaces at either end.
    pub name: Option<String>,
    /// `null` removes it.
    #[serde(default, deserialize_with = "present")]
    #[specta(type = Option<String>)]
    pub description: Option<Option<String>>,
    pub is_pinned: Option<bool>,
    pub is_archived: Option<bool>,
    pub sort_order: Option<i32>,
}

/// A repo to put in a project: one of the user's own by its ID, or one by its GitHub
/// name, which is saved first if the user hasn't saved it.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewProjectRepo {
    pub repo_id: Option<String>,
    /// `owner/name`.
    pub repo_full_name: Option<String>,
    /// One of `using`, `evaluating`, `planned` and `deprecated`.
    pub status: Option<String>,
}

/// What `POST /api/projects/{id}/repos` takes: several repos in `repos`, or one in the
/// fields of [`NewProjectRepo`].
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewProjectRepos {
    pub repos: Option<Vec<NewProjectRepo>>,
    #[serde(flatten)]
    pub one: NewProjectRepo,
}

impl NewProjectRepos {
    /// The repos asked for.
    pub fn entries(self) -> Vec<NewProjectRepo> {
        match self.repos {
            Some(repos) => repos,
            None => vec![self.one],
        }
    }
}

/// `POST /api/projects/{id}/repos` with more than one repo.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct AddedProjectRepos {
    pub success: bool,
    pub added: i32,
}

/// What `DELETE /api/projects/{id}/repos` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRepoRemoval {
    pub repo_id: Option<String>,
}

/// What `PATCH /api/projects/{id}/repos/{repoId}` takes. Fields left out don't change.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRepoChanges {
    /// One of `using`, `evaluating`, `planned` and `deprecated`.
    #[serde(default, deserialize_with = "present")]
    #[specta(type = Option<String>)]
    pub status: Option<Option<String>>,
    /// `null` removes them.
    #[serde(default, deserialize_with = "present")]
    #[specta(type = Option<String>)]
    pub notes: Option<Option<String>>,
}

/// What `PATCH /api/projects/{id}/repos/reorder` takes: the IDs of the project's repos
/// in their new order.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRepoOrder {
    /// Read as any JSON, so that a value of the wrong type gets the same answer as a
    /// missing one.
    #[specta(type = Vec<String>)]
    pub repo_ids: Option<serde_json::Value>,
}

/// `GET /api/projects/{id}/export` as JSON.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectExport {
    pub name: String,
    pub description: Option<String>,
    pub is_pinned: bool,
    pub is_archived: bool,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
    /// The languages and topics of the repos, sorted.
    pub tech_stack: Vec<String>,
    pub repos: Vec<ExportedRepo>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportedRepo {
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub description: Option<String>,
    pub language: Option<String>,
    pub stars: i32,
    pub url: String,
    pub status: String,
    pub notes: Option<String>,
    pub topics: Vec<String>,
}

/// A project to export, as Markdown or as JSON.
#[derive(Clone, Debug)]
pub struct ProjectForExport {
    pub project: Project,
    pub repos: Vec<(ProjectRepo, ProjectRepoDetails)>,
}

/// The props of the project list, from `GET /api/pages/projects`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectsPage {
    /// Every project that isn't archived, pinned ones first.
    pub initial_projects: Vec<ProjectCard>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectCard {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub is_pinned: bool,
    pub is_archived: bool,
    pub repo_count: i32,
    /// The first three repos.
    pub preview_repos: Vec<PreviewRepo>,
    pub updated_at: Timestamp,
}

/// The props of a project's page, from `GET /api/pages/projects/{id}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDetailPage {
    pub project: ProjectHeading,
    pub project_repos: Vec<ProjectPageLink>,
    /// For each repo that is in more of the user's projects, how many others.
    pub project_counts: BTreeMap<String, i32>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectHeading {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub repo_count: i32,
    pub updated_at: Timestamp,
    pub is_archived: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectPageLink {
    pub id: String,
    pub repo_id: String,
    pub status: String,
    pub notes: Option<String>,
    pub sort_order: i32,
    pub repo: ProjectPageRepo,
}

/// A repo on a project's page. `viewerId` opens it in the viewer: another user's repo
/// by its GitHub name.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectPageRepo {
    #[serde(flatten)]
    pub details: ProjectRepoDetails,
    pub viewer_id: String,
}

/// The result of changing a project: what it is now, or why it didn't change.
pub type ProjectChange<T> = Result<T, ProjectRefusal>;

/// Why a project didn't change.
#[derive(Debug, PartialEq, Eq)]
pub enum ProjectRefusal {
    /// The user has no project with this ID.
    NoProject,
    /// The project doesn't hold the repo, or the user has no repo with this ID.
    NoRepo,
    /// The user has another project with this name.
    NameTaken,
}

/// Why repos couldn't be put in a project.
#[derive(Debug, thiserror::Error)]
pub enum AddRefused {
    #[error("the user has no project with this ID")]
    NoProject,
    /// An ID that isn't one of the user's repos.
    #[error("the user has no repo with this ID")]
    NoRepo,
    /// An entry with neither an ID nor a name of a repo that GitHub shows the user.
    #[error("a repo can't be found")]
    Unresolved,
    #[error("a status isn't one of the four")]
    BadStatus,
    #[error("the project holds a repo already")]
    AlreadyInProject,
    /// The user has no GitHub token, or GitHub refused it.
    #[error("the user must sign in with GitHub again")]
    NoGitHub,
    #[error(transparent)]
    Database(#[from] Error),
}

/// What the repos were put in a project as.
#[derive(Debug)]
pub enum Added {
    One(ProjectRepo),
    Several(i32),
}

/// What GitHub says about a repo, as far as a saved repo needs it.
#[derive(Debug, Deserialize)]
struct GitHubRepo {
    id: i64,
    full_name: String,
    name: String,
    owner: Option<GitHubOwner>,
    description: Option<String>,
    html_url: String,
    language: Option<String>,
    #[serde(default)]
    stargazers_count: Option<i64>,
    #[serde(default)]
    forks_count: Option<i64>,
}

#[derive(Debug, Deserialize)]
struct GitHubOwner {
    login: Option<String>,
}

/// The owner and name of `owner/name`, as the Next.js version split it. `None` when
/// either is missing.
fn owner_and_name(full_name: &str) -> Option<(&str, &str)> {
    let mut parts = full_name.split('/');
    let owner = parts.next().filter(|part| !part.is_empty())?;
    let name = parts.next().filter(|part| !part.is_empty())?;
    Some((owner, name))
}

/// Puts repos in one of the user's projects. A repo named `owner/name` that the user
/// hasn't saved is looked up on GitHub with their token and saved for them, even when
/// another user saved it too. Nothing is looked up or saved unless every ID is one of
/// the user's repos and every status is valid.
pub async fn add_repos_to_project(
    database: &Database,
    github: Option<&AsUser<'_>>,
    user_id: &str,
    project_id: &str,
    entries: Vec<NewProjectRepo>,
) -> Result<Added, AddRefused> {
    let mut connection = database.pool().acquire().await.map_err(Error::from)?;
    if find_project(&mut connection, user_id, project_id)
        .await?
        .is_none()
    {
        return Err(AddRefused::NoProject);
    }
    let entries: Vec<_> = entries
        .into_iter()
        .map(|entry| {
            (
                non_empty(entry.repo_id),
                non_empty(entry.repo_full_name),
                entry.status.as_deref().and_then(RepoStatus::parse),
            )
        })
        .collect();
    let given: BTreeSet<&str> = entries
        .iter()
        .filter_map(|(id, _, _)| id.as_deref())
        .collect();
    for id in &given {
        if !crate::repos::owns_repo(&mut connection, user_id, id).await? {
            return Err(AddRefused::NoRepo);
        }
    }
    if entries
        .iter()
        .any(|(id, name, _)| id.is_none() && name.as_deref().and_then(owner_and_name).is_none())
    {
        return Err(AddRefused::Unresolved);
    }
    if entries.iter().any(|(_, _, status)| status.is_none()) {
        return Err(AddRefused::BadStatus);
    }
    drop(connection);

    let mut resolved = Vec::with_capacity(entries.len());
    for (id, name, status) in entries {
        let Some(status) = status else {
            return Err(AddRefused::BadStatus);
        };
        let repo_id = match (id, name) {
            (Some(id), _) => id,
            (None, Some(name)) => resolve_by_name(database, github, user_id, &name).await?,
            (None, None) => return Err(AddRefused::Unresolved),
        };
        resolved.push((repo_id, status));
    }

    let Some(mut transaction) = database.begin_on_project(user_id, project_id).await? else {
        return Err(AddRefused::NoProject);
    };
    let start: i32 = sqlx::query_scalar(
        "SELECT coalesce(max(sortOrder), -1) + 1 FROM ProjectRepo
         WHERE projectId = ? AND projectId IN (SELECT id FROM Project WHERE userId = ?)",
    )
    .bind(project_id)
    .bind(user_id)
    .fetch_one(&mut *transaction)
    .await
    .map_err(Error::from)?;
    let now = Timestamp::now();
    let mut added = Vec::with_capacity(resolved.len());
    for (sort_order, (repo_id, status)) in (start..).zip(resolved) {
        let link = ProjectRepo {
            id: new_id(),
            project_id: project_id.to_owned(),
            repo_id,
            status: status.name().to_owned(),
            notes: None,
            sort_order,
            created_at: now,
            updated_at: now,
        };
        let inserted = sqlx::query(
            "INSERT INTO ProjectRepo
                 (id, projectId, repoId, status, notes, sortOrder, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, NULL, ?, ?, ?)",
        )
        .bind(&link.id)
        .bind(&link.project_id)
        .bind(&link.repo_id)
        .bind(&link.status)
        .bind(link.sort_order)
        .bind(link.created_at)
        .bind(link.updated_at)
        .execute(&mut *transaction)
        .await;
        match inserted {
            Ok(_) => added.push(link),
            Err(error) if is_unique_violation(&error) => {
                return Err(AddRefused::AlreadyInProject);
            }
            Err(error) => return Err(Error::from(error).into()),
        }
    }
    transaction.commit().await.map_err(Error::from)?;
    Ok(if added.len() == 1 {
        Added::One(added.remove(0))
    } else {
        Added::Several(i32::try_from(added.len()).unwrap_or(i32::MAX))
    })
}

/// The ID of the user's saved repo with this GitHub name, saved for them first when
/// GitHub shows it to them.
async fn resolve_by_name(
    database: &Database,
    github: Option<&AsUser<'_>>,
    user_id: &str,
    full_name: &str,
) -> Result<String, AddRefused> {
    let own: Option<String> =
        sqlx::query_scalar("SELECT id FROM Repo WHERE fullName = ? AND userId = ? LIMIT 1")
            .bind(full_name)
            .bind(user_id)
            .fetch_optional(database.pool())
            .await
            .map_err(Error::from)?;
    if let Some(id) = own {
        return Ok(id);
    }
    let Some((owner, name)) = owner_and_name(full_name) else {
        return Err(AddRefused::Unresolved);
    };
    let Some(github) = github else {
        return Err(AddRefused::NoGitHub);
    };
    let found: GitHubRepo = match github
        .get_json(&Address::new(&["repos", owner, name]))
        .await
    {
        Ok(found) => found,
        Err(GitHubError::TokenRefused) => return Err(AddRefused::NoGitHub),
        Err(GitHubError::Database(failure)) => return Err(failure.into()),
        Err(failure) => {
            tracing::info!(%failure, "GitHub doesn't show a repo to put in a project");
            return Err(AddRefused::Unresolved);
        }
    };
    Ok(database
        .save_repo_from_github(user_id, owner, &found)
        .await?)
}

impl Database {
    /// Saves a repo that GitHub showed the user, unless they saved it already, and
    /// returns the ID of their saved repo. Each user has their own entry for a GitHub
    /// repo, so another user's stays as it is.
    async fn save_repo_from_github(
        &self,
        user_id: &str,
        owner: &str,
        found: &GitHubRepo,
    ) -> Result<String, Error> {
        let now = Timestamp::now();
        let owner = found
            .owner
            .as_ref()
            .and_then(|found| non_empty(found.login.as_deref()))
            .unwrap_or(owner);
        sqlx::query(
            "INSERT INTO Repo
                 (id, githubId, fullName, name, owner, description, url, language,
                  stargazersCount, forksCount, source, userId, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?)
             ON CONFLICT (userId, githubId) DO NOTHING",
        )
        .bind(new_id())
        .bind(found.id)
        .bind(&found.full_name)
        .bind(&found.name)
        .bind(owner)
        .bind(non_empty(found.description.as_deref()))
        .bind(&found.html_url)
        .bind(non_empty(found.language.as_deref()))
        .bind(found.stargazers_count.unwrap_or(0))
        .bind(found.forks_count.unwrap_or(0))
        .bind(user_id)
        .bind(now)
        .bind(now)
        .execute(self.pool())
        .await?;
        Ok(
            sqlx::query_scalar("SELECT id FROM Repo WHERE userId = ? AND githubId = ?")
                .bind(user_id)
                .bind(found.id)
                .fetch_one(self.pool())
                .await?,
        )
    }

    /// The user's projects in display order: pinned first, then by `sortOrder`, then the
    /// last updated first. Archived ones only when asked for.
    pub async fn projects(
        &self,
        user_id: &str,
        include_archived: bool,
    ) -> Result<Vec<ProjectWithRepos>, Error> {
        let mut connection = self.pool().acquire().await?;
        let projects = listed_projects(&mut connection, user_id, include_archived).await?;
        let mut previews = previews(&mut connection, user_id).await?;
        Ok(projects
            .into_iter()
            .map(|(project, repo_count)| {
                let project_repos = previews.remove(&project.id).unwrap_or_default();
                ProjectWithRepos {
                    preview_repos: project_repos.iter().map(|link| link.repo.clone()).collect(),
                    project_repos,
                    count: ProjectRepoCount {
                        project_repos: repo_count,
                    },
                    repo_count,
                    project,
                }
            })
            .collect())
    }

    /// The project list's page: the projects that aren't archived.
    pub async fn projects_page(&self, user_id: &str) -> Result<ProjectsPage, Error> {
        Ok(ProjectsPage {
            initial_projects: self
                .projects(user_id, false)
                .await?
                .into_iter()
                .map(|listed| ProjectCard {
                    id: listed.project.id,
                    name: listed.project.name,
                    description: listed.project.description,
                    is_pinned: listed.project.is_pinned,
                    is_archived: listed.project.is_archived,
                    repo_count: listed.repo_count,
                    preview_repos: listed.preview_repos,
                    updated_at: listed.project.updated_at,
                })
                .collect(),
        })
    }

    /// Makes a project. A duplicate name is refused by the database's unique index, so
    /// that two requests at once can't both make one.
    pub async fn create_project(
        &self,
        user_id: &str,
        name: &str,
        description: Option<&str>,
    ) -> Result<ProjectChange<Project>, Error> {
        let now = Timestamp::now();
        let project = Project {
            id: new_id(),
            name: name.to_owned(),
            description: description.map(str::to_owned),
            is_pinned: false,
            is_archived: false,
            sort_order: 0,
            user_id: user_id.to_owned(),
            created_at: now,
            updated_at: now,
        };
        let inserted = sqlx::query(
            "INSERT INTO Project
                 (id, name, description, isPinned, isArchived, sortOrder, userId, createdAt,
                  updatedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&project.id)
        .bind(&project.name)
        .bind(&project.description)
        .bind(project.is_pinned)
        .bind(project.is_archived)
        .bind(project.sort_order)
        .bind(&project.user_id)
        .bind(project.created_at)
        .bind(project.updated_at)
        .execute(self.pool())
        .await;
        match inserted {
            Ok(_) => Ok(Ok(project)),
            Err(error) if is_unique_violation(&error) => Ok(Err(ProjectRefusal::NameTaken)),
            Err(error) => Err(error.into()),
        }
    }

    /// Changes the given fields of one of the user's projects, and its update time.
    pub async fn update_project(
        &self,
        user_id: &str,
        id: &str,
        changes: &ProjectChanges,
    ) -> Result<ProjectChange<Project>, Error> {
        let mut query = sqlx::QueryBuilder::new("UPDATE Project SET updatedAt = ");
        query.push_bind(Timestamp::now());
        if let Some(name) = &changes.name {
            query.push(", name = ").push_bind(name.trim().to_owned());
        }
        if let Some(description) = &changes.description {
            query.push(", description = ").push_bind(description);
        }
        if let Some(is_pinned) = changes.is_pinned {
            query.push(", isPinned = ").push_bind(is_pinned);
        }
        if let Some(is_archived) = changes.is_archived {
            query.push(", isArchived = ").push_bind(is_archived);
        }
        if let Some(sort_order) = changes.sort_order {
            query.push(", sortOrder = ").push_bind(sort_order);
        }
        query
            .push(" WHERE id = ")
            .push_bind(id)
            .push(" AND userId = ")
            .push_bind(user_id)
            // SQLite's RETURNING doesn't take a table's alias.
            .push(" RETURNING ")
            .push(PROJECT_COLUMNS.replace("p.", ""));
        match query
            .build_query_as::<Project>()
            .fetch_optional(self.pool())
            .await
        {
            Ok(Some(project)) => Ok(Ok(project)),
            Ok(None) => Ok(Err(ProjectRefusal::NoProject)),
            Err(error) if is_unique_violation(&error) => Ok(Err(ProjectRefusal::NameTaken)),
            Err(error) => Err(error.into()),
        }
    }

    /// Deletes one of the user's projects. The repos in it stay saved. Returns whether
    /// the user had it.
    pub async fn delete_project(&self, user_id: &str, id: &str) -> Result<bool, Error> {
        let deleted = sqlx::query("DELETE FROM Project WHERE id = ? AND userId = ?")
            .bind(id)
            .bind(user_id)
            .execute(self.pool())
            .await?;
        Ok(deleted.rows_affected() > 0)
    }

    /// One of the user's projects, with its repos in order.
    pub async fn project_detail(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<ProjectDetail>, Error> {
        let mut connection = self.pool().acquire().await?;
        let Some(project) = find_project(&mut connection, user_id, id).await? else {
            return Ok(None);
        };
        let links = links(&mut connection, user_id, id).await?;
        let project_counts = other_projects(&mut connection, user_id, id).await?;
        Ok(Some(ProjectDetail {
            project,
            project_repos: links
                .into_iter()
                .map(|(link, repo)| ProjectLink { link, repo })
                .collect(),
            project_counts,
        }))
    }

    /// The page of one of the user's projects.
    pub async fn project_page(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<ProjectDetailPage>, Error> {
        let mut connection = self.pool().acquire().await?;
        let Some(project) = find_project(&mut connection, user_id, id).await? else {
            return Ok(None);
        };
        let links = links(&mut connection, user_id, id).await?;
        let owners = repo_owners(&mut connection, user_id, id).await?;
        let project_counts = other_projects(&mut connection, user_id, id).await?;
        Ok(Some(ProjectDetailPage {
            project: ProjectHeading {
                id: project.id,
                name: project.name,
                description: project.description,
                repo_count: i32::try_from(links.len()).unwrap_or(i32::MAX),
                updated_at: project.updated_at,
                is_archived: project.is_archived,
            },
            project_repos: links
                .into_iter()
                .map(|(link, details)| {
                    let viewer_id = if owners.get(&details.id).map(String::as_str) == Some(user_id)
                    {
                        details.id.clone()
                    } else {
                        format!("github:{}", details.full_name)
                    };
                    ProjectPageLink {
                        id: link.id,
                        repo_id: link.repo_id,
                        status: link.status,
                        notes: link.notes,
                        sort_order: link.sort_order,
                        repo: ProjectPageRepo { details, viewer_id },
                    }
                })
                .collect(),
            project_counts,
        }))
    }

    /// One of the user's projects and its repos, to export.
    pub async fn project_for_export(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<ProjectForExport>, Error> {
        let mut connection = self.pool().acquire().await?;
        let Some(project) = find_project(&mut connection, user_id, id).await? else {
            return Ok(None);
        };
        let repos = links(&mut connection, user_id, id).await?;
        Ok(Some(ProjectForExport { project, repos }))
    }

    /// Takes a repo out of one of the user's projects. It may be another user's repo.
    pub async fn remove_repo_from_project(
        &self,
        user_id: &str,
        project_id: &str,
        repo_id: &str,
    ) -> Result<ProjectChange<()>, Error> {
        let Some(mut transaction) = self.begin_on_project(user_id, project_id).await? else {
            return Ok(Err(ProjectRefusal::NoProject));
        };
        let deleted = sqlx::query(
            "DELETE FROM ProjectRepo
             WHERE projectId = ? AND repoId = ?
               AND projectId IN (SELECT id FROM Project WHERE userId = ?)",
        )
        .bind(project_id)
        .bind(repo_id)
        .bind(user_id)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(if deleted.rows_affected() > 0 {
            Ok(())
        } else {
            Err(ProjectRefusal::NoRepo)
        })
    }

    /// Changes what a repo is to one of the user's projects, and its update time.
    pub async fn update_project_repo(
        &self,
        user_id: &str,
        project_id: &str,
        repo_id: &str,
        status: Option<RepoStatus>,
        notes: Option<Option<&str>>,
    ) -> Result<ProjectChange<ProjectRepo>, Error> {
        let Some(mut transaction) = self.begin_on_project(user_id, project_id).await? else {
            return Ok(Err(ProjectRefusal::NoProject));
        };
        let mut query = sqlx::QueryBuilder::new("UPDATE ProjectRepo SET updatedAt = ");
        query.push_bind(Timestamp::now());
        if let Some(status) = status {
            query.push(", status = ").push_bind(status.name());
        }
        if let Some(notes) = notes {
            query.push(", notes = ").push_bind(notes);
        }
        query
            .push(" WHERE projectId = ")
            .push_bind(project_id)
            .push(" AND repoId = ")
            .push_bind(repo_id)
            .push(" AND projectId IN (SELECT id FROM Project WHERE userId = ")
            .push_bind(user_id)
            .push(") RETURNING ")
            .push(PROJECT_REPO_COLUMNS.replace("pr.", ""));
        let updated = query
            .build_query_as::<ProjectRepo>()
            .fetch_optional(&mut *transaction)
            .await?;
        transaction.commit().await?;
        Ok(match updated {
            Some(link) => Ok(link),
            None => Err(ProjectRefusal::NoRepo),
        })
    }

    /// Puts the repos of one of the user's projects in the order given. Changes nothing
    /// unless the project holds every one of them.
    pub async fn reorder_project_repos(
        &self,
        user_id: &str,
        project_id: &str,
        repo_ids: &[String],
    ) -> Result<ProjectChange<()>, Error> {
        let Some(mut transaction) = self.begin_on_project(user_id, project_id).await? else {
            return Ok(Err(ProjectRefusal::NoProject));
        };
        let now = Timestamp::now();
        for (sort_order, repo_id) in (0_i32..).zip(repo_ids) {
            let updated = sqlx::query(
                "UPDATE ProjectRepo SET sortOrder = ?, updatedAt = ?
                 WHERE projectId = ? AND repoId = ?
                   AND projectId IN (SELECT id FROM Project WHERE userId = ?)",
            )
            .bind(sort_order)
            .bind(now)
            .bind(project_id)
            .bind(repo_id)
            .bind(user_id)
            .execute(&mut *transaction)
            .await?;
            if updated.rows_affected() == 0 {
                // Dropping the transaction undoes the earlier moves.
                return Ok(Err(ProjectRefusal::NoRepo));
            }
        }
        transaction.commit().await?;
        Ok(Ok(()))
    }

    /// A write transaction for changing one of the user's projects. `None`, with the
    /// transaction rolled back, when the user has no project with this ID.
    async fn begin_on_project(
        &self,
        user_id: &str,
        project_id: &str,
    ) -> Result<Option<sqlx::Transaction<'static, sqlx::Sqlite>>, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        if find_project(&mut transaction, user_id, project_id)
            .await?
            .is_none()
        {
            return Ok(None);
        }
        Ok(Some(transaction))
    }
}

/// The languages and topics of a project's repos, sorted as JavaScript sorts text.
pub fn tech_stack(repos: &[(ProjectRepo, ProjectRepoDetails)]) -> Vec<String> {
    let mut tech = BTreeSet::new();
    for (_, repo) in repos {
        if let Some(language) = &repo.language {
            tech.insert(language.clone());
        }
        tech.extend(topics(repo.topics.as_deref()));
    }
    let mut tech: Vec<String> = tech.into_iter().collect();
    tech.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    tech
}

/// The topics of a saved repo, from the JSON text of a list. Empty when it can't be read.
fn topics(text: Option<&str>) -> Vec<String> {
    text.and_then(|text| serde_json::from_str(text).ok())
        .unwrap_or_default()
}

impl ProjectForExport {
    /// The project as JSON.
    pub fn json(&self) -> ProjectExport {
        ProjectExport {
            name: self.project.name.clone(),
            description: self.project.description.clone(),
            is_pinned: self.project.is_pinned,
            is_archived: self.project.is_archived,
            created_at: self.project.created_at,
            updated_at: self.project.updated_at,
            tech_stack: tech_stack(&self.repos),
            repos: self
                .repos
                .iter()
                .map(|(link, repo)| ExportedRepo {
                    full_name: repo.full_name.clone(),
                    name: repo.name.clone(),
                    owner: repo.owner.clone(),
                    description: repo.description.clone(),
                    language: repo.language.clone(),
                    stars: repo.stargazers_count,
                    url: repo.url.clone(),
                    status: link.status.clone(),
                    notes: link.notes.clone(),
                    topics: topics(repo.topics.as_deref()),
                })
                .collect(),
        }
    }

    /// The name of the Markdown file: the project's name, with `_` for each UTF-16
    /// unit of a character that isn't a letter, digit, `-` or `_` of ASCII.
    pub fn file_name(&self) -> String {
        let mut name = String::new();
        for character in self.project.name.chars() {
            if character.is_ascii_alphanumeric() || character == '-' || character == '_' {
                name.push(character);
            } else {
                name.extend(std::iter::repeat_n('_', character.len_utf16()));
            }
        }
        format!("{name}.md")
    }

    /// The project as Markdown: its description, its tech stack, and its repos by status.
    pub fn markdown(&self) -> String {
        let mut lines = vec![format!("# {}", self.project.name), String::new()];
        if let Some(description) = non_empty(self.project.description.as_deref()) {
            lines.push(description.to_owned());
            lines.push(String::new());
        }
        let tech = tech_stack(&self.repos);
        if !tech.is_empty() {
            lines.push("## Tech Stack".to_owned());
            lines.push(String::new());
            lines.push(tech.join(", "));
            lines.push(String::new());
        }
        lines.push("## Repositories".to_owned());
        lines.push(String::new());
        for status in RepoStatus::ALL {
            let repos: Vec<_> = self
                .repos
                .iter()
                .filter(|(link, _)| link.status == status.name())
                .collect();
            if repos.is_empty() {
                continue;
            }
            lines.push(format!("### {}", status.heading()));
            lines.push(String::new());
            for (link, repo) in repos {
                let stars = if repo.stargazers_count == 0 {
                    String::new()
                } else {
                    format!(" ({} stars)", grouped(repo.stargazers_count))
                };
                let language = non_empty(repo.language.as_deref())
                    .map(|language| format!(" | {language}"))
                    .unwrap_or_default();
                lines.push(format!(
                    "- **[{}]({})**{stars}{language}",
                    repo.full_name, repo.url
                ));
                if let Some(description) = non_empty(repo.description.as_deref()) {
                    lines.push(format!("  {description}"));
                }
                if let Some(notes) = non_empty(link.notes.as_deref()) {
                    lines.push(format!("  > {}", notes.replace('\n', "\n  > ")));
                }
                lines.push(String::new());
            }
        }
        lines.join("\n")
    }
}

/// A number with a comma between each group of three digits, as JavaScript's
/// `toLocaleString` writes it in English.
fn grouped(number: i32) -> String {
    let digits = number.unsigned_abs().to_string();
    let mut text = String::new();
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            text.push(',');
        }
        text.push(digit);
    }
    if number < 0 { format!("-{text}") } else { text }
}

async fn find_project(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    id: &str,
) -> Result<Option<Project>, Error> {
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {PROJECT_COLUMNS} FROM Project p WHERE p.id = ? AND p.userId = ?"
    )))
    .bind(id)
    .bind(user_id)
    .fetch_optional(connection)
    .await?)
}

/// The user's projects in display order, with how many repos each holds.
async fn listed_projects(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    include_archived: bool,
) -> Result<Vec<(Project, i32)>, Error> {
    #[derive(sqlx::FromRow)]
    struct Row {
        #[sqlx(flatten)]
        project: Project,
        repo_count: i32,
    }
    let archived = if include_archived {
        ""
    } else {
        "AND p.isArchived = 0"
    };
    let rows: Vec<Row> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {PROJECT_COLUMNS},
                (SELECT count(*) FROM ProjectRepo pr WHERE pr.projectId = p.id) AS repo_count
         FROM Project p
         WHERE p.userId = ? {archived}
         ORDER BY p.isPinned DESC, p.sortOrder, p.updatedAt DESC, p.id"
    )))
    .bind(user_id)
    .fetch_all(connection)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| (row.project, row.repo_count))
        .collect())
}

/// The first three repos of each of the user's projects, by project.
async fn previews(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
) -> Result<HashMap<String, Vec<PreviewLink>>, Error> {
    #[derive(sqlx::FromRow)]
    struct Row {
        #[sqlx(flatten)]
        link: ProjectRepo,
        #[sqlx(flatten)]
        repo: PreviewRepo,
    }
    let rows: Vec<Row> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT * FROM (
             SELECT {PROJECT_REPO_COLUMNS}, r.name, r.language, r.fullName,
                    row_number() OVER (PARTITION BY pr.projectId
                                       ORDER BY pr.sortOrder, pr.rowid) AS place
             FROM ProjectRepo pr
             JOIN Project p ON p.id = pr.projectId
             JOIN Repo r ON r.id = pr.repoId
             WHERE p.userId = ?
         )
         WHERE place <= {PREVIEW_REPOS}
         ORDER BY projectId, place"
    )))
    .bind(user_id)
    .fetch_all(connection)
    .await?;
    let mut previews: HashMap<String, Vec<PreviewLink>> = HashMap::new();
    for Row { link, repo } in rows {
        previews
            .entry(link.project_id.clone())
            .or_default()
            .push(PreviewLink { link, repo });
    }
    Ok(previews)
}

/// The repos in one of the user's projects, in order, with what GitHub shows of them.
async fn links(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    project_id: &str,
) -> Result<Vec<(ProjectRepo, ProjectRepoDetails)>, Error> {
    // The repo's ID is the link's `repoId`, and `id` is the link's.
    #[derive(sqlx::FromRow)]
    struct Row {
        #[sqlx(flatten)]
        link: ProjectRepo,
        #[sqlx(rename = "fullName")]
        full_name: String,
        name: String,
        owner: String,
        description: Option<String>,
        language: Option<String>,
        #[sqlx(rename = "stargazersCount")]
        stargazers_count: i32,
        url: String,
        topics: Option<String>,
    }
    let rows: Vec<Row> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {PROJECT_REPO_COLUMNS}, r.fullName, r.name, r.owner, r.description,
                r.language, r.stargazersCount, r.url, r.topics
         FROM ProjectRepo pr
         JOIN Project p ON p.id = pr.projectId
         JOIN Repo r ON r.id = pr.repoId
         WHERE pr.projectId = ? AND p.userId = ?
         ORDER BY pr.sortOrder, pr.rowid"
    )))
    .bind(project_id)
    .bind(user_id)
    .fetch_all(connection)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| {
            let repo = ProjectRepoDetails {
                id: row.link.repo_id.clone(),
                full_name: row.full_name,
                name: row.name,
                owner: row.owner,
                description: row.description,
                language: row.language,
                stargazers_count: row.stargazers_count,
                url: row.url,
                topics: row.topics,
            };
            (row.link, repo)
        })
        .collect())
}

/// Who saved each repo in one of the user's projects.
async fn repo_owners(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    project_id: &str,
) -> Result<HashMap<String, String>, Error> {
    let rows: Vec<(String, String)> = sqlx::query_as(
        "SELECT r.id, r.userId
         FROM ProjectRepo pr
         JOIN Project p ON p.id = pr.projectId
         JOIN Repo r ON r.id = pr.repoId
         WHERE pr.projectId = ? AND p.userId = ?",
    )
    .bind(project_id)
    .bind(user_id)
    .fetch_all(connection)
    .await?;
    Ok(rows.into_iter().collect())
}

/// For each repo in one of the user's projects, in how many of their other projects
/// it is.
async fn other_projects(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
    project_id: &str,
) -> Result<BTreeMap<String, i32>, Error> {
    let rows: Vec<(String, i32)> = sqlx::query_as(
        "SELECT pr.repoId, count(*) - 1
         FROM ProjectRepo pr
         JOIN Project p ON p.id = pr.projectId
         WHERE p.userId = ?1
           AND pr.repoId IN (SELECT repoId FROM ProjectRepo WHERE projectId = ?2)
           AND EXISTS (SELECT 1 FROM Project WHERE id = ?2 AND userId = ?1)
         GROUP BY pr.repoId",
    )
    .bind(user_id)
    .bind(project_id)
    .fetch_all(connection)
    .await?;
    Ok(rows.into_iter().collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_digits_as_javascript_does_in_english() {
        assert_eq!(grouped(7), "7");
        assert_eq!(grouped(999), "999");
        assert_eq!(grouped(1000), "1,000");
        assert_eq!(grouped(1_234_567), "1,234,567");
    }

    #[test]
    fn splits_a_github_name_into_owner_and_name() {
        assert_eq!(owner_and_name("acme/new"), Some(("acme", "new")));
        assert_eq!(owner_and_name("gadget"), None);
        assert_eq!(owner_and_name("/new"), None);
        assert_eq!(owner_and_name("acme/"), None);
    }

    #[test]
    fn reads_a_status_only_by_its_exact_name() {
        for status in RepoStatus::ALL {
            assert_eq!(RepoStatus::parse(status.name()), Some(status));
        }
        assert_eq!(RepoStatus::parse("Using"), None);
        assert_eq!(RepoStatus::parse(""), None);
    }
}
