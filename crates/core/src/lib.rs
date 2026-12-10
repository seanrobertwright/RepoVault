//! RepoVault's domain logic and database, shared by the web server and the desktop app.

mod data_dir;
mod database;
pub mod date;
mod error;

pub use data_dir::DataDir;
pub use database::Database;
pub use error::Error;
