//! RepoVault's domain logic and database. The web server and the desktop app share them.

mod backup;
mod data_dir;
mod database;
pub mod date;
mod error;
mod fields;
mod keys;
mod migrations;
mod schema;
mod sessions;
mod tags;

pub use data_dir::DataDir;
pub use database::Database;
pub use error::Error;
pub use fields::{FieldKey, OldFieldKey};
pub use keys::MasterKey;
pub use sessions::{GitHubUser, SESSION_LIFETIME, SessionToken, SignedIn, random_text};
pub use tags::{NewRepoTag, NewTag, RepoTag, RepoTagCount, Tag, TagWithCount, Tagging, Untagging};

/// An opaque ID for a new row. The Prisma schema leaves IDs to the program.
pub(crate) fn new_id() -> String {
    let mut random = [0; 16];
    getrandom::fill(&mut random).expect("the system has random numbers");
    format!("c{}", hex::encode(random))
}
