//! A user's chats with Scout and their messages.
//!
//! Every query names the user, so another user's chat is treated as missing. Scout's
//! answers are in [`crate::Ai::start_reply`].

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{Database, Error, date::Timestamp, new_id};

/// The title of a chat made without one.
pub const NEW_CHAT_TITLE: &str = "New Chat";

/// How many characters of the first question a chat's title keeps.
const TITLE_LENGTH: usize = 60;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ChatSession {
    pub id: String,
    pub title: String,
    #[sqlx(rename = "userId")]
    pub user_id: String,
    #[sqlx(rename = "createdAt")]
    pub created_at: Timestamp,
    #[sqlx(rename = "updatedAt")]
    pub updated_at: Timestamp,
}

const SESSION_COLUMNS: &str = "s.id, s.title, s.userId, s.createdAt, s.updatedAt";

/// How many messages a chat has, in the form the Next.js version sent it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct MessageCount {
    pub messages: i32,
}

/// A chat in the list, with how many messages it has.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct ChatSessionWithCount {
    #[serde(flatten)]
    pub session: ChatSession,
    #[serde(rename = "_count")]
    pub count: MessageCount,
}

/// Who wrote a message of a chat.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type, sqlx::Type)]
#[serde(rename_all = "lowercase")]
#[sqlx(rename_all = "lowercase")]
pub enum ChatRole {
    User,
    Assistant,
}

/// One message of a chat.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    #[sqlx(rename = "sessionId")]
    pub session_id: String,
    pub role: ChatRole,
    pub content: String,
    /// The repos Scout suggested with an answer, as JSON text of a list of
    /// [`crate::ScoutSuggestion`].
    #[sqlx(rename = "repoResults")]
    pub repo_results: Option<String>,
    #[sqlx(rename = "createdAt")]
    pub created_at: Timestamp,
}

/// What `GET /api/chat/{id}` answers: the chat and its messages, the oldest first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct ChatWithMessages {
    #[serde(flatten)]
    pub session: ChatSession,
    pub messages: Vec<ChatMessage>,
}

/// What `POST /api/chat` takes. Without a title, or with an empty one, the chat is a
/// "New Chat".
#[derive(Clone, Debug, Default, Deserialize, Type)]
pub struct NewChat {
    pub title: Option<String>,
}

/// What `PATCH /api/chat/{id}` takes. Without a title, the chat keeps its own.
#[derive(Clone, Debug, Default, Deserialize, Type)]
pub struct ChatRename {
    pub title: Option<String>,
}

/// The title a chat gets from its first question: its first 60 characters, and `...` when
/// there were more.
pub(crate) fn title_from_question(question: &str) -> String {
    let mut title: String = question.chars().take(TITLE_LENGTH).collect();
    if question.chars().count() > TITLE_LENGTH {
        title.push_str("...");
    }
    title
}

impl Database {
    /// The user's chats, the most recently changed first.
    pub async fn chats(&self, user_id: &str) -> Result<Vec<ChatSessionWithCount>, Error> {
        let rows: Vec<(String, String, String, Timestamp, Timestamp, i32)> =
            sqlx::query_as(sqlx::AssertSqlSafe(format!(
                "SELECT {SESSION_COLUMNS},
                        (SELECT count(*) FROM ChatMessage m WHERE m.sessionId = s.id)
                 FROM ChatSession s WHERE s.userId = ?
                 ORDER BY s.updatedAt DESC"
            )))
            .bind(user_id)
            .fetch_all(self.pool())
            .await?;
        Ok(rows
            .into_iter()
            .map(
                |(id, title, user_id, created_at, updated_at, messages)| ChatSessionWithCount {
                    session: ChatSession {
                        id,
                        title,
                        user_id,
                        created_at,
                        updated_at,
                    },
                    count: MessageCount { messages },
                },
            )
            .collect())
    }

