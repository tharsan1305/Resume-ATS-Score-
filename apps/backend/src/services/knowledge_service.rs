//! Admin knowledge base for the AI features: chunking, embedding, indexing and semantic retrieval.
//!
//! Only trusted ATS guidance enters this knowledge base. Student resumes and job descriptions never do.
//! Retrieved passages are untrusted data when they reach the model, and answers cite them by number.
//! Every retrieval is logged without storing any resume text.

use axum::http::StatusCode;
use serde::Serialize;
use sha2::{Digest, Sha256};
use sqlx::{types::Json as SqlxJson, FromRow, PgPool};
use uuid::Uuid;

use crate::ai_provider::EmbeddingConfig;
use crate::services::embedding_service::{self, EmbeddingError};

/// Column size of ats_knowledge_chunks.embedding and the match_ats_knowledge_chunks RPC.
pub const REQUIRED_DIMENSIONS: usize = 768;
/// About 700 tokens per chunk, with about 100 tokens of overlap.
pub const TARGET_CHARS: usize = 2800;
pub const OVERLAP_CHARS: usize = 400;
pub const EMBED_BATCH_SIZE: usize = 16;
pub const MAX_DOCUMENT_CHARS: usize = 200_000;
/// Passages below this cosine similarity are never used. Better no sources than weak ones.
pub const MATCH_THRESHOLD: f64 = 0.5;
pub const TOP_K: i32 = 4;

pub const CATEGORIES: [&str; 6] = [
    "ats_guidelines",
    "professional_summary",
    "technical_skills",
    "project_descriptions",
    "job_roles",
    "career_preparation",
];

#[derive(Debug)]
pub enum KnowledgeError {
    NotConfigured,
    UnsupportedDimensions,
    ModelLocked,
    Duplicate,
    Empty,
    Embedding(EmbeddingError),
    Database,
}

impl KnowledgeError {
    pub fn message(&self) -> &'static str {
        match self {
            KnowledgeError::NotConfigured => {
                "Embeddings are not configured. Set EMBEDDING_PROVIDER, EMBEDDING_API_KEY, EMBEDDING_MODEL and EMBEDDING_DIMENSIONS=768 in apps/backend/.env."
            }
            KnowledgeError::UnsupportedDimensions => {
                "The knowledge base needs EMBEDDING_DIMENSIONS=768 to match the database vector column."
            }
            KnowledgeError::ModelLocked => {
                "The knowledge base was built with a different embedding model. Re-index it with the configured model before adding documents."
            }
            KnowledgeError::Duplicate => "This document is already in the knowledge base.",
            KnowledgeError::Empty => "The document has no text to index.",
            KnowledgeError::Embedding(e) => e.message(),
            KnowledgeError::Database => "Could not save the knowledge document.",
        }
    }

    pub fn http_status(&self) -> StatusCode {
        match self {
            KnowledgeError::NotConfigured => StatusCode::SERVICE_UNAVAILABLE,
            KnowledgeError::UnsupportedDimensions | KnowledgeError::Empty => StatusCode::BAD_REQUEST,
            KnowledgeError::ModelLocked | KnowledgeError::Duplicate => StatusCode::CONFLICT,
            KnowledgeError::Embedding(e) => e.http_status(),
            KnowledgeError::Database => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }
}

/// Collapses line endings and surrounding whitespace so the same text always gives the same hash.
pub fn normalize_text(raw: &str) -> String {
    raw.replace("\r\n", "\n").trim().to_string()
}

