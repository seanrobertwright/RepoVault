//! The requests and responses of the API. The UI's types in `src/generated/api-types.ts`
//! are generated from these, so list each new one in `examples/generate-types.rs`.

pub use repovault_core::actions::{
    ActionsValue, ArtifactDownload, ArtifactList, EnvironmentList, JobList, JobLog, RunAction,
    RunChange, RunnerList, SecretList, VariableList, WorkflowDispatch, WorkflowId, WorkflowList,
    WorkflowRunList,
};
pub use repovault_core::code::{
    Blob, BranchList, Checks, CommitDetail, CommitList, RepoBranchesPage, RepoCommitsPage,
    RepoDetails, RepoFilePage, RepoOverviewPage, SearchResults, StarsAndForks, Stats, Tree, Wiki,
};
pub use repovault_core::layout::{Edge as GraphEdge, Position as GraphPosition};

pub use repovault_core::insights::{
    Analytics, BusFactor, ChangeFailureRate, CodeScanning, CodeScanningAlert, CommitCount,
    Contributor, Dependabot, DependabotAlert, DeploymentFrequency, FeatureStatus, GitHubProject,
    GitHubProjectItem, GitHubProjects, LeadTime, Period, Sbom, SbomPackage, SecurityOverview,
};
pub use repovault_core::issues::{
    IssueList, IssueUpdate, NewComment, NewIssue, OpenOrClosed, StateReason,
};
pub use repovault_core::manage::{
    BranchProtection, CollaboratorAdded, CollaboratorChange, Collaborators, CreatedBranch,
    DeletedFile, FileChange, FileCommit, FileDeletion, Fork, ForkSync, ForkSynced, GitHubRepoName,
    NewBranch, RepoSettingsChange, SavedFile, SavedFileContent, Starred,
};
pub use repovault_core::notifications::{
    Notification, NotificationList, NotificationRepo, Priority, ReadAll, Subject, ThreadRead,
    UnreadCount,
};
pub use repovault_core::people::{
    ContributionDay, ContributionWeek, Contributions, FollowedUser, FollowedUsers, Follower,
    Followers, Language, NewFollowedUser, PinnedRepo, UserList, UserProfile, UserSummary,
};
pub use repovault_core::security::{
    ExportFormat, Finding, FindingStatus, NewScan, Report, ReportProgress, ReportSummary, Severity,
};
pub use repovault_core::{
    AddedProjectRepos, ComparableRepo, ComparePage, ComparedRepo, ComparedRepoName, Comparison,
    ComparisonDetail, ComparisonHeading, ComparisonList, ComparisonSummary, ExportedRepo,
    NewComparison, NewProject, NewProjectRepo, NewProjectRepos, PreviewLink, PreviewRepo, Project,
    ProjectCard, ProjectChanges, ProjectDetail, ProjectDetailPage, ProjectExport, ProjectHeading,
    ProjectLink, ProjectPageLink, ProjectPageRepo, ProjectRepo, ProjectRepoChanges,
    ProjectRepoCount, ProjectRepoDetails, ProjectRepoOrder, ProjectRepoRemoval, ProjectWithRepos,
    ProjectsPage, SavedComparison,
};
pub use repovault_core::{
    AddedRepo, Collection, CollectionCard, CollectionChanges, CollectionDetail,
    CollectionDetailPage, CollectionHeading, CollectionLink, CollectionPageRepo, CollectionRepo,
    CollectionSummary, CollectionWithCount, CollectionsPage, GraphBranch, GraphCommitMeta,
    GraphData, GraphTag, NewCollection, NewCollectionRepo, NewRepoCollection, NewRepoTag, NewTag,
    PublicRepo, RepoCollectionCount, RepoInCollection, RepoTag, RepoTagCount, SavedRepo, Tag,
    TagSummary, TagWithCount,
};
pub use repovault_core::{
    AiSearch, AiSearchResult, AiSearchResults, AiSettingsChange, AiSettingsView, Answer,
    AnswerUsage, AuthType, Message, ProviderDescriptor, Question, QuestionOptions, Role, Spend,
    UsageRecord, UsageStats, UsageTotals,
};
use serde::{Deserialize, Serialize};
use specta::Type;

/// The body of an error response from `/api`.
#[derive(Debug, Deserialize, Serialize, Type)]
pub struct ErrorBody {
    pub error: String,
}

/// From `POST /api/security/reports`: the report that the scan writes.
#[derive(Debug, Deserialize, Serialize, Type)]
pub struct ScanStarted {
    pub id: String,
}

/// The answer when GitHub's rate limit left no requests.
#[derive(Debug, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RateLimited {
    pub error: String,
    /// When the rate limit ends, in seconds since 1970, if GitHub said.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<i32>)]
    pub rate_limit_reset: Option<i64>,
}

/// The answer when GitHub refused because the user's token lacks a right. Signing in with
/// GitHub again can grant it. The token is kept, and the user stays signed in to GitHub.
#[derive(Debug, Deserialize, Serialize, Type)]
pub struct PermissionNeeded {
    pub error: String,
    pub reauth: bool,
}

/// The answer to a change that has nothing else to say.
#[derive(Debug, Deserialize, Serialize, Type)]
pub struct Success {
    pub success: bool,
}

#[derive(Debug, Deserialize, Serialize, Type)]
pub struct Health {
    pub status: HealthStatus,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum HealthStatus {
    Ok,
    Unavailable,
}

/// The signed-in user, from `GET /api/auth/session`, which answers `null` without one.
#[derive(Debug, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    /// When the session ends unless it's used again, as ISO text in UTC.
    pub expires: String,
    pub user: SessionUser,
    /// GitHub refused the stored token, so features that need GitHub fail with
    /// `github_reauth_required` until the user signs in with GitHub again.
    pub github_reauth_required: bool,
}

#[derive(Debug, Deserialize, Serialize, Type)]
pub struct SessionUser {
    pub id: String,
    pub name: Option<String>,
    pub email: Option<String>,
    pub image: Option<String>,
}

/// From `POST /api/auth/desktop/start`: the sign-in to ask about.
#[derive(Debug, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSignInStarted {
    pub login_id: String,
}

/// From `GET /api/auth/desktop/status/{loginId}`.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum DesktopSignInStatus {
    /// GitHub hasn't sent the browser back yet.
    Waiting,
    /// The one-time code that `POST /api/auth/desktop/complete` exchanges for the session
    /// cookie, within a minute and once.
    Ready { code: String },
    /// Why signing in failed, as a code that the login page explains.
    Failed { error: String },
}

/// From `GET /api/auth/desktop/import`: whether the sign-in page offers to import the web
/// version's database, and the import that waits for its GitHub account.
#[derive(Debug, Deserialize, Serialize, Type)]
pub struct DesktopImportStatus {
    /// Only while no GitHub account owns the app.
    pub offered: bool,
    pub imported: Option<ImportedVault>,
}

/// An imported database's user, whose GitHub account must sign in next.
#[derive(Debug, Deserialize, Serialize, Type)]
pub struct ImportedVault {
    pub name: Option<String>,
}

impl From<repovault_core::PendingImport> for ImportedVault {
    /// Leaves out the GitHub ID, which the sign-in page doesn't show.
    fn from(pending: repovault_core::PendingImport) -> Self {
        Self { name: pending.name }
    }
}

/// The body of `POST /api/auth/desktop/complete`.
#[derive(Debug, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSignInCompletion {
    pub login_id: String,
    pub code: String,
}
