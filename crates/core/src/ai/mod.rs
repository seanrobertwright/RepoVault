//! Each user's AI settings, and what their AI calls cost.
//!
//! Every query names the user, so nobody reads or spends another user's key or usage.

mod settings;
mod usage;

pub use settings::AiSettings;
pub use usage::{UsageRange, UsageRecord, UsageStats, UsageTotals};
