//! Admin-only routes for the ATS knowledge base. Students never write here.

use axum::{
    extract::{Path, State},
    http::StatusCode,
    routing::{delete, get},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AdminUser;
use crate::services::knowledge_service::{self, KnowledgeError, NewDocument, MAX_DOCUMENT_CHARS};
use crate::AppState;

#[derive(Serialize)]
struct ApiError {
    error: &'static str,
}

fn api_err(status: StatusCode, msg: &'static str) -> (StatusCode, Json<ApiError>) {
    (status, Json(ApiError { error: msg }))
}

fn knowledge_err(e: KnowledgeError) -> (StatusCode, Json<ApiError>) {
    (e.http_status(), Json(ApiError { error: e.message() }))
}

fn require_pool(state: &AppState) -> Result<&sqlx::PgPool, (StatusCode, Json<ApiError>)> {
    state
        .db_pool
        .as_ref()
        .ok_or_else(|| api_err(StatusCode::SERVICE_UNAVAILABLE, "Database is not connected."))
}

pub fn knowledge_admin_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/admin/knowledge",
            get(list_knowledge).post(create_knowledge),
        )
        .route("/api/admin/knowledge/{id}", delete(remove_knowledge))
}

#[derive(Debug, Deserialize)]
pub struct NewKnowledgeBody {
    pub title: String,
    #[serde(default)]
    pub description: String,
    pub category: String,
    #[serde(default)]
    pub source_name: String,
    /// Only plain text and Markdown are accepted here. Paste extracted PDF/DOCX text.
    pub file_type: String,
    pub text: String,
}

async fn create_knowledge(
    State(state): State<AppState>,
    _admin: AdminUser,
    Json(body): Json<NewKnowledgeBody>,
) -> Result<(StatusCode, Json<knowledge_service::DocumentSummary>), (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;

    let title = body.title.trim().to_string();
    if title.is_empty() || title.chars().count() > 160 {
        return Err(api_err(StatusCode::BAD_REQUEST, "Enter a title (1–160 characters)."));
    }
    if body.description.chars().count() > 1000 || body.source_name.chars().count() > 200 {
        return Err(api_err(StatusCode::BAD_REQUEST, "Description or source name is too long."));
    }
    if !knowledge_service::is_known_category(&body.category) {
        return Err(api_err(StatusCode::BAD_REQUEST, "Choose a known knowledge category."));
    }
    let file_type = body.file_type.trim().to_lowercase();
    if file_type != "txt" && file_type != "md" {
        return Err(api_err(
            StatusCode::BAD_REQUEST,
            "Only .txt and .md documents are accepted. Paste the extracted text of PDF or DOCX files.",
        ));
    }
    if body.text.trim().is_empty() {
        return Err(api_err(StatusCode::BAD_REQUEST, "The document has no text."));
    }
    if body.text.chars().count() > MAX_DOCUMENT_CHARS {
        return Err(api_err(StatusCode::PAYLOAD_TOO_LARGE, "The document is too large (max 200,000 characters)."));
    }

    let input = NewDocument {
        title,
        description: body.description.trim().to_string(),
        category: body.category,
        source_name: body.source_name.trim().to_string(),
        file_type,
        text: body.text,
    };
    let summary = knowledge_service::ingest_document(pool, &state.http, &state.embeddings, &input)
        .await
        .map_err(knowledge_err)?;
    Ok((StatusCode::CREATED, Json(summary)))
}

async fn list_knowledge(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Vec<knowledge_service::DocumentSummary>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    knowledge_service::list_documents(pool)
        .await
        .map(Json)
        .map_err(knowledge_err)
}

async fn remove_knowledge(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let id = Uuid::parse_str(&id).map_err(|_| api_err(StatusCode::BAD_REQUEST, "Invalid ID format."))?;
    let removed = knowledge_service::delete_document(pool, id)
        .await
        .map_err(knowledge_err)?;
    if !removed {
        return Err(api_err(StatusCode::NOT_FOUND, "Knowledge document not found."));
    }
    Ok(Json(serde_json::json!({ "deleted": true })))
}