    /// Makes a chat for the user.
    pub async fn create_chat(&self, user_id: &str, title: &str) -> Result<ChatSession, Error> {
        let now = Timestamp::now();
        let session = ChatSession {
            id: new_id(),
            title: title.to_owned(),
            user_id: user_id.to_owned(),
            created_at: now,
            updated_at: now,
        };
        sqlx::query(
            "INSERT INTO ChatSession (id, title, userId, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(&session.id)
        .bind(&session.title)
        .bind(&session.user_id)
        .bind(session.created_at)
        .bind(session.updated_at)
        .execute(self.pool())
        .await?;
        Ok(session)
    }

    /// The user's chat, without its messages. `None` when they have no such chat.
    pub(crate) async fn chat_session(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<ChatSession>, Error> {
        Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {SESSION_COLUMNS} FROM ChatSession s WHERE s.id = ? AND s.userId = ?"
        )))
        .bind(id)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?)
    }

    /// The user's chat with its messages, the oldest first. `None` when they have no such
    /// chat.
    pub async fn chat(&self, user_id: &str, id: &str) -> Result<Option<ChatWithMessages>, Error> {
        let Some(session) = self.chat_session(user_id, id).await? else {
            return Ok(None);
        };
        let messages = self.chat_messages(user_id, id).await?;
        Ok(Some(ChatWithMessages { session, messages }))
    }

    /// The messages of the user's chat, the oldest first.
    pub(crate) async fn chat_messages(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Vec<ChatMessage>, Error> {
        Ok(sqlx::query_as(
            "SELECT m.id, m.sessionId, m.role, m.content, m.repoResults, m.createdAt
             FROM ChatMessage m JOIN ChatSession s ON s.id = m.sessionId AND s.userId = ?
             WHERE m.sessionId = ?
             ORDER BY m.createdAt, m.rowid",
        )
        .bind(user_id)
        .bind(id)
        .fetch_all(self.pool())
        .await?)
    }

    /// The ID of the Antigravity session of the user's chat, if it has one.
    pub(crate) async fn agy_session(
        &self,
        user_id: &str,
        chat_id: &str,
    ) -> Result<Option<String>, Error> {
        Ok(sqlx::query_scalar(
            "SELECT session_id FROM agy_session WHERE user_id = ? AND chat_id = ?",
        )
        .bind(user_id)
        .bind(chat_id)
        .fetch_optional(self.pool())
        .await?)
    }

    /// Keeps `session_id` as the Antigravity session of the user's chat, in place of any
    /// other. Does nothing when the user has no such chat.
    pub(crate) async fn save_agy_session(
        &self,
        user_id: &str,
        chat_id: &str,
        session_id: &str,
    ) -> Result<(), Error> {
        sqlx::query(
            "INSERT INTO agy_session (user_id, chat_id, session_id, updated_at)
             SELECT userId, id, ?, ? FROM ChatSession WHERE id = ? AND userId = ?
             ON CONFLICT (user_id, chat_id)
             DO UPDATE SET session_id = excluded.session_id, updated_at = excluded.updated_at",
        )
        .bind(session_id)
        .bind(Timestamp::now())
        .bind(chat_id)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// Forgets the Antigravity session of the user's chat, so that it is never reopened.
    pub(crate) async fn forget_agy_session(
        &self,
        user_id: &str,
        chat_id: &str,
    ) -> Result<(), Error> {
        sqlx::query("DELETE FROM agy_session WHERE user_id = ? AND chat_id = ?")
            .bind(user_id)
            .bind(chat_id)
            .execute(self.pool())
            .await?;
        Ok(())
    }

    /// Gives the user's chat a new title, or only marks it changed when there is none.
    /// `None` when they have no such chat.
    pub async fn rename_chat(
        &self,
        user_id: &str,
        id: &str,
        title: Option<&str>,
    ) -> Result<Option<ChatSession>, Error> {
        Ok(sqlx::query_as(
            "UPDATE ChatSession SET title = coalesce(?, title), updatedAt = ?
             WHERE id = ? AND userId = ?
             RETURNING id, title, userId, createdAt, updatedAt",
        )
        .bind(title)
        .bind(Timestamp::now())
        .bind(id)
        .bind(user_id)
        .fetch_optional(self.pool())
        .await?)
    }

    /// Deletes the user's chat and its messages. Returns whether there was one.
    pub async fn delete_chat(&self, user_id: &str, id: &str) -> Result<bool, Error> {
        let mut transaction = self.pool().begin().await?;
        let found: Option<String> =
            sqlx::query_scalar("SELECT id FROM ChatSession WHERE id = ? AND userId = ?")
                .bind(id)
                .bind(user_id)
                .fetch_optional(&mut *transaction)
                .await?;
        if found.is_none() {
            return Ok(false);
        }
        sqlx::query(
            "DELETE FROM ChatMessage WHERE sessionId IN
                 (SELECT id FROM ChatSession WHERE id = ? AND userId = ?)",
        )
        .bind(id)
        .bind(user_id)
        .execute(&mut *transaction)
        .await?;
        sqlx::query("DELETE FROM ChatSession WHERE id = ? AND userId = ?")
            .bind(id)
            .bind(user_id)
            .execute(&mut *transaction)
            .await?;
        transaction.commit().await?;
        Ok(true)
    }

    /// Saves a message in the user's chat. A user's question that is the chat's first
    /// message also gives the chat its title. Returns the message's ID, or `None` when
    /// the user has no such chat.
    pub(crate) async fn add_chat_message(
        &self,
        user_id: &str,
        chat_id: &str,
        role: ChatRole,
        content: &str,
        repo_results: Option<&str>,
    ) -> Result<Option<String>, Error> {
        let mut transaction = self.pool().begin().await?;
        let id = new_id();
        let now = Timestamp::now();
        let added = sqlx::query(
            "INSERT INTO ChatMessage (id, sessionId, role, content, repoResults, createdAt)
             SELECT ?, id, ?, ?, ?, ? FROM ChatSession WHERE id = ? AND userId = ?",
        )
        .bind(&id)
        .bind(role)
        .bind(content)
        .bind(repo_results)
        .bind(now)
        .bind(chat_id)
        .bind(user_id)
        .execute(&mut *transaction)
        .await?;
        if added.rows_affected() == 0 {
            return Ok(None);
        }
        if role == ChatRole::User {
            let messages: i32 = sqlx::query_scalar(
                "SELECT count(*) FROM ChatMessage m
                 JOIN ChatSession s ON s.id = m.sessionId AND s.userId = ?
                 WHERE m.sessionId = ?",
            )
            .bind(user_id)
            .bind(chat_id)
            .fetch_one(&mut *transaction)
            .await?;
            if messages == 1 {
                sqlx::query(
                    "UPDATE ChatSession SET title = ?, updatedAt = ? WHERE id = ? AND userId = ?",
                )
                .bind(title_from_question(content))
                .bind(now)
                .bind(chat_id)
                .bind(user_id)
                .execute(&mut *transaction)
                .await?;
            }
        }
        transaction.commit().await?;
        Ok(Some(id))
    }
}
