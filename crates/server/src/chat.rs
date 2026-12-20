//! `/api/chat`, `/api/chat/{id}` and `/api/chat/{id}/messages/stream`: the user's chats
//! with Scout, and Scout's answers as server-sent events.

use std::{convert::Infallible, sync::Arc};

use axum::{
    Json,
    body::Bytes,
    extract::{FromRef, Path, State},
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use repovault_core::{
    Ai, ChatEvent, ChatEvents, ChatRename, Database, NEW_CHAT_TITLE, NewChat, ReplyError,
    ScoutQuestion, github::GitHub,
};
use serde_json::Value;

use crate::{
    api::ErrorBody,
    github_handler,
    vault::{self, Answer, OrServerError, User, error, parse_body, success},
};

const NO_CHAT: &str = "Chat session not found";
const NO_APPROVAL: &str = "Nothing waits for this approval";

/// What the chat handlers need: the database and AI that Scout's answers start from.
pub(crate) type ChatState = ScoutReplies;

/// Starts Scout's answers. The web's stream handler and the desktop app's command both
/// start them here, so that both check and refuse in the same way.
#[derive(Clone)]
pub struct ScoutReplies {
    pub(crate) database: Database,
    pub(crate) ai: Ai,
    github: Arc<GitHub>,
}

impl ScoutReplies {
    /// `github` may be shared with other routes, or be the answers' own.
    pub fn new(database: Database, ai: Ai, github: impl Into<Arc<GitHub>>) -> Self {
        Self {
            database,
            ai,
            github: github.into(),
        }
    }

    /// Starts the answer to `question` in a chat of the user whose session `session` is,
    /// the value of the session cookie. Without a signed-in session, it is refused as the
    /// web refuses a request without one.
    pub async fn start(
        &self,
        session: Option<&str>,
        chat_id: &str,
        question: &ScoutQuestion,
    ) -> Result<ChatEvents, Refusal> {
        let user = self.signed_in_user(session).await?;
        self.start_for(&user, chat_id, question).await
    }

    /// Gives the user's answer to an approval that Scout's answer in their chat waits
    /// for: `allow` lets the one action it asked about run. The user is the one whose
    /// session `session` is. Refused as `404` when no answer in that chat of theirs waits
    /// for it, as when it was answered already or the answer stopped.
    pub async fn answer_approval(
        &self,
        session: Option<&str>,
        chat_id: &str,
        approval_id: &str,
        allow: bool,
    ) -> Result<(), Refusal> {
        let user = self.signed_in_user(session).await?;
        if self.ai.answer_approval(&user, chat_id, approval_id, allow) {
            Ok(())
        } else {
            Err(Refusal::new((StatusCode::NOT_FOUND, NO_APPROVAL)))
        }
    }

    /// The id of the user whose session `session` is. Without a signed-in session, it is
    /// refused as the web refuses a request without one.
    async fn signed_in_user(&self, session: Option<&str>) -> Result<String, Refusal> {
        let Some(session) = session else {
            return Err(Refusal::unauthorized());
        };
        match self.database.signed_in_user(session).await {
            Ok(Some(user)) => Ok(user),
            Ok(None) => Err(Refusal::unauthorized()),
            Err(failure) => Err(Refusal::server_error(&failure)),
        }
    }

    /// Starts the answer in the user's chat.
    pub(crate) async fn start_for(
        &self,
        user_id: &str,
        chat_id: &str,
        question: &ScoutQuestion,
    ) -> Result<ChatEvents, Refusal> {
        self.ai
            .start_reply(self.github.clone(), user_id, chat_id, question)
            .await
            .map_err(Refusal::from)
    }
}

/// Why an answer didn't start: the status and the body that the web answers with.
#[derive(Debug)]
pub struct Refusal {
    pub status: StatusCode,
    pub body: ErrorBody,
}

impl Refusal {
    fn new((status, message): (StatusCode, &str)) -> Self {
        Self {
            status,
            body: ErrorBody {
                error: message.to_owned(),
            },
        }
    }

    fn unauthorized() -> Self {
        Self::new(vault::UNAUTHORIZED)
    }

    fn server_error(failure: &repovault_core::Error) -> Self {
        Self::new(vault::failed(failure))
    }
}

impl From<ReplyError> for Refusal {
    fn from(refusal: ReplyError) -> Self {
        let status = match &refusal {
            ReplyError::NoGitHubToken => return Self::new(github_handler::REAUTH_REQUIRED),
            ReplyError::Database(failure) => return Self::server_error(failure),
            ReplyError::NoChat => StatusCode::NOT_FOUND,
            ReplyError::NoContent | ReplyError::InvalidEndpoint => StatusCode::BAD_REQUEST,
            ReplyError::NoProvider => StatusCode::NOT_IMPLEMENTED,
            ReplyError::Cli(failure) => crate::ai::cli_failure_status(failure),
            ReplyError::CantStart(_) => StatusCode::BAD_GATEWAY,
        };
        Self::new((status, &refusal.to_string()))
    }
}

impl IntoResponse for Refusal {
    fn into_response(self) -> Response {
        error(self.status, &self.body.error)
    }
}

impl FromRef<ChatState> for Database {
    fn from_ref(state: &ChatState) -> Self {
        state.database.clone()
    }
}

/// `GET /api/chat`: the user's chats, the most recently changed first, with how many
/// messages each has.
pub(crate) async fn list(State(state): State<ChatState>, User(user): User) -> Answer {
    let chats = state.database.chats(&user).await.or_500()?;
    Ok(Json(chats).into_response())
}

/// `POST /api/chat`: makes a chat. A body that isn't JSON makes a "New Chat", as it did
/// in the Next.js version. A title that isn't text gets a `400`.
pub(crate) async fn create(
    State(state): State<ChatState>,
    User(user): User,
    body: Bytes,
) -> Answer {
    let new = match serde_json::from_slice::<Value>(&body) {
        Ok(value) => serde_json::from_value::<NewChat>(value)
            .map_err(|_| error(StatusCode::BAD_REQUEST, "title must be text"))?,
        Err(_) => NewChat::default(),
    };
    let title = repovault_core::non_empty(new.title);
    let chat = state
        .database
        .create_chat(&user, title.as_deref().unwrap_or(NEW_CHAT_TITLE))
        .await
        .or_500()?;
    Ok((StatusCode::CREATED, Json(chat)).into_response())
}

/// `GET /api/chat/{id}`: the user's chat with its messages, the oldest first.
pub(crate) async fn detail(
    State(state): State<ChatState>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    match state.database.chat(&user, &id).await.or_500()? {
        Some(chat) => Ok(Json(chat).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_CHAT)),
    }
}

