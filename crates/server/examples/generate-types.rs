//! Writes the API's types to `src/generated/api-types.ts`, for the UI:
//!
//!     cargo run -p repovault-server --example generate-types

use std::{fs, path::PathBuf};

use repovault_server::api::Contents;
use repovault_server::api::CreatedPullRequest;
use repovault_server::api::TrendingAnswer;
use repovault_server::api::{
    ActionsValue, AddedProjectRepos, AddedRepo, AiSearch, AiSearchResults, AiSettingsChange,
    AiSettingsView, Analytics, Answer, ArtifactDownload, ArtifactList, Blob, BranchList,
    BranchProtection, ChatEvent, ChatRename, ChatSession, ChatSessionWithCount, ChatWithMessages,
    Checks, ClassifyAccepted, CollaboratorAdded, CollaboratorChange, Collaborators, Collection,
    CollectionChanges, CollectionDetail, CollectionDetailPage, CollectionSummary,
    CollectionWithCount, CollectionsPage, CommitDetail, CommitList, CommitType, ComparePage,
    ComparisonDetail, ComparisonList, Contributions, CreatedBranch, CreatedReply,
    CreatedReviewComment, DashboardPage, DeletedFile, DesktopImportStatus, DesktopSignInCompletion,
    DesktopSignInStarted, DesktopSignInStatus, Dismissal, EnvironmentList, ErrorBody, ExportFormat,
    Feedback, FileChange, FileDeletion, Finding, FindingReview, FindingReviewed, FollowedUser,
    FollowedUsers, Followers, Fork, ForkSync, ForkSynced, GitHubInfo, GitHubProjects,
    GitHubRepoName, GraphData, Health, InstanceSettings, InstanceSettingsChange,
    InstanceSettingsRefusal, IssueList, IssueUpdate, JobList, JobLog, Merge, Merged, NewBranch,
    NewChat, NewCollection, NewCollectionRepo, NewComment, NewComparison, NewFeedback,
    NewFollowedUser, NewIssue, NewProject, NewProjectRepos, NewPullRequest, NewPullRequestPage,
    NewReply, NewRepoCollection, NewRepoTag, NewReviewComment, NewScan, NewTag, NotesChange,
    NotificationList, PermissionNeeded, Project, ProjectChanges, ProjectDetail, ProjectDetailPage,
    ProjectExport, ProjectRepo, ProjectRepoChanges, ProjectRepoOrder, ProjectRepoRemoval,
    ProjectWithRepos, ProjectsPage, PullDetail, PullFile, PullList, Question, RateLimited, ReadAll,
    Readme, RecommendedRepo, RepoBranchesPage, RepoCommitsPage, RepoDetailPage, RepoDetails,
    RepoFilePage, RepoList, RepoOverviewPage, RepoSettingsChange, RepoTag, Report, ReportProgress,
    ReportSummary, ReposPage, Review, ReviewComment, ReviewSubmission, RunChange, RunnerList,
    SavedComparison, SavedFile, SavedNotes, SavedSuggestion, ScanStarted, ScoutPage, ScoutQuestion,
    SearchResults, SecretList, SecurityOverview, Session, SettingsChange, SignOff, SignedOff,
    Spend, Starred, StarsAndForks, StateChange, StateChanged, Stats, SubmittedReview, Success,
    SuggestedRepo, SyncAlreadyRunning, SyncStarted, SyncStatus, TagWithCount, ThreadRead,
    Thumbnail, Tree, UnreadCount, UsageStats, UserList, UserProfile, UserSettings, VariableList,
    Wiki, WorkflowDispatch, WorkflowList, WorkflowRunList,
};
use repovault_server::api::{CliProviderStatus, CliState, CliStatuses, NotificationSetting};
use repovault_server::api::{
    FollowingImported, FollowingRefused, ImportedRepo, ReleaseImport, ReleasesImported,
    ReposImported, SingleImport,
};
use specta::Types;
use specta_typescript::Typescript;

fn main() {
    fs::write(file(), generate()).expect("the file can be written");
}

fn file() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../src/generated/api-types.ts")
}

