use std::collections::BTreeMap;

use secrecy::SecretString;
use serde::Deserialize;
use specta::Type;

use crate::{Database, Error, FieldKey, date::Timestamp};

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
    /// hasn't saved a key or another provider since.
    pub moved_from_gemini_cli: bool,
    /// The provider that answers in Scout chat. Empty for `provider`.
    pub chat_provider: String,
}

/// What `PUT /api/settings/ai` takes. A field that is left out keeps its value. An empty
/// `apiKey` removes the saved key.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AiSettingsChange {
    pub provider: Option<String>,
    pub api_key: Option<String>,
    pub model: Option<String>,
    pub endpoint_url: Option<String>,
    pub features: Option<BTreeMap<String, bool>>,
    /// The provider that answers in Scout chat, such as Antigravity. Empty for the main
    /// provider.
    pub chat_provider: Option<String>,
}

impl Database {
    /// The user's AI settings.
    pub async fn ai_settings(&self, user_id: &str, key: &FieldKey) -> Result<AiSettings, Error> {
        type Row = (String, String, String, String, String, bool, String);
        let row: Option<Row> = sqlx::query_as(
            "SELECT provider, model, api_key, endpoint_url, features, moved_from_gemini_cli,
                    chat_provider
             FROM ai_settings WHERE user_id = ?",
        )
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?;
        let Some((
            provider,
            model,
            api_key,
            endpoint_url,
            features,
            moved_from_gemini_cli,
            chat_provider,
        )) = row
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
            chat_provider,
        })
    }

    /// Saves the fields the change has, in the user's own row, which it makes if there is
    /// none. Doesn't check them. Saving a key or a provider ends the request to enter a
    /// Gemini key.
    pub(crate) async fn save_ai_settings(
        &self,
        user_id: &str,
        change: &AiSettingsChange,
        key: &FieldKey,
    ) -> Result<(), Error> {
        let api_key = change.api_key.as_deref().map(|value| key.encrypt(value));
        let features = change
            .features
            .as_ref()
            .map(|features| serde_json::to_string(features).expect("a map of booleans is JSON"));
        sqlx::query(
            "INSERT INTO ai_settings
                 (user_id, provider, model, api_key, endpoint_url, features, updated_at,
                  chat_provider)
             VALUES (?1, coalesce(?2, 'none'), coalesce(?3, ''), coalesce(?4, ''),
                     coalesce(?5, ''), coalesce(?6, '{}'), ?7, coalesce(?8, ''))
             ON CONFLICT (user_id) DO UPDATE SET
                 provider = coalesce(?2, provider),
                 model = coalesce(?3, model),
                 api_key = coalesce(?4, api_key),
                 endpoint_url = coalesce(?5, endpoint_url),
                 features = coalesce(?6, features),
                 chat_provider = coalesce(?8, chat_provider),
                 moved_from_gemini_cli =
                     iif(?2 IS NULL AND ?4 IS NULL, moved_from_gemini_cli, 0),
                 updated_at = ?7",
        )
        .bind(user_id)
        .bind(&change.provider)
        .bind(&change.model)
        .bind(api_key)
        .bind(&change.endpoint_url)
        .bind(features)
        .bind(Timestamp::now())
        .bind(&change.chat_provider)
        .execute(self.pool())
        .await?;
        Ok(())
    }
}
