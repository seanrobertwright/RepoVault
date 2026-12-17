use std::collections::BTreeMap;

use secrecy::SecretString;

use crate::{Database, Error, FieldKey};

/// A user's choice of AI provider, as saved. A user who saved nothing has the provider
/// `none`.
#[derive(Debug, Default)]
pub struct AiSettings {
    pub provider: String,
    pub model: String,
    /// `None` when there is none, or when it can't be decrypted.
    pub api_key: Option<SecretString>,
    /// Empty for the provider's own address.
    pub endpoint_url: String,
    /// Features the user turned on or off. A feature that isn't here is on.
    pub features: BTreeMap<String, bool>,
    /// The user was on the Gemini CLI provider, which became Gemini with an API key, and
    /// hasn't saved a key since.
    pub moved_from_gemini_cli: bool,
}

impl Database {
    /// The user's AI settings.
    pub async fn ai_settings(&self, user_id: &str, key: &FieldKey) -> Result<AiSettings, Error> {
        let row: Option<(String, String, String, String, String, bool)> = sqlx::query_as(
            "SELECT provider, model, api_key, endpoint_url, features, moved_from_gemini_cli
             FROM ai_settings WHERE user_id = ?",
        )
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?;
        let Some((provider, model, api_key, endpoint_url, features, moved_from_gemini_cli)) = row
        else {
            return Ok(AiSettings {
                provider: "none".to_owned(),
                ..AiSettings::default()
            });
        };
        Ok(AiSettings {
            provider,
            model,
            api_key: key.decrypt(&api_key),
            endpoint_url,
            // A damaged value counts as no choices, as it did in the Next.js version.
            features: serde_json::from_str(&features).unwrap_or_default(),
            moved_from_gemini_cli,
        })
    }
}
