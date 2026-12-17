//! `/api/settings/instance`: the Settings → Instance page reads and changes how this
//! installation works. On the web, an environment variable wins over a saved value, and
//! only the one person on the allowlist may change anything (see [`Editors`]).

use std::{collections::BTreeMap, path::Path, sync::Arc};

use axum::{
    Json,
    body::Bytes,
    extract::State,
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use repovault_core::{
    Allowlist, Changed, Database, Editors, FieldKey, InstanceChange, InstanceSetting, ReadOnly,
    Warning,
};
use secrecy::{ExposeSecret, SecretString};
use url::Url;

use crate::{
    api::{
        AllowlistSetting, ErrorBody, InstanceField, InstanceReadOnly, InstanceSettings,
        InstanceSettingsChange, InstanceSettingsRefusal, ReadOnlyReason, RefusalCode,
        SecretSetting, TextSetting,
    },
    cookies,
    sign_in::SESSION_COOKIE,
};

/// What the instance settings need from the program that serves them.
pub struct Instance {
    /// Encrypts the Langfuse secret.
    pub field_key: FieldKey,
    pub environment: Environment,
    /// Whether the allowlist may be saved empty, which lets anyone in. The web server
    /// allows it only when it listens on loopback.
    pub empty_allowlist_allowed: bool,
}

/// The instance settings that environment variables set. Each wins over a saved value.
#[derive(Default)]
pub struct Environment {
    pub values: BTreeMap<InstanceSetting, SecretString>,
    /// Whether `AUTH_ALLOWED_GITHUB_LOGINS` sets the allowlist. The server then saves it
    /// as the allowlist each time it starts.
    pub allowlist: bool,
}

/// The variable that sets a setting.
pub fn variable(setting: InstanceSetting) -> &'static str {
    match setting {
        InstanceSetting::SearxngUrl => "SEARXNG_URL",
        InstanceSetting::ClaudePath => "REPOVAULT_CLAUDE_PATH",
        InstanceSetting::CodexPath => "REPOVAULT_CODEX_PATH",
        InstanceSetting::GhPath => "REPOVAULT_GH_PATH",
        InstanceSetting::LangfuseBaseUrl => "LANGFUSE_BASE_URL",
        InstanceSetting::LangfusePublicKey => "LANGFUSE_PUBLIC_KEY",
        InstanceSetting::LangfuseSecretKey => "LANGFUSE_SECRET_KEY",
    }
}

/// The longest value a setting may have.
const LONGEST: usize = 2048;

/// Checks the form of a value, and returns it without the spaces around it. `Err` says
/// what the setting must be. Whether a path leads to a program is [`check_program`]'s
/// question, because only a saved path must exist already.
pub fn check(setting: InstanceSetting, value: &str) -> Result<String, &'static str> {
    let value = value.trim();
    let expected = expected(setting);
    if value.is_empty() || value.len() > LONGEST || value.chars().any(char::is_control) {
        return Err(expected);
    }
    let fits = match setting {
        InstanceSetting::SearxngUrl | InstanceSetting::LangfuseBaseUrl => is_web_address(value),
        InstanceSetting::ClaudePath | InstanceSetting::CodexPath | InstanceSetting::GhPath => {
            Path::new(value).is_absolute()
        }
        InstanceSetting::LangfusePublicKey | InstanceSetting::LangfuseSecretKey => {
            !value.contains(char::is_whitespace)
        }
    };
    fits.then(|| value.to_owned()).ok_or(expected)
}

/// What a setting must be, to finish "It must be …".
fn expected(setting: InstanceSetting) -> &'static str {
    match setting {
        InstanceSetting::SearxngUrl | InstanceSetting::LangfuseBaseUrl => {
            "an http or https address, such as http://localhost:8888"
        }
        InstanceSetting::ClaudePath | InstanceSetting::CodexPath | InstanceSetting::GhPath => {
            "the full path of the program, such as /usr/local/bin/claude or C:\\Tools\\claude.exe"
        }
        InstanceSetting::LangfusePublicKey | InstanceSetting::LangfuseSecretKey => {
            "a key without spaces"
        }
    }
}

