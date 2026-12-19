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

pub use repovault_core::imports::{
    FollowingImported, FollowingRefused, ImportStats, ImportedRepo, ReleaseImport, ReleaseStats,
    ReleasesImported, ReposImported, SingleImport,
};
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
pub use repovault_core::pulls::{
    CreatedPullRequest, CreatedReply, CreatedReviewComment, Merge, Merged, NewPullRequest,
    NewPullRequestPage, NewReply, NewReviewComment, PullDetail, PullFile, PullList, Review,
    ReviewComment, ReviewSubmission, StateChange, StateChanged, SubmittedReview,
};
pub use repovault_core::repo_github::{Contents, GitHubInfo, Readme, Thumbnail};
pub use repovault_core::security::{
    ExportFormat, Finding, FindingReview, FindingReviewed, FindingStatus, NewScan, Report,
    ReportProgress, ReportSummary, Severity, SignOff, SignedOff,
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
    AddedRepo, ClassifyAccepted, Collection, CollectionCard, CollectionChanges, CollectionDetail,
    CollectionDetailPage, CollectionHeading, CollectionLink, CollectionPageRepo, CollectionRepo,
    CollectionSummary, CollectionWithCount, CollectionsPage, CommitType, GraphBranch,
    GraphCommitMeta, GraphData, GraphTag, NewCollection, NewCollectionRepo, NewRepoCollection,
    NewRepoTag, NewTag, NotificationSetting, PublicRepo, RepoCollectionCount, RepoInCollection,
    RepoTag, RepoTagCount, SavedRepo, SettingsChange, SyncAlreadyRunning, SyncJobStatus,
    SyncStarted, SyncStatus, Tag, TagSummary, TagWithCount, UserSettings,
};
pub use repovault_core::{
    AiSearch, AiSearchResult, AiSearchResults, AiSettingsChange, AiSettingsView, Answer,
    AnswerUsage, AuthType, CliProviderStatus, CliState, CliStatuses, DashboardPage, Dismissal,
    Feedback, Message, NewFeedback, NotesChange, ProviderDescriptor, Question, QuestionOptions,
    RecommendedRepo, RepoDetailPage, RepoList, ReposPage, Role, SavedNotes, SavedSuggestion, Spend,
    SuggestedRepo, UsageRecord, UsageStats, UsageTotals,
};
pub use repovault_core::{
    ChatEvent, ChatMessage, ChatRename, ChatSession, ChatSessionWithCount, ChatWithMessages,
    MessageCount, NewChat, ScoutPage, ScoutQuestion, ScoutSuggestion, SuggestionRepo,
};
pub use repovault_core::{
    RankedBy, RecommendedTrendingRepo, TimeWindow, TrendingAnswer, TrendingFilters, TrendingMeta,
    TrendingRepo, TrendingRepos, TrendingSort,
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

/// The instance settings, from `GET /api/settings/instance`. The answer to a change is the
/// same, after the change.
#[derive(Debug, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct InstanceSettings {
    /// Whether the signed-in user may change them.
    pub editable: bool,
    /// Why not, when they may not.
    pub read_only: Option<InstanceReadOnly>,
    pub searxng_url: TextSetting,
    pub claude_path: TextSetting,
    pub codex_path: TextSetting,
    pub gh_path: TextSetting,
    pub langfuse_base_url: TextSetting,
    pub langfuse_public_key: TextSetting,
    /// Never sent, once saved.
    pub langfuse_secret_key: SecretSetting,
    pub allowlist: AllowlistSetting,
}

#[derive(Debug, Deserialize, Serialize, Type)]
pub struct InstanceReadOnly {
    pub reason: ReadOnlyReason,
    /// What to tell the user.
    pub message: String,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ReadOnlyReason {
    /// The allowlist is empty, so it names nobody who may change them.
    EveryoneAllowed,
    /// The allowlist names more than one person.
    SeveralPeople,
    /// The allowlist names someone else.
    NotOnAllowlist,
    /// Only the desktop app's owner may change them.
    NotOwner,
}

/// A setting that is text.
#[derive(Debug, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TextSetting {
    /// `null` when it isn't set.
    pub value: Option<String>,
    /// An environment variable sets it, which wins over a saved value, so it can't be
    /// changed here.
    pub set_by_environment: bool,
}

/// A setting whose value is never sent back.
#[derive(Debug, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SecretSetting {
    pub is_set: bool,
    pub set_by_environment: bool,
}

#[derive(Debug, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AllowlistSetting {
    /// Numeric GitHub IDs, then logins in lower case. Empty lets everyone in.
    pub entries: Vec<String>,
    pub set_by_environment: bool,
}

/// The body of `PATCH /api/settings/instance`. A setting left out stays as it is, and
/// empty text removes its value.
#[derive(Debug, Default, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InstanceSettingsChange {
    #[serde(default)]
    pub searxng_url: Option<String>,
    #[serde(default)]
    pub claude_path: Option<String>,
    #[serde(default)]
    pub codex_path: Option<String>,
    #[serde(default)]
    pub gh_path: Option<String>,
    #[serde(default)]
    pub langfuse_base_url: Option<String>,
    #[serde(default)]
    pub langfuse_public_key: Option<String>,
    #[serde(default)]
    pub langfuse_secret_key: Option<String>,
    /// GitHub logins and numeric IDs.
    #[serde(default)]
    pub allowlist: Option<Vec<String>>,
    /// The user saw the warning of a refusal with `signs_you_out` or
    /// `makes_settings_read_only`, and saves anyway.
    #[serde(default)]
    pub confirmed: bool,
}

/// The body of a refused change to the instance settings.
#[derive(Debug, Deserialize, Serialize, Type)]
pub struct InstanceSettingsRefusal {
    /// What to tell the user.
    pub error: String,
    pub code: RefusalCode,
    /// The setting it is about, if it is about one.
    pub field: Option<InstanceField>,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum RefusalCode {
    /// The body isn't a change. `400`.
    InvalidRequest,
    /// A value isn't what the setting needs. `400`.
    InvalidValue,
    /// An environment variable sets the setting. `409`.
    SetByEnvironment,
    /// The user may not change the settings. `403`.
    ReadOnly,
    /// The new allowlist would sign the user out. Send it again with `confirmed`. `409`.
    SignsYouOut,
    /// The new allowlist would leave the user unable to change the settings. Send it
    /// again with `confirmed`. `409`.
    MakesSettingsReadOnly,
    /// An empty allowlist isn't allowed on a server that other computers can reach. `400`.
    OpensToEveryone,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum InstanceField {
    SearxngUrl,
    ClaudePath,
    CodexPath,
    GhPath,
    LangfuseBaseUrl,
    LangfusePublicKey,
    LangfuseSecretKey,
    Allowlist,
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
