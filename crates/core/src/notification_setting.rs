//! Whether the desktop app tells a user, with a Windows notification, when long work ends
//! while they are in another window. Each user has their own, on until they turn it off.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{Database, Error};

/// What `GET` and `PUT /api/settings/notifications` send, and what `PUT` takes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NotificationSetting {
    pub enabled: bool,
}

impl Database {
    /// The user's setting: on, unless they turned it off.
    pub async fn notification_setting(&self, user_id: &str) -> Result<NotificationSetting, Error> {
        let enabled: Option<bool> =
            sqlx::query_scalar("SELECT enabled FROM notification_setting WHERE user_id = ?")
                .bind(user_id)
                .fetch_optional(self.pool())
                .await?;
        Ok(NotificationSetting {
            enabled: enabled.unwrap_or(true),
        })
    }

    /// Saves the user's setting.
    pub async fn change_notification_setting(
        &self,
        user_id: &str,
        setting: NotificationSetting,
    ) -> Result<(), Error> {
        sqlx::query(
            "INSERT INTO notification_setting (user_id, enabled) VALUES (?, ?) \
             ON CONFLICT (user_id) DO UPDATE SET enabled = excluded.enabled",
        )
        .bind(user_id)
        .bind(setting.enabled)
        .execute(self.pool())
        .await?;
        Ok(())
    }
}