/// Types that these use are included too.
fn generate() -> String {
    let types = Types::default()
        .register::<DesktopSignInCompletion>()
        .register::<DesktopSignInStarted>()
        .register::<DesktopSignInStatus>()
        .register::<DesktopImportStatus>()
        .register::<ErrorBody>()
        .register::<Health>()
        .register::<InstanceSettings>()
        .register::<InstanceSettingsChange>()
        .register::<InstanceSettingsRefusal>()
        .register::<Session>()
        .register::<Success>()
        .register::<NewTag>()
        .register::<TagWithCount>()
        .register::<NewRepoTag>()
        .register::<RepoTag>()
        .register::<CollectionWithCount>()
        .register::<NewCollection>()
        .register::<Collection>()
        .register::<CollectionDetail>()
        .register::<CollectionChanges>()
        .register::<NewCollectionRepo>()
        .register::<AddedRepo>()
        .register::<CollectionSummary>()
        .register::<NewRepoCollection>()
        .register::<CollectionsPage>()
        .register::<CollectionDetailPage>()
        .register::<RepoDetails>()
        .register::<Tree>()
        .register::<Blob>()
        .register::<BranchList>()
        .register::<CommitList>()
        .register::<CommitDetail>()
        .register::<Checks>()
        .register::<Stats>()
        .register::<Wiki>()
        .register::<StarsAndForks>()
        .register::<SearchResults>()
        .register::<RepoOverviewPage>()
        .register::<RepoFilePage>()
        .register::<RepoBranchesPage>()
        .register::<RepoCommitsPage>()
        .register::<GraphData>()
        .register::<AiSettingsView>()
        .register::<AiSettingsChange>()
        .register::<CliStatuses>()
        .register::<CliProviderStatus>()
        .register::<CliState>()
        .register::<UsageStats>()
        .register::<Spend>()
        .register::<Question>()
        .register::<Answer>()
        .register::<AiSearch>()
        .register::<AiSearchResults>()
        .register::<IssueList>()
        .register::<NewIssue>()
        .register::<IssueUpdate>()
        .register::<NewComment>()
        .register::<NewScan>()
        .register::<ScanStarted>()
        .register::<ReportSummary>()
        .register::<Report>()
        .register::<ReportProgress>()
        .register::<ExportFormat>()
        .register::<Finding>()
        .register::<FindingReview>()
        .register::<FindingReviewed>()
        .register::<SignOff>()
        .register::<SignedOff>()
        .register::<NotificationList>()
        .register::<UnreadCount>()
        .register::<ThreadRead>()
        .register::<ReadAll>()
        .register::<FollowedUsers>()
        .register::<FollowedUser>()
        .register::<NewFollowedUser>()
        .register::<UserList>()
        .register::<UserProfile>()
        .register::<Followers>()
        .register::<Contributions>()
        .register::<Analytics>()
        .register::<SecurityOverview>()
        .register::<GitHubProjects>()
        .register::<WorkflowList>()
        .register::<WorkflowRunList>()
        .register::<RunChange>()
        .register::<JobList>()
        .register::<ArtifactList>()
        .register::<JobLog>()
        .register::<ArtifactDownload>()
        .register::<WorkflowDispatch>()
        .register::<EnvironmentList>()
        .register::<RunnerList>()
        .register::<SecretList>()
        .register::<ActionsValue>()
        .register::<VariableList>()
        .register::<RateLimited>()
        .register::<PermissionNeeded>()
        .register::<RepoSettingsChange>()
        .register::<Collaborators>()
        .register::<CollaboratorChange>()
        .register::<CollaboratorAdded>()
        .register::<BranchProtection>()
        .register::<NewBranch>()
        .register::<CreatedBranch>()
        .register::<FileChange>()
        .register::<SavedFile>()
        .register::<FileDeletion>()
        .register::<DeletedFile>()
        .register::<GitHubRepoName>()
        .register::<Fork>()
        .register::<ForkSync>()
        .register::<ForkSynced>()
        .register::<Starred>()
        .register::<ProjectWithRepos>()
        .register::<NewProject>()
        .register::<Project>()
        .register::<ProjectDetail>()
        .register::<ProjectChanges>()
        .register::<ProjectExport>()
        .register::<NewProjectRepos>()
        .register::<ProjectRepo>()
        .register::<AddedProjectRepos>()
        .register::<ProjectRepoRemoval>()
        .register::<ProjectRepoChanges>()
        .register::<ProjectRepoOrder>()
        .register::<ProjectsPage>()
        .register::<ProjectDetailPage>()
        .register::<ComparisonList>()
        .register::<NewComparison>()
        .register::<SavedComparison>()
        .register::<ComparisonDetail>()
        .register::<ComparePage>()
        .register::<RepoList>()
        .register::<ReposPage>()
        .register::<DashboardPage>()
        .register::<RepoDetailPage>()
        .register::<NotesChange>()
        .register::<SavedNotes>()
        .register::<Readme>()
        .register::<Contents>()
        .register::<GitHubInfo>()
        .register::<Thumbnail>()
        .register::<NewFeedback>()
        .register::<Feedback>()
        .register::<RecommendedRepo>()
        .register::<Dismissal>()
        .register::<SuggestedRepo>()
        .register::<ChatSessionWithCount>()
        .register::<NewChat>()
        .register::<ChatSession>()
        .register::<ChatWithMessages>()
        .register::<ChatRename>()
        .register::<ScoutQuestion>()
        .register::<ChatEvent>()
        .register::<ScoutPage>()
        .register::<SavedSuggestion>()
        .register::<ReposImported>()
        .register::<ReleaseImport>()
        .register::<ReleasesImported>()
        .register::<FollowingImported>()
        .register::<FollowingRefused>()
        .register::<SingleImport>()
        .register::<ImportedRepo>()
        .register::<PullList>()
        .register::<PullDetail>()
        .register::<PullFile>()
        .register::<ReviewComment>()
        .register::<Review>()
        .register::<NewPullRequest>()
        .register::<CreatedPullRequest>()
        .register::<NewReviewComment>()
        .register::<CreatedReviewComment>()
        .register::<NewReply>()
        .register::<CreatedReply>()
        .register::<ReviewSubmission>()
        .register::<SubmittedReview>()
        .register::<Merge>()
        .register::<Merged>()
        .register::<StateChange>()
        .register::<StateChanged>()
        .register::<NewPullRequestPage>()
        .register::<SyncStarted>()
        .register::<SyncAlreadyRunning>()
        .register::<ClassifyAccepted>()
        .register::<CommitType>()
        .register::<SyncStatus>()
        .register::<UserSettings>()
        .register::<SettingsChange>()
        .register::<NotificationSetting>()
        .register::<TrendingAnswer>();
    Typescript::default()
        .header("// Generated from crates/server/src/api.rs by `npm run generate:types`.\n")
        .export(&types, specta_serde::Format)
        .expect("every type has a TypeScript form")
}

#[test]
fn the_committed_file_is_up_to_date() {
    let committed = fs::read_to_string(file()).unwrap_or_default();
    assert!(
        committed == generate(),
        "src/generated/api-types.ts is out of date. Run `npm run generate:types`."
    );
}
