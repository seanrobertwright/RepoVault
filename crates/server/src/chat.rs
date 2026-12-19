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

use crate::vault::{Answer, OrServerError, User, error, parse_body, server_error, success};

const NO_CHAT: &str = "Chat session not found";

/// What the chat handlers need.
#[derive(Clone)]
pub(crate) struct ChatState {
    pub database: Database,
    pub ai: Ai,
    pub github: Arc<GitHub>,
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
        .ai
        .start_reply(state.github.clone(), &user, &id, &question)
        .await
        .map_err(refused)?;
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

/// The answer for an answer that didn't start.
fn refused(refusal: ReplyError) -> Response {
    let status = match &refusal {
        ReplyError::NoGitHubToken => return crate::github_handler::reauth_required(),
        ReplyError::Database(failure) => return server_error(failure),
        ReplyError::NoChat => StatusCode::NOT_FOUND,
        ReplyError::NoContent | ReplyError::InvalidEndpoint => StatusCode::BAD_REQUEST,
        ReplyError::NoProvider => StatusCode::NOT_IMPLEMENTED,
        ReplyError::Cli(failure) => return crate::ai::cli_failure(failure),
        ReplyError::CantStart(_) => StatusCode::BAD_GATEWAY,
    };
    error(status, &refusal.to_string())
}

/// One event in the form of server-sent events: `event: <kind>`, then `data: <JSON>`.
fn server_sent(event: &ChatEvent) -> String {
    let value = serde_json::to_value(event).expect("an event is JSON");
    let name = value["event"].as_str().unwrap_or_default();
    format!("event: {name}\ndata: {}\n\n", value["data"])
}
