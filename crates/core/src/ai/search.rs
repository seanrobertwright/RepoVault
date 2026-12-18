//! AI search: each user's embeddings, ranked by how close they are to a query's, which the
//! user's AI provider makes.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::{Ai, AnswerError, Message, Question, QuestionOptions, Role};
use crate::{Database, Error};

/// How many of the user's embeddings a search compares, as in the Next.js version.
const EMBEDDINGS_COMPARED: i32 = 500;

/// How many results a search answers with, as in the Next.js version.
const RESULTS: usize = 20;

/// How much of the query the provider is sent, in UTF-16 code units as the Next.js version
/// counted them.
const QUERY_SENT: usize = 2000;

/// What the provider is asked, unchanged from the Next.js version.
const EMBEDDING_PROMPT: &str = "You are an embedding generator. Given text, output ONLY a JSON array of 64 floating point numbers between -1 and 1 that represent the semantic meaning of the text. No other output.";

/// What `POST /api/ai/search` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AiSearch {
    pub query: Option<String>,
    /// Only this repo's content, such as `acme/alpha`.
    pub repo_full_name: Option<String>,
    /// Only this kind of content, such as `readme`.
    pub content_type: Option<String>,
}

/// What `POST /api/ai/search` answers: the user's closest content, closest first.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct AiSearchResults {
    pub results: Vec<AiSearchResult>,
}

/// Why a search has no results.
#[derive(Debug, thiserror::Error)]
pub enum AiSearchError {
    #[error("query required")]
    MissingQuery,
    /// The user has no provider that can answer, or its answer isn't a list of numbers.
    #[error("Failed to generate embedding. Is AI configured?")]
    NoEmbedding,
    /// The provider failed, or refused the question.
    #[error(transparent)]
    Answer(AnswerError),
    #[error(transparent)]
    Database(Error),
}

impl From<AnswerError> for AiSearchError {
    fn from(error: AnswerError) -> Self {
        match error {
            AnswerError::NotConfigured => Self::NoEmbedding,
            AnswerError::Database(error) => Self::Database(error),
            error => Self::Answer(error),
        }
    }
}

impl Ai {
    /// Asks the user's provider for the query's embedding, and ranks the user's own
    /// embeddings against it. The call is recorded to the user, as `embedding`.
    pub async fn search(
        &self,
        user_id: &str,
        request: &AiSearch,
    ) -> Result<AiSearchResults, AiSearchError> {
        let query = request
            .query
            .as_deref()
            .filter(|query| !query.is_empty())
            .ok_or(AiSearchError::MissingQuery)?;
        let question = Question {
            feature: Some("embedding".to_owned()),
            messages: Some(vec![
                Message {
                    role: Role::System,
                    content: EMBEDDING_PROMPT.to_owned(),
                },
                Message {
                    role: Role::User,
                    content: first_utf16_units(query, QUERY_SENT).to_owned(),
                },
            ]),
            options: Some(QuestionOptions {
                max_tokens: Some(500),
                temperature: Some(0.0),
            }),
        };
        let answer = self.answer(user_id, &question).await?;
        let embedding = serde_json::from_str::<Vec<f64>>(&answer.content)
            .ok()
            .filter(|embedding| !embedding.is_empty())
            .ok_or(AiSearchError::NoEmbedding)?;
        let results = self
            .0
            .database
            .search_embeddings(
                user_id,
                &EmbeddingSearch {
                    query: &embedding,
                    repo_full_name: given(request.repo_full_name.as_deref()),
                    content_type: given(request.content_type.as_deref()),
                    limit: RESULTS,
                },
            )
            .await
            .map_err(AiSearchError::Database)?;
        Ok(AiSearchResults { results })
    }
}

/// A filter that was given, and isn't empty.
fn given(filter: Option<&str>) -> Option<&str> {
    filter.filter(|value| !value.is_empty())
}