/// An http or https address, without a user name or a password, a query or a fragment.
fn is_web_address(value: &str) -> bool {
    Url::parse(value).is_ok_and(|url| {
        matches!(url.scheme(), "http" | "https")
            && url.host_str().is_some_and(|host| !host.is_empty())
            && url.username().is_empty()
            && url.password().is_none()
            && url.query().is_none()
            && url.fragment().is_none()
    })
}

/// Whether a path leads to a file the server can see.
async fn check_program(path: &str) -> bool {
    tokio::fs::metadata(path)
        .await
        .is_ok_and(|metadata| metadata.is_file())
}

/// What the handlers share.
#[derive(Clone)]
pub(crate) struct InstanceState {
    pub database: Database,
    pub instance: Arc<Instance>,
    pub editors: Editors,
}

/// The ID of the signed-in user, or the answer to give when nobody is.
async fn signed_in(database: &Database, headers: &HeaderMap) -> Result<String, Response> {
    let Some(token) = cookies::read(headers, SESSION_COOKIE) else {
        return Err(unauthorized());
    };
    match database.find_session(token).await {
        Ok(Some(signed_in)) => Ok(signed_in.user_id),
        Ok(None) => Err(unauthorized()),
        Err(error) => Err(server_error(&error)),
    }
}

/// `GET /api/settings/instance`.
pub(crate) async fn read(State(state): State<InstanceState>, headers: HeaderMap) -> Response {
    let user_id = match signed_in(&state.database, &headers).await {
        Ok(user_id) => user_id,
        Err(response) => return response,
    };
    match settings(&state, &user_id).await {
        Ok(settings) => no_store(Json(settings)),
        Err(error) => server_error(&error),
    }
}

/// `PATCH /api/settings/instance`.
pub(crate) async fn change(
    State(state): State<InstanceState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let user_id = match signed_in(&state.database, &headers).await {
        Ok(user_id) => user_id,
        Err(response) => return response,
    };
    match state
        .database
        .may_change_instance_settings(&user_id, state.editors)
        .await
    {
        Ok(Ok(())) => {}
        Ok(Err(read_only)) => return refuse_read_only(read_only),
        Err(error) => return server_error(&error),
    }
    let Ok(request) = serde_json::from_slice::<InstanceSettingsChange>(&body) else {
        return refuse(
            StatusCode::BAD_REQUEST,
            RefusalCode::InvalidRequest,
            None,
            "The change isn't in the form this page sends.".to_owned(),
        );
    };
    let change = match parse_change(&state.instance, request).await {
        Ok(change) => change,
        Err(response) => return response,
    };
    let changed = state
        .database
        .change_instance_settings(&user_id, state.editors, &change, &state.instance.field_key)
        .await;
    match changed {
        Ok(Changed::Saved { ended }) => {
            if ended > 0 {
                tracing::info!(
                    ended,
                    "Ended the sessions of people taken off the allowlist"
                );
            }
            match settings(&state, &user_id).await {
                Ok(settings) => no_store(Json(settings)),
                Err(error) => server_error(&error),
            }
        }
        Ok(Changed::ReadOnly(read_only)) => refuse_read_only(read_only),
        Ok(Changed::NeedsConfirmation(warning)) => {
            let (code, message) = match warning {
                Warning::SignsYouOut => (
                    RefusalCode::SignsYouOut,
                    "The new allowlist doesn't let your GitHub account in, so saving it signs \
                     you out. A login added to the list counts only from its first sign-in, so \
                     you can sign in again only if one of its logins is yours.",
                ),
                Warning::MakesSettingsReadOnly => (
                    RefusalCode::MakesSettingsReadOnly,
                    "With the new allowlist, more or fewer than one person may sign in, so \
                     nobody can change these settings here afterwards. Only environment \
                     variables can.",
                ),
            };
            refuse(
                StatusCode::CONFLICT,
                code,
                Some(InstanceField::Allowlist),
                message.to_owned(),
            )
        }
        Ok(Changed::OpensToEveryone) => refuse(
            StatusCode::BAD_REQUEST,
            RefusalCode::OpensToEveryone,
            Some(InstanceField::Allowlist),
            "An empty allowlist lets anyone with a GitHub account sign in, and other computers \
             can reach this server. Add at least one GitHub login or numeric ID."
                .to_owned(),
        ),
        Err(error) => server_error(&error),
    }
}