/// `PATCH /api/chat/{id}`: gives the user's chat a new title.
pub(crate) async fn rename(
    State(state): State<ChatState>,
    User(user): User,
    Path(id): Path<String>,
    body: Bytes,
) -> Answer {
    let rename: ChatRename = parse_body(&body)?;
    match state
        .database
        .rename_chat(&user, &id, rename.title.as_deref())
        .await
        .or_500()?
    {
        Some(chat) => Ok(Json(chat).into_response()),
        None => Err(error(StatusCode::NOT_FOUND, NO_CHAT)),
    }
}

/// `DELETE /api/chat/{id}`: deletes the user's chat and its messages.
pub(crate) async fn delete(
    State(state): State<ChatState>,
    User(user): User,
    Path(id): Path<String>,
) -> Answer {
    if state.database.delete_chat(&user, &id).await.or_500()? {
        Ok(success())
    } else {
        Err(error(StatusCode::NOT_FOUND, NO_CHAT))
    }
}

/// `GET /api/pages/scout`: whether Scout can search the web, so that the page can say how
/// to turn it on.
pub(crate) async fn page(State(state): State<ChatState>, User(_): User) -> Answer {
    let page = state.ai.scout_page().await.or_500()?;
    Ok(Json(page).into_response())
}

/// `POST /api/chat/{id}/messages/stream`: saves the user's question in their chat, and
/// streams Scout's answer as server-sent events, each named by its kind with its data as
/// JSON. Closing the request stops the answer and the request to the provider.
pub(crate) async fn stream(
    State(state): State<ChatState>,
    User(user): User,
    Path(id): Path<String>,
    body: Bytes,
) -> Answer {
    let question: ScoutQuestion = parse_body(&body)?;
    let events = state
        .start_for(&user, &id, &question)
        .await
        .map_err(IntoResponse::into_response)?;
    let body = axum::body::Body::from_stream(futures_util::stream::unfold(
        events,
        |mut events: ChatEvents| async move {
            let event = events.next().await?;
            Some((
                Ok::<_, Infallible>(Bytes::from(server_sent(&event))),
                events,
            ))
        },
    ));
    let mut response = body.into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/event-stream"),
    );
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    Ok(response)
}

/// One event in the form of server-sent events: `event: <kind>`, then `data: <JSON>`.
fn server_sent(event: &ChatEvent) -> String {
    let value = serde_json::to_value(event).expect("an event is JSON");
    let name = value["event"].as_str().unwrap_or_default();
    format!("event: {name}\ndata: {}\n\n", value["data"])
}
