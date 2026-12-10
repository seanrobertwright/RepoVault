//! RepoVault's domain logic and database. The web server uses them, and the desktop app (#76)
//! will too.

mod data_dir;
mod database;
pub mod date;
mod error;
mod fields;
mod keys;

pub use data_dir::DataDir;
pub use database::Database;
pub use error::Error;
pub use fields::{FieldKey, OldFieldKey};
pub use keys::MasterKey;