/// Checks each value of a change, and refuses the whole change at the first problem.
async fn parse_change(
    instance: &Instance,
    request: InstanceSettingsChange,
) -> Result<InstanceChange, Response> {
    let mut change = InstanceChange {
        confirmed: request.confirmed,
        empty_allowlist_allowed: instance.empty_allowlist_allowed,
        ..InstanceChange::default()
    };
    let given = [
        (InstanceSetting::SearxngUrl, request.searxng_url),
        (InstanceSetting::ClaudePath, request.claude_path),
        (InstanceSetting::CodexPath, request.codex_path),
        (InstanceSetting::GhPath, request.gh_path),
        (InstanceSetting::LangfuseBaseUrl, request.langfuse_base_url),
        (
            InstanceSetting::LangfusePublicKey,
            request.langfuse_public_key,
        ),
        (
            InstanceSetting::LangfuseSecretKey,
            request.langfuse_secret_key,
        ),
    ];
    for (setting, value) in given {
        let Some(value) = value else { continue };
        let field = field(setting);
        if instance.environment.values.contains_key(&setting) {
            return Err(set_by_environment(field, variable(setting)));
        }
        if value.trim().is_empty() {
            change.values.insert(setting, None);
            continue;
        }
        let value = check(setting, &value).map_err(|expected| {
            invalid(field, format!("{} must be {expected}.", label(setting)))
        })?;
        let is_path = matches!(
            setting,
            InstanceSetting::ClaudePath | InstanceSetting::CodexPath | InstanceSetting::GhPath
        );
        if is_path && !check_program(&value).await {
            return Err(invalid(
                field,
                format!(
                    "{} must lead to a program on the server, and {value} doesn't.",
                    label(setting)
                ),
            ));
        }
        change.values.insert(setting, Some(value));
    }
    if let Some(entries) = request.allowlist {
        if instance.environment.allowlist {
            return Err(set_by_environment(
                InstanceField::Allowlist,
                "AUTH_ALLOWED_GITHUB_LOGINS",
            ));
        }
        let entries: Vec<&str> = entries.iter().map(|entry| entry.trim()).collect();
        let parsed = match entries.iter().find(|entry| entry.contains(',')) {
            Some(entry) => Err((*entry).to_owned()),
            None => Allowlist::parse(&entries.join(",")).map_err(|error| error.0),
        };
        change.allowlist = Some(parsed.map_err(|entry| {
            invalid(
                InstanceField::Allowlist,
                format!("{entry:?} isn't a GitHub login or a numeric GitHub ID."),
            )
        })?);
    }
    Ok(change)
}

/// The settings as the user sees them.
async fn settings(
    state: &InstanceState,
    user_id: &str,
) -> Result<InstanceSettings, repovault_core::Error> {
    let database = &state.database;
    let environment = &state.instance.environment;
    let saved = database
        .instance_settings(&state.instance.field_key)
        .await?;
    let read_only = database
        .may_change_instance_settings(user_id, state.editors)
        .await?
        .err();
    let text = |setting| {
        let from_environment = environment.values.get(&setting);
        TextSetting {
            value: from_environment
                .or_else(|| saved.get(&setting))
                .map(|value| value.expose_secret().to_owned()),
            set_by_environment: from_environment.is_some(),
        }
    };
    let secret = InstanceSetting::LangfuseSecretKey;
    Ok(InstanceSettings {
        editable: read_only.is_none(),
        read_only: read_only.map(|read_only| InstanceReadOnly {
            reason: reason(read_only),
            message: read_only_message(read_only).to_owned(),
        }),
        searxng_url: text(InstanceSetting::SearxngUrl),
        claude_path: text(InstanceSetting::ClaudePath),
        codex_path: text(InstanceSetting::CodexPath),
        gh_path: text(InstanceSetting::GhPath),
        langfuse_base_url: text(InstanceSetting::LangfuseBaseUrl),
        langfuse_public_key: text(InstanceSetting::LangfusePublicKey),
        langfuse_secret_key: SecretSetting {
            is_set: environment.values.contains_key(&secret) || saved.contains_key(&secret),
            set_by_environment: environment.values.contains_key(&secret),
        },
        allowlist: AllowlistSetting {
            entries: database.allowlist_entries().await?,
            set_by_environment: environment.allowlist,
        },
    })
}

