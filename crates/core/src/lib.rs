//! RepoVault's domain logic and database. The web server and the desktop app share them.

mod allowlist;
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

pub use allowlist::{Allowlist, InvalidEntry};
pub use data_dir::DataDir;
pub use database::Database;
pub use error::Error;
pub use fields::{FieldKey, OldFieldKey};
pub use keys::MasterKey;
pub use sessions::{
    GitHubUser, SESSION_LIFETIME, SIGN_IN_CODE_LIFETIME, SessionToken, SignedIn, random_text,
};