pub fn content_hash(normalized: &str) -> String {
    Sha256::digest(normalized.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

pub fn is_known_category(raw: &str) -> bool {
    CATEGORIES.contains(&raw)
}

/// Splits a long paragraph into pieces of at most `max` characters, on word boundaries.
fn split_long(paragraph: &str, max: usize) -> Vec<String> {
    if paragraph.chars().count() <= max {
        return vec![paragraph.to_string()];
    }
    let mut out = Vec::new();
    let mut current = String::new();
    for word in paragraph.split_whitespace() {
        if !current.is_empty() && current.chars().count() + word.chars().count() + 1 > max {
            out.push(std::mem::take(&mut current));
        }
        if !current.is_empty() {
            current.push(' ');
        }
        current.push_str(word);
    }
    if !current.is_empty() {
        out.push(current);
    }
    out
}

/// The last `OVERLAP_CHARS` characters of `text`, starting at a word boundary.
fn overlap_tail(text: &str) -> String {
    let tail: String = text.chars().rev().take(OVERLAP_CHARS).collect::<Vec<_>>().into_iter().rev().collect();
    match tail.find(char::is_whitespace) {
        Some(pos) => tail[pos..].trim_start().to_string(),
        None => tail,
    }
}

/// Heading-aware chunking. A Markdown heading (or any paragraph starting with `#`) starts a new section.
/// Sections are packed to about TARGET_CHARS, and each chunk after the first repeats the end of the previous one.
pub fn chunk_text(text: &str) -> Vec<String> {
    let normalized = normalize_text(text).replace("\r\n", "\n");
    let mut sections: Vec<String> = Vec::new();
    let mut current = String::new();

    for paragraph in normalized.split("\n\n") {
        let p = paragraph.trim();
        if p.is_empty() {
            continue;
        }
        if p.starts_with('#') && !current.is_empty() {
            sections.push(std::mem::take(&mut current));
        }
        for piece in split_long(p, TARGET_CHARS) {
            let would_be = current.chars().count() + piece.chars().count() + 2;
            if !current.is_empty() && would_be > TARGET_CHARS {
                sections.push(std::mem::take(&mut current));
            }
            if !current.is_empty() {
                current.push_str("\n\n");
            }
            current.push_str(&piece);
        }
    }
    if !current.is_empty() {
        sections.push(current);
    }

    let mut chunks = Vec::with_capacity(sections.len());
    let mut previous: Option<String> = None;
    for section in sections {
        match &previous {
            Some(prev) => {
                let tail = overlap_tail(prev);
                let chunk = if tail.is_empty() {
                    section.clone()
                } else {
                    format!("{tail}\n\n{section}")
                };
                chunks.push(chunk);
            }
            None => chunks.push(section.clone()),
        }
        previous = Some(section);
    }
    chunks
}

pub fn vector_literal(vector: &[f32]) -> String {
    let parts: Vec<String> = vector.iter().map(|x| x.to_string()).collect();
    format!("[{}]", parts.join(","))
}

#[derive(Debug, Clone)]
pub struct NewDocument {
    pub title: String,
    pub description: String,
    pub category: String,
    pub source_name: String,
    pub file_type: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct DocumentSummary {
    pub id: Uuid,
    pub title: String,
    pub description: String,
    pub category: String,
    pub source_name: String,
    pub file_type: String,
    pub indexing_status: String,
    pub chunk_count: i32,
    pub error_message: Option<String>,
    pub created_at: String,
}

const SUMMARY_SELECT: &str = "SELECT id, title, description, category, source_name, file_type,
        indexing_status, chunk_count, error_message,
        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
     FROM public.ats_knowledge_documents";

/// A retrieved passage. `content` is trusted admin text, but it is still passed to the model as data.
#[derive(Debug, Clone, FromRow)]
pub struct Source {
    pub chunk_id: Uuid,
    pub document_title: String,
    pub source_name: String,
    pub category: String,
    pub chunk_index: i32,
    pub content: String,
    pub similarity: f64,
}

fn embedding_ready(cfg: &EmbeddingConfig) -> Result<(), KnowledgeError> {
    if !cfg.configured() {
        return Err(KnowledgeError::NotConfigured);
    }
    if cfg.dimensions != Some(REQUIRED_DIMENSIONS) {
        return Err(KnowledgeError::UnsupportedDimensions);
    }
    Ok(())
}

/// Locks the knowledge base to the first embedding model used. Vectors from different models must never mix.
async fn ensure_embedding_lock(pool: &PgPool, cfg: &EmbeddingConfig) -> Result<(), KnowledgeError> {
    sqlx::query(
        "INSERT INTO public.ats_embedding_config (id, provider, model_name, dimensions)
         VALUES (1, $1, $2, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(&cfg.provider)
    .bind(&cfg.model)
    .bind(REQUIRED_DIMENSIONS as i32)
    .execute(pool)
    .await
    .map_err(|_| KnowledgeError::Database)?;

    let locked: (String, String, i32) = sqlx::query_as(
        "SELECT provider, model_name, dimensions FROM public.ats_embedding_config WHERE id = 1",
    )
    .fetch_one(pool)
    .await
    .map_err(|_| KnowledgeError::Database)?;

    if locked.0 != cfg.provider || locked.1 != cfg.model || locked.2 as usize != REQUIRED_DIMENSIONS {
        return Err(KnowledgeError::ModelLocked);
    }
    Ok(())
}

async fn embed_and_store_chunks(
    pool: &PgPool,
    http: &reqwest::Client,
    cfg: &EmbeddingConfig,
    doc_id: Uuid,
    category: &str,
    text: &str,
) -> Result<usize, KnowledgeError> {
    let chunks = chunk_text(text);
    if chunks.is_empty() {
        return Err(KnowledgeError::Empty);
    }

    let mut vectors: Vec<Vec<f32>> = Vec::with_capacity(chunks.len());
    for batch in chunks.chunks(EMBED_BATCH_SIZE) {
        let result = embedding_service::embed_texts(http, cfg, batch)
            .await
            .map_err(KnowledgeError::Embedding)?;
        if result.dimensions != REQUIRED_DIMENSIONS {
            return Err(KnowledgeError::UnsupportedDimensions);
        }
        vectors.extend(result.vectors);
    }

    // All chunks are stored together or not at all.
    let mut tx = pool.begin().await.map_err(|_| KnowledgeError::Database)?;
    for (index, (content, vector)) in chunks.iter().zip(vectors.iter()).enumerate() {
        sqlx::query(
            "INSERT INTO public.ats_knowledge_chunks (document_id, chunk_index, content, category, metadata, embedding)
             VALUES ($1, $2, $3, $4, '{}'::jsonb, $5::vector)",
        )
        .bind(doc_id)
        .bind(index as i32)
        .bind(content)
        .bind(category)
        .bind(vector_literal(vector))
        .execute(&mut *tx)
        .await
        .map_err(|_| KnowledgeError::Database)?;
    }
    tx.commit().await.map_err(|_| KnowledgeError::Database)?;
    Ok(chunks.len())
}

/// Adds a trusted document: validates, rejects duplicates, embeds, and stores all chunks.
/// A document that fails to index is removed again, so the same text can be retried.
pub async fn ingest_document(
    pool: &PgPool,
    http: &reqwest::Client,
    cfg: &EmbeddingConfig,
    input: &NewDocument,
) -> Result<DocumentSummary, KnowledgeError> {
    embedding_ready(cfg)?;
    let text = normalize_text(&input.text);
    if text.is_empty() {
        return Err(KnowledgeError::Empty);
    }
    ensure_embedding_lock(pool, cfg).await?;

    let hash = content_hash(&text);
    let duplicate: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM public.ats_knowledge_documents WHERE content_hash = $1")
            .bind(&hash)
            .fetch_optional(pool)
            .await
            .map_err(|_| KnowledgeError::Database)?;
    if duplicate.is_some() {
        return Err(KnowledgeError::Duplicate);
    }

    let doc_id: Uuid = sqlx::query_scalar(
        "INSERT INTO public.ats_knowledge_documents
            (title, description, category, source_name, file_type, content_hash, indexing_status)
         VALUES ($1, $2, $3, $4, $5, $6, 'processing')
         RETURNING id",
    )
    .bind(&input.title)
    .bind(&input.description)
    .bind(&input.category)
    .bind(&input.source_name)
    .bind(&input.file_type)
    .bind(&hash)
    .fetch_one(pool)
    .await
    .map_err(|_| KnowledgeError::Database)?;

    match embed_and_store_chunks(pool, http, cfg, doc_id, &input.category, &text).await {
        Ok(count) => {
            sqlx::query(
                "UPDATE public.ats_knowledge_documents
                 SET indexing_status = 'indexed', chunk_count = $2, updated_at = now()
                 WHERE id = $1",
            )
            .bind(doc_id)
            .bind(count as i32)
            .execute(pool)
            .await
            .map_err(|_| KnowledgeError::Database)?;
            let summary = sqlx::query_as::<_, DocumentSummary>(&format!("{SUMMARY_SELECT} WHERE id = $1"))
                .bind(doc_id)
                .fetch_one(pool)
                .await
                .map_err(|_| KnowledgeError::Database)?;
            Ok(summary)
        }
        Err(err) => {
            // Remove the half-built document (its chunks cascade) so nothing stale stays indexed.
            let _ = sqlx::query("DELETE FROM public.ats_knowledge_documents WHERE id = $1")
                .bind(doc_id)
                .execute(pool)
                .await;
            Err(err)
        }
    }
}

pub async fn list_documents(pool: &PgPool) -> Result<Vec<DocumentSummary>, KnowledgeError> {
    sqlx::query_as::<_, DocumentSummary>(&format!("{SUMMARY_SELECT} ORDER BY created_at DESC LIMIT 200"))
        .fetch_all(pool)
        .await
        .map_err(|_| KnowledgeError::Database)
}

pub async fn delete_document(pool: &PgPool, id: Uuid) -> Result<bool, KnowledgeError> {
    sqlx::query("DELETE FROM public.ats_knowledge_documents WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await
        .map(|r| r.rows_affected() > 0)
        .map_err(|_| KnowledgeError::Database)
}

/// Finds the knowledge passages most relevant to a student's question. Returns an empty list when
/// embeddings are not configured or nothing clears the threshold, so callers never invent sources.
pub async fn retrieve(
    pool: &PgPool,
    http: &reqwest::Client,
    cfg: &EmbeddingConfig,
    user_id: Uuid,
    query: &str,
) -> Result<Vec<Source>, KnowledgeError> {
    if embedding_ready(cfg).is_err() {
        return Ok(Vec::new());
    }
    let vector = embedding_service::embed_query(http, cfg, query)
        .await
        .map_err(KnowledgeError::Embedding)?;
    if vector.len() != REQUIRED_DIMENSIONS {
        return Err(KnowledgeError::UnsupportedDimensions);
    }

    let sources: Vec<Source> = sqlx::query_as::<_, Source>(
        "SELECT chunk_id, document_title, source_name, category, chunk_index, content, similarity
         FROM public.match_ats_knowledge_chunks($1::vector, $2, $3, NULL::text)",
    )
    .bind(vector_literal(&vector))
    .bind(MATCH_THRESHOLD)
    .bind(TOP_K)
    .fetch_all(pool)
    .await
    .map_err(|_| KnowledgeError::Database)?;

    // Audit log: which chunks were used, never the question or any resume text.
    let ids: Vec<Uuid> = sources.iter().map(|s| s.chunk_id).collect();
    let top = sources.first().map(|s| s.similarity);
    let _ = sqlx::query(
        "INSERT INTO public.ats_rag_queries (user_id, query_type, retrieved_chunk_ids, embedding_model, top_similarity)
         VALUES ($1, 'coach_rag', $2, $3, $4)",
    )
    .bind(user_id)
    .bind(SqlxJson(serde_json::json!(ids)))
    .bind(&cfg.model)
    .bind(top)
    .execute(pool)
    .await;

    Ok(sources)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_and_hash_are_stable_across_line_endings() {
        let a = normalize_text("  Line one\r\nLine two  ");
        let b = normalize_text("Line one\nLine two");
        assert_eq!(a, b);
        assert_eq!(content_hash(&a), content_hash(&b));
        assert_eq!(content_hash(&a).len(), 64);
    }

    #[test]
    fn empty_and_short_text_make_expected_chunks() {
        assert!(chunk_text("   \n\n  ").is_empty());
        let one = chunk_text("A short ATS guideline.");
        assert_eq!(one, vec!["A short ATS guideline.".to_string()]);
    }

    #[test]
    fn long_text_is_split_within_target_size_and_keeps_every_word() {
        let para: String = (0..400).map(|i| format!("word{i} ")).collect();
        let text = format!("{para}\n\n{para}");
        let chunks = chunk_text(&text);
        assert!(chunks.len() > 1);
        for c in &chunks {
            assert!(c.chars().count() <= TARGET_CHARS + OVERLAP_CHARS + 2, "chunk too large");
            assert!(!c.trim().is_empty());
        }
        let words: std::collections::HashSet<&str> = chunks.iter().flat_map(|c| c.split_whitespace()).collect();
        for i in [0usize, 199, 399] {
            assert!(words.contains(format!("word{i}").as_str()), "lost word{i}");
        }
    }

    #[test]
    fn headings_start_new_sections() {
        let text = "Intro paragraph.\n\n# Skills\n\nList skills clearly.";
        let chunks = chunk_text(text);
        assert_eq!(chunks.len(), 2);
        assert!(chunks[1].starts_with("# Skills") || chunks[1].contains("# Skills"));
        assert!(!chunks[0].contains("List skills clearly."));
    }

    #[test]
    fn vector_literal_is_pgvector_text_format() {
        assert_eq!(vector_literal(&[0.5, -1.0, 2.0]), "[0.5,-1,2]");
    }

    #[test]
    fn categories_are_closed_and_lowercase() {
        assert!(is_known_category("ats_guidelines"));
        assert!(!is_known_category("resumes"));
        assert!(!is_known_category("ATS_Guidelines"));
    }
}
