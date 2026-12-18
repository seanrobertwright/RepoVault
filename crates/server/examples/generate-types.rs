//! Writes the API's types to `src/generated/api-types.ts`, for the UI:
//!
//!     cargo run -p repovault-server --example generate-types

use std::{fs, path::PathBuf};

use repovault_server::api::{
    ActionsValue, AddedProjectRepos, AddedRepo, AiSettingsChange, AiSettingsView, Analytics,
    Answer, ArtifactDownload, ArtifactList, Blob, BranchList, BranchProtection, Checks,
    CollaboratorAdded, CollaboratorChange, Collaborators, Collection, CollectionChanges,
    CollectionDetail, CollectionDetailPage, CollectionSummary, CollectionWithCount,
    CollectionsPage, CommitDetail, CommitList, ComparePage, ComparisonDetail, ComparisonList,
    Contributions, CreatedBranch, DeletedFile, DesktopImportStatus, DesktopSignInCompletion,
    DesktopSignInStarted, DesktopSignInStatus, EnvironmentList, ErrorBody, FileChange,
    FileDeletion, Finding, FollowedUser, FollowedUsers, Followers, Fork, ForkSync, ForkSynced,
    GitHubProjects, GitHubRepoName, GraphData, Health, InstanceSettings, InstanceSettingsChange,
    InstanceSettingsRefusal, IssueList, IssueUpdate, JobList, JobLog, NewBranch, NewCollection,
    NewCollectionRepo, NewComment, NewComparison, NewFollowedUser, NewIssue, NewProject,
    NewProjectRepos, NewRepoCollection, NewRepoTag, NewScan, NewTag, NotificationList,
    PermissionNeeded, Project, ProjectChanges, ProjectDetail, ProjectDetailPage, ProjectExport,
    ProjectRepo, ProjectRepoChanges, ProjectRepoOrder, ProjectRepoRemoval, ProjectWithRepos,
    ProjectsPage, Question, RateLimited, ReadAll, RepoBranchesPage, RepoCommitsPage, RepoDetails,
    RepoFilePage, RepoOverviewPage, RepoSettingsChange, RepoTag, Report, ReportProgress,
    ReportSummary, RunChange, RunnerList, SavedComparison, SavedFile, ScanStarted, SearchResults,
    SecretList, SecurityOverview, Session, Spend, Starred, StarsAndForks, Stats, Success,
    TagWithCount, ThreadRead, Tree, UnreadCount, UsageStats, UserList, UserProfile, VariableList,
    Wiki, WorkflowDispatch, WorkflowList, WorkflowRunList,
};
use repovault_server::api::{
    Contents, DashboardPage, Dismissal, Feedback, GitHubInfo, NewFeedback, NotesChange, Readme,
    RecommendedRepo, RepoDetailPage, RepoList, ReposPage, SavedNotes, SavedSuggestion,
    SuggestedRepo, Thumbnail,
};
use repovault_server::api::{
    CreatedPullRequest, CreatedReply, CreatedReviewComment, Merge, Merged, NewPullRequest,
    NewPullRequestPage, NewReply, NewReviewComment, PullDetail, PullFile, PullList, Review,
    ReviewComment, ReviewSubmission, StateChange, StateChanged, SubmittedReview,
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
        .register::<DesktopImportStatus>()
        .register::<DesktopSignInCompletion>()
        .register::<DesktopSignInStarted>()
        .register::<DesktopSignInStatus>()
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
        .register::<UsageStats>()
        .register::<Spend>()
        .register::<Question>()
        .register::<Answer>()
        .register::<IssueList>()
        .register::<NewIssue>()
        .register::<IssueUpdate>()
        .register::<NewComment>()
        .register::<NewScan>()
        .register::<ScanStarted>()
        .register::<ReportSummary>()
        .register::<Report>()
        .register::<ReportProgress>()
        .register::<Finding>()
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
        .register::<SavedSuggestion>()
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
        .register::<NewPullRequestPage>();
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
