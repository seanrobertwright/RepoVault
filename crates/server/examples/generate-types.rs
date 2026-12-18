//! Writes the API's types to `src/generated/api-types.ts`, for the UI:
//!
//!     cargo run -p repovault-server --example generate-types

use std::{fs, path::PathBuf};

use repovault_server::api::{
    ActionsValue, AddedRepo, AiSettingsChange, AiSettingsView, Analytics, Answer, ArtifactDownload,
    ArtifactList, Blob, BranchList, Checks, Collection, CollectionChanges, CollectionDetail,
    CollectionDetailPage, CollectionSummary, CollectionWithCount, CollectionsPage, CommitDetail,
    CommitList, Contributions, DesktopSignInCompletion, DesktopSignInStarted, DesktopSignInStatus,
    EnvironmentList, ErrorBody, Finding, FollowedUser, FollowedUsers, Followers, GraphData, Health,
    IssueList, IssueUpdate, JobList, JobLog, NewCollection, NewCollectionRepo, NewComment,
    NewFollowedUser, NewIssue, NewRepoCollection, NewRepoTag, NewScan, NewTag, NotificationList,
    Projects, Question, ReadAll, RepoBranchesPage, RepoCommitsPage, RepoDetails, RepoFilePage,
    RepoOverviewPage, RepoTag, Report, ReportProgress, ReportSummary, RunChange, RunnerList,
    ScanStarted, SearchResults, SecretList, SecurityOverview, Session, Spend, StarsAndForks, Stats,
    Success, TagWithCount, ThreadRead, Tree, UnreadCount, UsageStats, UserList, UserProfile,
    VariableList, Wiki, WorkflowDispatch, WorkflowList, WorkflowRunList,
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
        .register::<ErrorBody>()
        .register::<Health>()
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
        .register::<Projects>()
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
        .register::<VariableList>();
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
