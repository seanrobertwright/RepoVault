//! AI search: each user's embeddings, ranked by how close they are to a query's.

use serde::Serialize;
use specta::Type;

use crate::{Database, Error};

/// How many of the user's embeddings a search compares, as in the Next.js version.
const EMBEDDINGS_COMPARED: i32 = 500;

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
pub struct SearchResult {
    pub content_type: String,
    pub content_id: String,
    pub repo_full_name: String,
    /// The cosine similarity, from -1 to 1. `null` when either embedding is all zeros,
    /// or the stored one is shorter than the query's.
    pub similarity: f64,
}

impl Database {
    /// The user's embeddings closest to the query's, closest first. Only the user's own
    /// are compared.
    pub async fn search_embeddings(
        &self,
        user_id: &str,
        search: &EmbeddingSearch<'_>,
    ) -> Result<Vec<SearchResult>, Error> {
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
        let mut results: Vec<SearchResult> = rows
            .into_iter()
            .map(
                |(content_type, content_id, repo_full_name, embedding)| SearchResult {
                    similarity: cosine_similarity(&query, &read_embedding(&embedding)),
                    content_type,
                    content_id,
                    repo_full_name,
                },
            )
            .collect();
        // Closest first, and a similarity that isn't a number last.
        results.sort_by(|a, b| {
            a.similarity
                .is_nan()
                .cmp(&b.similarity.is_nan())
                .then(b.similarity.total_cmp(&a.similarity))
        });
        results.truncate(search.limit);
        Ok(results)
    }
}

/// An embedding as stored: 32-bit floating-point numbers, least significant byte first,
/// which is how the Next.js version wrote them too.
fn read_embedding(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(4)
        .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]))
        .collect()
}

/// The cosine similarity of `query` and `stored`, worked out in 64 bits as the Next.js
/// version did, so the two give the same numbers. Not a number when `stored` is shorter.
fn cosine_similarity(query: &[f32], stored: &[f32]) -> f64 {
    let (mut dot, mut query_norm, mut stored_norm) = (0.0, 0.0, 0.0);
    for (index, &a) in query.iter().enumerate() {
        let a = f64::from(a);
        let b = stored.get(index).map_or(f64::NAN, |&b| f64::from(b));
        dot += a * b;
        query_norm += a * a;
        stored_norm += b * b;
    }
    dot / (f64::sqrt(query_norm) * f64::sqrt(stored_norm))
}
