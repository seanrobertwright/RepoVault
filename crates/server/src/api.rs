//! The requests and responses of the API. The UI's types in `src/generated/api-types.ts`
//! are generated from these, so list each new one in `examples/generate-types.rs`.

use serde::{Deserialize, Serialize};
use specta::Type;

/// The body of an error response from `/api`.
#[derive(Debug, Deserialize, Serialize, Type)]
pub struct ErrorBody {
    pub error: String,
}

#[derive(Debug, Deserialize, Serialize, Type)]
pub struct Health {
    pub status: HealthStatus,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum HealthStatus {
    Ok,
    Unavailable,
}