/// The longest start of `text` that is at most `units` UTF-16 code units long, without
/// splitting a character.
fn first_utf16_units(text: &str, units: usize) -> &str {
    let mut counted = 0;
    for (index, character) in text.char_indices() {
        counted += character.len_utf16();
        if counted > units {
            return &text[..index];
        }
    }
    text
}

/// Which of the user's embeddings to rank against a query's, and how many to keep.
#[derive(Clone, Copy, Debug)]
pub struct EmbeddingSearch<'a> {
    /// The query's embedding.
    pub query: &'a [f64],
    /// Only this repo's embeddings, such as `acme/alpha`.
    pub repo_full_name: Option<&'a str>,
    /// Only this kind of content, such as `readme`.
    pub content_type: Option<&'a str>,
    pub limit: usize,
}

/// One piece of content, and how close its embedding is to the query's.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AiSearchResult {
    pub content_type: String,
    pub content_id: String,
    pub repo_full_name: String,
    /// The cosine similarity, from -1 to 1. `null` when either embedding is all zeros,
    /// or the stored one is shorter than the query's.
    pub similarity: Option<f64>,
}

impl Database {
    /// The user's embeddings closest to the query's, closest first. Only the user's own
    /// are compared.
    pub async fn search_embeddings(
        &self,
        user_id: &str,
        search: &EmbeddingSearch<'_>,
    ) -> Result<Vec<AiSearchResult>, Error> {
        let rows: Vec<(String, String, String, Vec<u8>)> = sqlx::query_as(
            "SELECT content_type, content_id, repo_full_name, embedding FROM ai_embedding
             WHERE user_id = ?1
               AND (?2 IS NULL OR repo_full_name = ?2)
               AND (?3 IS NULL OR content_type = ?3)
             ORDER BY id
             LIMIT ?4",
        )
        .bind(user_id)
        .bind(search.repo_full_name)
        .bind(search.content_type)
        .bind(EMBEDDINGS_COMPARED)
        .fetch_all(self.pool())
        .await?;
        // Stored as 32-bit numbers, so the query is compared at that precision too.
        #[allow(clippy::cast_possible_truncation)]
        let query: Vec<f32> = search.query.iter().map(|&value| value as f32).collect();
        let mut results: Vec<AiSearchResult> = rows
            .into_iter()
            .map(
                |(content_type, content_id, repo_full_name, embedding)| AiSearchResult {
                    similarity: cosine_similarity(&query, &read_embedding(&embedding)),
                    content_type,
                    content_id,
                    repo_full_name,
                },
            )
            .collect();
        // Closest first, and no similarity last.
        results.sort_by(|a, b| match (a.similarity, b.similarity) {
            (Some(a), Some(b)) => b.total_cmp(&a),
            (a, b) => b.is_some().cmp(&a.is_some()),
        });
        results.truncate(search.limit);
        Ok(results)
    }
}

/// An embedding as stored: 32-bit floating-point numbers, least significant byte first,
/// which is how the Next.js version wrote them too. Bytes after the last whole number are
/// left out.
fn read_embedding(bytes: &[u8]) -> Vec<f32> {
    let (numbers, _) = bytes.as_chunks::<4>();
    numbers
        .iter()
        .map(|&number| f32::from_le_bytes(number))
        .collect()
}

/// The cosine similarity of `query` and `stored`, worked out in 64 bits as the Next.js
/// version did, so the two give the same numbers. None where the Next.js version gave
/// `NaN`: when either is all zeros, or `stored` is shorter.
fn cosine_similarity(query: &[f32], stored: &[f32]) -> Option<f64> {
    let (mut dot, mut query_norm, mut stored_norm) = (0.0, 0.0, 0.0);
    for (index, &a) in query.iter().enumerate() {
        let a = f64::from(a);
        let b = stored.get(index).map_or(f64::NAN, |&b| f64::from(b));
        dot += a * b;
        query_norm += a * a;
        stored_norm += b * b;
    }
    Some(dot / (f64::sqrt(query_norm) * f64::sqrt(stored_norm))).filter(|value| !value.is_nan())
}
