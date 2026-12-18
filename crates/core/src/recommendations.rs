//! What the user thinks of recommended repos: thumbs up or down, and the ones they
//! dismissed. Each user has at most one of each per repo, which unique indexes enforce.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::{Database, Error, date::Timestamp, new_id};

/// What `POST /api/feedback` takes. The handler checks each field.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewFeedback {
    /// `owner/name`.
    #[specta(type = String)]
    pub repo_full_name: Option<Value>,
    /// `up` or `down`.
    #[specta(type = String)]
    pub feedback: Option<Value>,
}

/// What `DELETE /api/feedback`, `POST /api/dismissed` and `DELETE /api/dismissed` take.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RecommendedRepo {
    /// `owner/name`.
    #[specta(type = String)]
    pub repo_full_name: Option<Value>,
}

/// `POST /api/feedback`: the user's feedback on a repo, now.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
pub struct Feedback {
    pub id: String,
    /// `up` or `down`.
    pub feedback: String,
}

/// `POST /api/dismissed`: the user's dismissal of a repo.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Dismissal {
    pub id: String,
}

impl Database {
    /// Records the user's feedback on a repo, in place of any they gave before.
    pub async fn give_feedback(
        &self,
        user_id: &str,
        repo_full_name: &str,
        feedback: &str,
    ) -> Result<Feedback, Error> {
        Ok(sqlx::query_as(
            "INSERT INTO RecommendationFeedback (id, userId, repoFullName, feedback, createdAt)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (userId, repoFullName) DO UPDATE SET feedback = excluded.feedback
             RETURNING id, feedback",
        )
        .bind(new_id())
        .bind(user_id)
        .bind(repo_full_name)
        .bind(feedback)
        .bind(Timestamp::now())
        .fetch_one(self.pool())
        .await?)
    }

    /// Removes the user's feedback on a repo, if they gave any.
    pub async fn remove_feedback(&self, user_id: &str, repo_full_name: &str) -> Result<(), Error> {
        sqlx::query("DELETE FROM RecommendationFeedback WHERE userId = ? AND repoFullName = ?")
            .bind(user_id)
            .bind(repo_full_name)
            .execute(self.pool())
            .await?;
        Ok(())
    }

    /// Dismisses a recommended repo for the user, unless they dismissed it already.
    pub async fn dismiss(&self, user_id: &str, repo_full_name: &str) -> Result<Dismissal, Error> {
        let mut transaction = self.pool().begin_with("BEGIN IMMEDIATE").await?;
        sqlx::query(
            "INSERT INTO DismissedRepo (id, userId, repoFullName, createdAt) VALUES (?, ?, ?, ?)
             ON CONFLICT (userId, repoFullName) DO NOTHING",
        )
        .bind(new_id())
        .bind(user_id)
        .bind(repo_full_name)
        .bind(Timestamp::now())
        .execute(&mut *transaction)
        .await?;
        let id = sqlx::query_scalar(
            "SELECT id FROM DismissedRepo WHERE userId = ? AND repoFullName = ?",
        )
        .bind(user_id)
        .bind(repo_full_name)
        .fetch_one(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(Dismissal { id })
    }

    /// Brings back a repo the user dismissed, if they did.
    pub async fn undismiss(&self, user_id: &str, repo_full_name: &str) -> Result<(), Error> {
        sqlx::query("DELETE FROM DismissedRepo WHERE userId = ? AND repoFullName = ?")
            .bind(user_id)
            .bind(repo_full_name)
            .execute(self.pool())
            .await?;
        Ok(())
    }
}