fn field(setting: InstanceSetting) -> InstanceField {
    match setting {
        InstanceSetting::SearxngUrl => InstanceField::SearxngUrl,
        InstanceSetting::ClaudePath => InstanceField::ClaudePath,
        InstanceSetting::CodexPath => InstanceField::CodexPath,
        InstanceSetting::GhPath => InstanceField::GhPath,
        InstanceSetting::LangfuseBaseUrl => InstanceField::LangfuseBaseUrl,
        InstanceSetting::LangfusePublicKey => InstanceField::LangfusePublicKey,
        InstanceSetting::LangfuseSecretKey => InstanceField::LangfuseSecretKey,
    }
}

/// The setting's name, as the page labels it.
fn label(setting: InstanceSetting) -> &'static str {
    match setting {
        InstanceSetting::SearxngUrl => "The SearXNG address",
        InstanceSetting::ClaudePath => "The path of claude",
        InstanceSetting::CodexPath => "The path of codex",
        InstanceSetting::GhPath => "The path of gh",
        InstanceSetting::LangfuseBaseUrl => "The Langfuse address",
        InstanceSetting::LangfusePublicKey => "The Langfuse public key",
        InstanceSetting::LangfuseSecretKey => "The Langfuse secret key",
    }
}

fn reason(read_only: ReadOnly) -> ReadOnlyReason {
    match read_only {
        ReadOnly::EveryoneAllowed => ReadOnlyReason::EveryoneAllowed,
        ReadOnly::SeveralPeople => ReadOnlyReason::SeveralPeople,
        ReadOnly::NotOnAllowlist => ReadOnlyReason::NotOnAllowlist,
        ReadOnly::NotOwner => ReadOnlyReason::NotOwner,
    }
}

fn read_only_message(read_only: ReadOnly) -> &'static str {
    match read_only {
        ReadOnly::EveryoneAllowed => {
            "The allowlist is empty, so anyone may sign in. These settings can be changed here \
             only when exactly one person is on the allowlist. Until then, set them with \
             environment variables."
        }
        ReadOnly::SeveralPeople => {
            "More than one person may sign in. A CLI path is a program the server runs, and \
             Langfuse receives prompts, so these settings can be changed here only when exactly \
             one person is on the allowlist. Set them with environment variables instead."
        }
        ReadOnly::NotOnAllowlist => "Only the person on the allowlist can change these settings.",
        ReadOnly::NotOwner => "Only the owner of this app can change these settings.",
    }
}

fn refuse(
    status: StatusCode,
    code: RefusalCode,
    field: Option<InstanceField>,
    error: String,
) -> Response {
    no_store((status, Json(InstanceSettingsRefusal { error, code, field })))
}

fn refuse_read_only(read_only: ReadOnly) -> Response {
    refuse(
        StatusCode::FORBIDDEN,
        RefusalCode::ReadOnly,
        None,
        read_only_message(read_only).to_owned(),
    )
}

fn invalid(field: InstanceField, error: String) -> Response {
    refuse(
        StatusCode::BAD_REQUEST,
        RefusalCode::InvalidValue,
        Some(field),
        error,
    )
}

fn set_by_environment(field: InstanceField, variable: &str) -> Response {
    refuse(
        StatusCode::CONFLICT,
        RefusalCode::SetByEnvironment,
        Some(field),
        format!("{variable} sets this on the server, so it can't be changed here."),
    )
}

fn unauthorized() -> Response {
    let body = ErrorBody {
        error: "Unauthorized".to_owned(),
    };
    (StatusCode::UNAUTHORIZED, Json(body)).into_response()
}

fn server_error(error: &repovault_core::Error) -> Response {
    tracing::error!(%error, "The instance settings couldn't be read or saved");
    let body = ErrorBody {
        error: "Internal server error".to_owned(),
    };
    (StatusCode::INTERNAL_SERVER_ERROR, Json(body)).into_response()
}

/// Settings are never kept in a cache.
fn no_store(response: impl IntoResponse) -> Response {
    let mut response = response.into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}
