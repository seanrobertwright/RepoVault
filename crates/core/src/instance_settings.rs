//! The instance settings: how this installation works, for everyone who uses it. They are
//! the SearXNG address, the paths of the AI command-line tools, Langfuse, and the
//! allowlist. The allowlist is in `allowlist_entry`, and the others in `instance_setting`.
//!
//! Whether a value from an environment variable wins over a saved one, and whether a value
//! is well formed, is for the caller to decide. This module stores what it is given, and
//! decides who may change it.

use std::collections::BTreeMap;

use secrecy::SecretString;

use crate::{
    Allowlist, Database, Error, FieldKey,
    allowlist::{allows_user, replace},
};

/// A setting that `instance_setting` holds.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum InstanceSetting {
    /// The address of the SearXNG server that Scout searches the web with.
    SearxngUrl,
    /// Where the `claude` program is, when it isn't found by itself.
    ClaudePath,
    /// Where the `codex` program is, when it isn't found by itself.
    CodexPath,
    /// Where the `gh` program is, when it isn't found by itself.
    GhPath,
    /// The address of the Langfuse server that receives traces.
    LangfuseBaseUrl,
    LangfusePublicKey,
    /// Stored encrypted, and never shown again.
    LangfuseSecretKey,
}

impl InstanceSetting {
    pub const ALL: [Self; 7] = [
        Self::SearxngUrl,
        Self::ClaudePath,
        Self::CodexPath,
        Self::GhPath,
        Self::LangfuseBaseUrl,
        Self::LangfusePublicKey,
        Self::LangfuseSecretKey,
    ];

    /// Its name in `instance_setting.name`.
    fn name(self) -> &'static str {
        match self {
            Self::SearxngUrl => "searxng_url",
            Self::ClaudePath => "claude_path",
            Self::CodexPath => "codex_path",
            Self::GhPath => "gh_path",
            Self::LangfuseBaseUrl => "langfuse_base_url",
            Self::LangfusePublicKey => "langfuse_public_key",
            Self::LangfuseSecretKey => "langfuse_secret_key",
        }
    }

    /// Whether it is stored encrypted, and never shown.
    pub fn is_secret(self) -> bool {
        self == Self::LangfuseSecretKey
    }
}

/// Who may change the instance settings.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Editors {
    /// On the web, which has no administrator: the one person on the allowlist, and only
    /// while there is exactly one. A CLI path is a program the server runs and the
    /// Langfuse address receives prompts, so several people can't all be trusted with
    /// them. Spec #34, "Who may edit instance settings on the web".
    OnlyAllowedPerson,
    /// On desktop: the owner, always.
    Owner,
}

/// Why the instance settings can't be changed by someone.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReadOnly {
    /// The allowlist is empty, so it names nobody who may change them.
    EveryoneAllowed,
    /// The allowlist names more than one person.
    SeveralPeople,
    /// The allowlist names one person, but someone else.
    NotOnAllowlist,
    /// On desktop, only the owner may change them.
    NotOwner,
}

/// What the rule of [`Editors`] looks at, for one user.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Standing {
    /// How many entries the allowlist has.
    pub people_on_allowlist: u64,
    /// Whether the allowlist lets the user in. An empty one lets everyone in.
    pub on_allowlist: bool,
    /// Whether the user owns the desktop app.
    pub owner: bool,
}

impl Editors {
    /// Whether the user with this standing may change the instance settings.
    pub fn check(self, standing: Standing) -> Result<(), ReadOnly> {
        match self {
            Self::OnlyAllowedPerson => match standing.people_on_allowlist {
                0 => Err(ReadOnly::EveryoneAllowed),
                1 if standing.on_allowlist => Ok(()),
                1 => Err(ReadOnly::NotOnAllowlist),
                _ => Err(ReadOnly::SeveralPeople),
            },
            Self::Owner if standing.owner => Ok(()),
            Self::Owner => Err(ReadOnly::NotOwner),
        }
    }
}

/// A change to the instance settings. What it doesn't name stays as it is.
#[derive(Debug, Default)]
pub struct InstanceChange {
    /// The new values. `None` removes the saved value.
    pub values: BTreeMap<InstanceSetting, Option<String>>,
    /// The new allowlist.
    pub allowlist: Option<Allowlist>,
    /// The user has seen the warning that the change would end their session or leave
    /// them unable to change the settings again, and saves it anyway.
    pub confirmed: bool,
    /// Whether an empty allowlist may be saved. The web server allows one only when it
    /// listens on loopback.
    pub empty_allowlist_allowed: bool,
}

