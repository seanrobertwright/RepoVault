//! RepoVault's domain logic and database. The web server and the desktop app share them.

pub mod actions;
mod ai;
mod allowlist;
mod backup;
mod chat;
mod classify;
pub mod code;
mod collections;
mod comparisons;
mod data_dir;
mod database;
pub mod date;
mod error;
mod fields;
pub mod github;
mod graph;
mod import;
pub mod imports;
pub mod insights;
mod instance_settings;
pub mod issues;
mod keys;
pub mod layout;
pub mod manage;
mod migrations;
mod notification_setting;
pub mod notifications;
pub mod people;
mod projects;
pub mod pulls;
mod recommendations;
pub mod repo_github;
mod repos;
mod saved_repos;
mod schema;
pub mod security;
mod sessions;
mod shutdown;
mod sync;
mod tags;
mod trending;
mod user_settings;
mod work;

pub use ai::{
    ANSWER_TIME_LIMIT, Ai, AiConfig, AiSearch, AiSearchError, AiSearchResult, AiSearchResults,
    AiSettings, AiSettingsChange, AiSettingsView, Answer, AnswerError, AnswerUsage, AuthType,
    ChatEvent, ChatEvents, CliConfig, CliError, CliLimits, CliPolicy, CliProgram,
    CliProviderStatus, CliState, CliStatuses, DefaultKeys, DeploymentMode, EmbeddingSearch,
    INVALID_ENDPOINT, LangfuseSettings, Message, PROVIDERS, ProviderDescriptor, ProviderError,
    Question, QuestionOptions, ReplyError, Role, SaveError, ScoutPage, ScoutQuestion,
    ScoutSuggestion, Spend, SuggestionRepo, UsageRange, UsageRecord, UsageStats, UsageTotals,
    available_providers, is_allowed_endpoint, run_agy_helper,
};
pub use allowlist::{Allowlist, InvalidEntry};
pub use chat::{
    ChatMessage, ChatRename, ChatRole, ChatSession, ChatSessionWithCount, ChatWithMessages,
    MessageCount, NEW_CHAT_TITLE, NewChat,
};
pub use classify::{CLASSIFYING_VERSION, ClassifyAccepted, ClassifyStart, CommitType};
pub use collections::{
    AddedRepo, Change, Collection, CollectionCard, CollectionChanges, CollectionDetail,
    CollectionDetailPage, CollectionDraft, CollectionHeading, CollectionLink, CollectionPageRepo,
    CollectionRepo, CollectionSummary, CollectionWithCount, CollectionsPage, NewCollection,
    NewCollectionRepo, NewRepoCollection, RepoCollectionCount, RepoInCollection, TagSummary,
};
pub use comparisons::{
    ComparableRepo, ComparePage, ComparedRepo, ComparedRepoName, Comparison, ComparisonDetail,
    ComparisonHeading, ComparisonList, ComparisonSummary, NewComparison, SavedComparison,
    is_github_repo_id,
};
pub use data_dir::DataDir;
pub use database::Database;
pub use error::Error;
pub use fields::{FieldKey, OldFieldKey};
pub use graph::{GraphBranch, GraphCommitMeta, GraphData, GraphTag};
pub use import::PendingImport;
pub use instance_settings::{
    Changed, Editors, InstanceChange, InstanceSetting, ReadOnly, Standing, Warning,
};
pub use keys::MasterKey;
pub use notification_setting::NotificationSetting;
pub use projects::{
    AddRefused, Added, AddedProjectRepos, ExportedRepo, NewProject, NewProjectRepo,
    NewProjectRepos, PreviewLink, PreviewRepo, Project, ProjectCard, ProjectChange, ProjectChanges,
    ProjectDetail, ProjectDetailPage, ProjectExport, ProjectForExport, ProjectHeading, ProjectLink,
    ProjectPageLink, ProjectPageRepo, ProjectRefusal, ProjectRepo, ProjectRepoChanges,
    ProjectRepoCount, ProjectRepoDetails, ProjectRepoOrder, ProjectRepoRemoval, ProjectWithRepos,
    ProjectsPage, RepoStatus, add_repos_to_project,
};
pub use recommendations::{Dismissal, Feedback, NewFeedback, RecommendedRepo};
pub use repos::{PublicRepo, SavedRepo};
pub use saved_repos::{
    DashboardPage, ListedRepo, MOST_LISTED, NotesChange, RepoCard, RepoCollectionLink, RepoDetail,
    RepoDetailPage, RepoFilter, RepoList, ReposPage, SavedNotes, SavedSuggestion, SuggestedRepo,
    Suggestion,
};
pub use sessions::{
    GitHubUser, SESSION_LIFETIME, SIGN_IN_CODE_LIFETIME, SessionToken, SignedIn, random_text,
};
pub use shutdown::{QUIT_TIME_LIMIT, Running, Shutdown};
pub use sync::{SyncAlreadyRunning, SyncJobStatus, SyncStart, SyncStarted, SyncStatus};
pub use tags::{NewRepoTag, NewTag, RepoTag, RepoTagCount, Tag, TagWithCount, Tagging, Untagging};
pub use trending::{
    DAILY_LIMIT_REACHED, InvalidTrendingQuery, RankedBy, RecommendedTrendingRepo,
    TRENDING_KEPT_FOR, TimeWindow, TrendingAnswer, TrendingCache, TrendingFilters, TrendingMeta,
    TrendingQuery, TrendingRepo, TrendingRepos, TrendingSort, TrendingSources, trending,
};
pub use user_settings::{InvalidSetting, SettingsChange, UserSettings};
pub use work::{EndedWork, Outcome, RunningWork, SyncOutcome, WorkEnded, WorkKind};

/// Text that is missing when it is empty, as `||` treats it in JavaScript and as the
/// Next.js handlers treated their parameters.
pub fn non_empty<T: AsRef<str>>(text: Option<T>) -> Option<T> {
    text.filter(|text| !text.as_ref().is_empty())
}

/// An opaque ID for a new row. The Prisma schema leaves IDs to the program.
pub(crate) fn new_id() -> String {
    let mut random = [0; 16];
    getrandom::fill(&mut random).expect("the system has random numbers");
    format!("c{}", hex::encode(random))
}
