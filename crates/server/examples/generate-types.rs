//! Writes the API's types to `src/generated/api-types.ts`, for the UI:
//!
//!     cargo run -p repovault-server --example generate-types

use std::{fs, path::PathBuf};

use repovault_server::api::{
    AddedRepo, Blob, BranchList, Checks, Collection, CollectionChanges, CollectionDetail,
    CollectionDetailPage, CollectionSummary, CollectionWithCount, CollectionsPage, CommitDetail,
    CommitList, DesktopSignInCompletion, DesktopSignInStarted, DesktopSignInStatus, ErrorBody,
    GraphData, Health, NewCollection, NewCollectionRepo, NewRepoCollection, NewRepoTag, NewTag,
    RepoBranchesPage, RepoCommitsPage, RepoDetails, RepoFilePage, RepoOverviewPage, RepoTag,
    SearchResults, Session, StarsAndForks, Stats, Success, TagWithCount, Tree, Wiki,
};
use repovault_server::api::{
    ChangeFailure, Contents, DashboardPage, Dismissal, Feedback, Fork, GitHubInfo, NewFeedback,
    NotesChange, Readme, RecommendedRepo, RepoByFullName, RepoDetailPage, RepoList, ReposPage,
    SavedNotes, SavedSuggestion, StarState, SuggestedRepo, Thumbnail,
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
        .register::<StarState>()
        .register::<RepoByFullName>()
        .register::<Fork>()
        .register::<ChangeFailure>()
        .register::<NewFeedback>()
        .register::<Feedback>()
        .register::<RecommendedRepo>()
        .register::<Dismissal>()
        .register::<SuggestedRepo>()
        .register::<SavedSuggestion>()
        .register::<GraphData>();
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