/// What came of a change.
#[derive(Debug, PartialEq, Eq)]
pub enum Changed {
    /// Saved. `ended` sessions ended because the new allowlist doesn't let their users in.
    Saved { ended: u64 },
    /// Nothing was saved, because the user may not change the settings.
    ReadOnly(ReadOnly),
    /// Nothing was saved, because the change needs the user's confirmation first.
    NeedsConfirmation(Warning),
    /// Nothing was saved, because an empty allowlist would let anyone with a GitHub
    /// account sign in, and that isn't allowed here.
    OpensToEveryone,
}

/// What a change to the allowlist would do to the person who makes it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Warning {
    /// The new list doesn't name the user's GitHub account, so their session ends.
    SignsYouOut,
    /// The user stays signed in, but can't change the instance settings afterwards.
    MakesSettingsReadOnly,
}

impl Database {
    /// The saved values. A secret that the key can't decrypt counts as not set.
    pub async fn instance_settings(
        &self,
        key: &FieldKey,
    ) -> Result<BTreeMap<InstanceSetting, SecretString>, Error> {
        let rows: Vec<(String, String)> =
            sqlx::query_as("SELECT name, value FROM instance_setting")
                .fetch_all(self.pool())
                .await?;
        Ok(rows
            .into_iter()
            .filter_map(|(name, value)| {
                let setting = InstanceSetting::ALL
                    .into_iter()
                    .find(|setting| setting.name() == name)?;
                let value = if setting.is_secret() {
                    key.decrypt(&value)?
                } else {
                    value.into()
                };
                Some((setting, value))
            })
            .collect())
    }

    /// Whether the user may change the instance settings.
    pub async fn may_change_instance_settings(
        &self,
        user_id: &str,
        editors: Editors,
    ) -> Result<Result<(), ReadOnly>, Error> {
        let mut connection = self.pool().acquire().await?;
        Ok(editors.check(standing(&mut connection, user_id).await?))
    }

    /// Saves a change that the user makes, when they may make it, in one transaction.
    /// A new allowlist ends the sessions of the people it doesn't let in. Secrets are
    /// encrypted with `key`.
    pub async fn change_instance_settings(
        &self,
        user_id: &str,
        editors: Editors,
        change: &InstanceChange,
        key: &FieldKey,
    ) -> Result<Changed, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        if let Err(read_only) = editors.check(standing(&mut transaction, user_id).await?) {
            return Ok(Changed::ReadOnly(read_only));
        }
        let mut ended = 0;
        if let Some(allowlist) = &change.allowlist {
            if allowlist.is_empty() && !change.empty_allowlist_allowed {
                return Ok(Changed::OpensToEveryone);
            }
            ended = replace(&mut transaction, allowlist).await?;
            let after = standing(&mut transaction, user_id).await?;
            let warning = if !after.on_allowlist {
                Some(Warning::SignsYouOut)
            } else if editors.check(after).is_err() {
                Some(Warning::MakesSettingsReadOnly)
            } else {
                None
            };
            if let Some(warning) = warning.filter(|_| !change.confirmed) {
                return Ok(Changed::NeedsConfirmation(warning));
            }
        }
        for (setting, value) in &change.values {
            match value {
                Some(value) => {
                    let stored = if setting.is_secret() {
                        key.encrypt(value)
                    } else {
                        value.clone()
                    };
                    sqlx::query(
                        "INSERT INTO instance_setting (name, value) VALUES (?1, ?2)
                         ON CONFLICT (name) DO UPDATE SET value = excluded.value",
                    )
                    .bind(setting.name())
                    .bind(stored)
                    .execute(&mut *transaction)
                    .await?;
                }
                None => {
                    sqlx::query("DELETE FROM instance_setting WHERE name = ?")
                        .bind(setting.name())
                        .execute(&mut *transaction)
                        .await?;
                }
            }
        }
        transaction.commit().await?;
        Ok(Changed::Saved { ended })
    }
}

/// The user's standing, as [`Editors::check`] reads it.
async fn standing(
    connection: &mut sqlx::SqliteConnection,
    user_id: &str,
) -> Result<Standing, Error> {
    // The owner is the GitHub account in `desktop_owner`, found as the allowlist finds
    // the user's: in `User.githubId` or in their linked GitHub account. The web server
    // never writes `desktop_owner`, so nobody owns it there.
    let (people, on_allowlist, owner): (i64, bool, bool) =
        sqlx::query_as(sqlx::AssertSqlSafe(format!(
            r#"SELECT (SELECT count(*) FROM allowlist_entry), {},
                      EXISTS (SELECT 1 FROM desktop_owner WHERE github_id IN (
                          SELECT githubId FROM "User" WHERE id = ?1
                          UNION ALL
                          SELECT providerAccountId FROM Account
                          WHERE userId = ?1 AND provider = 'github'))"#,
            allows_user("?1")
        )))
        .bind(user_id)
        .fetch_one(&mut *connection)
        .await?;
    Ok(Standing {
        people_on_allowlist: people.unsigned_abs(),
        on_allowlist,
        owner,
    })
}
