use axum::{
    extract::{DefaultBodyLimit, Multipart, Path as AxumPath, Query, State},
    http::{header, HeaderValue, Method, StatusCode},
    routing::{any, delete, get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tower_http::{
    cors::CorsLayer,
    services::{ServeDir, ServeFile},
};
use uuid::Uuid;

use crate::{
    ai::{self, AiAction, AiRequest, AiResponse, AiStatusResponse},
    auth::{AdminUser, AuthUser},
    db::{
        self, AiHistoryRecord, AnalysesListResponse, AnalysisDetail, AnalysisWithComparison,
        CreateAnalysisRequest, CreateJobRequest, DashboardFixes, DashboardStats,
        DeleteResumeOutcome, JobRecord, ProfileInput, ProgressPoint, ResumeRecord,
        ResumeTextDetail, StudentProfile, UpdateSuggestionStatusRequest,
    },
    parser::{self, ExtractionQuality, ResumeFileType, MAX_UPLOAD_BYTES},
    scoring::{self, ScoreRequest, ScoreResponse},
    AppState,
};

#[derive(Serialize)]
struct PublicConfig {
    supabase_url: String,
    supabase_publishable_key: String,
}

#[derive(Serialize)]
struct MeResponse {
    id: String,
    email: Option<String>,
    role: String,
}

#[derive(Serialize)]
struct AdminPingResponse {
    ok: bool,
    role: &'static str,
    user_id: String,
}

#[derive(Serialize)]
struct ApiError {
    error: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    code: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    linked_analyses_count: Option<i64>,
}

#[derive(Serialize)]
struct DeleteResponse {
    deleted: bool,
}

#[derive(Serialize)]
struct UploadResumeResponse {
    resume: ResumeRecord,
    extracted_text: String,
    quality: ExtractionQuality,
    stored_in_bucket: bool,
}

#[derive(Deserialize)]
struct DeleteResumeQuery {
    delete_analyses: Option<bool>,
}

pub fn create_router(state: AppState) -> Router {
    let dist_dir = find_dist_dir();
    let index_file = dist_dir.join("index.html");

    let origins: Vec<HeaderValue> = state
        .allowed_origins
        .iter()
        .filter_map(|o| HeaderValue::from_str(o).ok())
        .collect();

    let cors = CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);

    let upload_route = Router::new()
        .route("/api/resumes", post(upload_resume))
        .route("/api/resumes/upload", post(upload_resume))
        .layer(DefaultBodyLimit::max(MAX_UPLOAD_BYTES + 1024 * 1024));

    Router::new()
        .route("/api/health", get(health_check))
        .route("/api/config", get(public_config))
        .route("/api/me", get(get_me))
        .route("/api/admin/ping", get(admin_ping))
        // Profile
        .route("/api/profile", get(get_profile).put(save_profile))
        // Resumes (upload has larger 3 MB limit for 2 MB file + multipart overhead)
        .route("/api/resumes", get(list_resumes))
        .merge(upload_route)
        .route("/api/resumes/{id}", get(get_resume).delete(delete_resume))
        .route("/api/resumes/{id}/text", get(get_resume_text))
        .route("/api/resumes/{id}/reprocess", post(reprocess_resume))
        // Job descriptions
        .route("/api/jobs", get(list_jobs).post(create_job))
        // Scoring & analyses
        .route("/api/score", post(score_resume))
        .route("/api/analyses", get(list_analyses).post(create_analysis))
        .route(
            "/api/analyses/{id}",
            get(get_analysis).delete(delete_analysis),
        )
        // Dashboard data
        .route("/api/dashboard/stats", get(dashboard_stats))
        .route("/api/dashboard/progress", get(dashboard_progress))
        .route("/api/dashboard/fixes", get(dashboard_fixes))
        // Student suite expansion (Builder, Mock Interview, Skill Gap, Roadmap, Analytics)
        .merge(crate::features::feature_routes())
        // Career Management / Job Application Tracker
        .merge(crate::job_tracker::job_tracker_routes())
        // Student Professional Profile & Developer Portfolio
        .merge(crate::profile::profile_routes())
        .merge(crate::coach_chat::coach_chat_routes())
        .merge(crate::dashboard::dashboard_routes())
        .merge(crate::knowledge_routes::knowledge_admin_routes())
        // AI Resume Coach
        .route("/api/ai/status", get(ai_status))
        .route("/api/ai/config-status", get(ai_status))
        .route("/api/ai/test-connection", post(ai_test_connection))
        // Admin RAG diagnostics (Stage 2 foundation — AdminUser required)
        .route("/api/admin/rag/status", get(admin_rag_status))
        .route(
            "/api/admin/embedding/test-connection",
            post(admin_test_embedding_connection),
        )
        .route("/api/ai/improve-summary", post(ai_improve_summary))
        .route("/api/ai/improve-project", post(ai_improve_project))
        .route("/api/ai/rewrite-projects", post(ai_improve_project))
        .route("/api/ai/fix-grammar", post(ai_fix_grammar))
        .route("/api/ai/tailor-resume", post(ai_tailor_resume))
        .route("/api/ai/analyze-missing-keywords", post(ai_analyze_missing_keywords))
        .route("/api/ai/improvement-roadmap", post(ai_improvement_roadmap))
        .route("/api/ai/history", get(ai_list_history))
        .route("/api/ai/accept-suggestion", post(ai_update_suggestion_status))
        .route("/api/ai/history/{id}", delete(ai_delete_history))
        // Return JSON 404 for unknown /api routes instead of falling back to index.html.
        .route("/api", any(api_not_found))
        .route("/api/{*path}", any(api_not_found))
        .layer(cors)
        .with_state(state)
        .fallback_service(ServeDir::new(dist_dir).fallback(ServeFile::new(index_file)))
}

fn find_dist_dir() -> PathBuf {
    let from_backend = PathBuf::from("../frontend/dist");
    if from_backend.is_dir() {
        return from_backend;
    }
    let from_root = PathBuf::from("apps/frontend/dist");
    if from_root.is_dir() {
        return from_root;
    }
    eprintln!(
        "Warning: Could not find 'apps/frontend/dist'. \
         Run `npm run build` inside `ats-checker/apps/frontend` for production serving. \
         In dev mode, open the Vite URL (usually http://localhost:5173)."
    );
    from_backend
}

fn api_error(status: StatusCode, message: &'static str) -> (StatusCode, Json<ApiError>) {
    (
        status,
        Json(ApiError {
            error: message,
            code: None,
            linked_analyses_count: None,
        }),
    )
}

fn api_error_coded(
    status: StatusCode,
    code: &'static str,
    message: &'static str,
) -> (StatusCode, Json<ApiError>) {
    (
        status,
        Json(ApiError {
            error: message,
            code: Some(code),
            linked_analyses_count: None,
        }),
    )
}

async fn api_not_found() -> (StatusCode, Json<ApiError>) {
    api_error(StatusCode::NOT_FOUND, "API route not found.")
}

fn parse_user_uuid(user: &AuthUser) -> Result<Uuid, (StatusCode, Json<ApiError>)> {
    Uuid::parse_str(&user.id)
        .map_err(|_| api_error(StatusCode::UNAUTHORIZED, "Invalid user ID in session."))
}

fn parse_id_uuid(raw_id: &str) -> Result<Uuid, (StatusCode, Json<ApiError>)> {
    Uuid::parse_str(raw_id).map_err(|_| api_error(StatusCode::BAD_REQUEST, "Invalid ID format."))
}

fn require_pool<'a>(
    state: &'a AppState,
) -> Result<&'a sqlx::PgPool, (StatusCode, Json<ApiError>)> {
    state.db_pool.as_ref().ok_or_else(|| {
        api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "Database is not connected yet. Set DATABASE_URL (Session pooler URI) in apps/backend/.env and restart the server.",
        )
    })
}

async fn health_check() -> &'static str {
    "ok"
}

async fn public_config(State(state): State<AppState>) -> Json<PublicConfig> {
    Json(PublicConfig {
        supabase_url: state.supabase_url,
        supabase_publishable_key: state.supabase_publishable_key,
    })
}

async fn get_me(State(state): State<AppState>, user: AuthUser) -> Json<MeResponse> {
    let role = match (&state.db_pool, Uuid::parse_str(&user.id)) {
        (Some(pool), Ok(user_id)) => db::get_user_role(pool, user_id)
            .await
            .unwrap_or_else(|_| "student".to_string()),
        _ => "student".to_string(),
    };

    Json(MeResponse {
        id: user.id,
        email: user.email,
        role,
    })
}

async fn admin_ping(admin: AdminUser) -> Json<AdminPingResponse> {
    Json(AdminPingResponse {
        ok: true,
        role: "admin",
        user_id: admin.id,
    })
}

#[derive(Serialize)]
struct AdminRagStatusResponse {
    stage: &'static str,
    chat_configured: bool,
    chat_provider: String,
    chat_model: String,
    embedding_configured: bool,
    embedding_provider: String,
    embedding_model: String,
    embedding_dimensions: Option<usize>,
    pgvector_ready: bool,
    knowledge_document_count: i64,
    knowledge_chunk_count: i64,
    active_db_embedding_model: Option<String>,
    active_db_embedding_dimensions: Option<i32>,
    note: &'static str,
}

async fn admin_rag_status(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Json<AdminRagStatusResponse> {
    let db_status = match &state.db_pool {
        Some(pool) => db::get_rag_db_status(pool).await,
        None => db::RagDbStatus {
            pgvector_ready: false,
            knowledge_document_count: 0,
            knowledge_chunk_count: 0,
            active_embedding_model: None,
            active_embedding_dimensions: None,
        },
    };

    Json(AdminRagStatusResponse {
        stage: if db_status.pgvector_ready {
            "Stage 3 (pgvector schema & similarity search RPC ready; document ingestion starts in Stage 4)"
        } else {
            "Stage 2 (run db/rag_schema.sql in Supabase SQL Editor or check DB connection)"
        },
        chat_configured: state.ai.configured(),
        chat_provider: state.ai.provider.as_str().to_string(),
        chat_model: state.ai.model.clone(),
        embedding_configured: state.embeddings.configured(),
        embedding_provider: state.embeddings.provider.clone(),
        embedding_model: state.embeddings.model.clone(),
        embedding_dimensions: state.embeddings.dimensions,
        pgvector_ready: db_status.pgvector_ready,
        knowledge_document_count: db_status.knowledge_document_count,
        knowledge_chunk_count: db_status.knowledge_chunk_count,
        active_db_embedding_model: db_status.active_embedding_model,
        active_db_embedding_dimensions: db_status.active_embedding_dimensions,
        note: "Groq chat completion does not automatically provide embeddings. Document ingestion & semantic retrieval activate in Stages 4-6.",
    })
}

async fn admin_test_embedding_connection(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<
    Json<crate::services::embedding_service::EmbeddingConnectionTestResult>,
    (StatusCode, Json<ApiError>),
> {
    crate::services::embedding_service::test_embedding_connection(&state.http, &state.embeddings)
        .await
        .map(Json)
        .map_err(|err| api_error(err.http_status(), err.message()))
}

/* ---------- Profile ---------- */

async fn get_profile(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Option<StudentProfile>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;

    db::get_profile(pool, user_id).await.map(Json).map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not load your profile. Make sure db/schema.sql has been run in Supabase.",
        )
    })
}

async fn save_profile(
    State(state): State<AppState>,
    user: AuthUser,
    Json(input): Json<ProfileInput>,
) -> Result<Json<StudentProfile>, (StatusCode, Json<ApiError>)> {
    db::validate_profile_input(&input).map_err(|msg| api_error(StatusCode::BAD_REQUEST, msg))?;

    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let email = user.email.as_deref().unwrap_or("");

    db::upsert_profile(pool, user_id, email, &input)
        .await
        .map(Json)
        .map_err(|_| {
            api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not save your profile. Make sure db/schema.sql has been run in Supabase.",
            )
        })
}

/* ---------- Resumes (PDF/DOCX Upload + List + Delete) ---------- */

async fn upload_resume(
    State(state): State<AppState>,
    user: AuthUser,
    mut multipart: Multipart,
) -> Result<(StatusCode, Json<UploadResumeResponse>), (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;

    let mut file_name = String::new();
    let mut content_type: Option<String> = None;
    let mut file_bytes: Vec<u8> = Vec::new();
    let mut found_file = false;

    while let Ok(Some(field)) = multipart.next_field().await {
        let name = field.name().unwrap_or("");
        if name == "file" || name == "resume" {
            found_file = true;
            file_name = parser::sanitize_file_name(field.file_name().unwrap_or("resume"));
            content_type = field.content_type().map(str::to_string);
            let data = field.bytes().await.map_err(|_| {
                api_error_coded(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    "file_too_large",
                    "File is too large or could not be read. Maximum size is 2 MB.",
                )
            })?;
            file_bytes = data.to_vec();
            break;
        }
    }

    if !found_file {
        return Err(api_error_coded(
            StatusCode::BAD_REQUEST,
            "missing_file",
            "No resume file found. Please select a PDF or DOCX file (max 2 MB).",
        ));
    }

    let file_type = parser::validate_file(&file_name, content_type.as_deref(), &file_bytes)
        .map_err(|err| api_error_coded(err.status, err.code, err.message))?;

    let bytes_for_parse = file_bytes.clone();
    let extraction = tokio::task::spawn_blocking(move || {
        parser::extract_resume(&bytes_for_parse, file_type)
    })
    .await
    .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to parse resume file."))?
    .map_err(|err| api_error_coded(err.status, err.code, err.message))?;

    let resume_id = Uuid::new_v4();
    let storage_key = parser::build_storage_path(user_id, resume_id, &file_name, file_type);
    let file_size = file_bytes.len() as i32;

    let storage_path = parser::upload_to_private_storage(
        &state.http,
        &state.supabase_url,
        &state.supabase_service_role_key,
        &state.supabase_storage_bucket,
        &storage_key,
        file_type.mime_type(),
        file_bytes,
    )
    .await
    .map_err(|err| api_error_coded(err.status, err.code, err.message))?;

    let stored_in_bucket = storage_path.is_some();

    let resume = db::create_resume(
        pool,
        user_id,
        resume_id,
        &file_name,
        Some(file_type.extension()),
        &extraction.text,
        storage_path.as_deref(),
        Some(file_type.mime_type()),
        Some(file_size),
        "completed",
    )
    .await
    .map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not save uploaded resume to database.",
        )
    })?;

    Ok((
        StatusCode::CREATED,
        Json(UploadResumeResponse {
            resume,
            extracted_text: extraction.text,
            quality: extraction.quality,
            stored_in_bucket,
        }),
    ))
}

async fn list_resumes(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<ResumeRecord>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    db::list_resumes(pool, user_id).await.map(Json).map_err(|_| {
        api_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not load your resumes.")
    })
}

async fn get_resume(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<ResumeRecord>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let resume_id = parse_id_uuid(&raw_id)?;

    match db::get_resume_record(pool, user_id, resume_id).await {
        Ok(Some(rec)) => Ok(Json(rec)),
        Ok(None) => Err(api_error(StatusCode::NOT_FOUND, "Resume not found.")),
        Err(_) => Err(api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not load this resume.",
        )),
    }
}

async fn get_resume_text(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<ResumeTextDetail>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let resume_id = parse_id_uuid(&raw_id)?;

    match db::get_resume_text_detail(pool, user_id, resume_id).await {
        Ok(Some(detail)) => Ok(Json(detail)),
        Ok(None) => Err(api_error(StatusCode::NOT_FOUND, "Resume not found.")),
        Err(_) => Err(api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not load extracted resume text.",
        )),
    }
}

async fn reprocess_resume(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<UploadResumeResponse>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let resume_id = parse_id_uuid(&raw_id)?;

    let (file_name, file_type_str, mime_type, storage_path) =
        db::get_resume_for_reprocess(pool, user_id, resume_id)
            .await
            .map_err(|_| {
                api_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Could not look up resume for reprocessing.",
                )
            })?
            .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Resume not found."))?;

    let Some(storage_path) = storage_path else {
        return Err(api_error_coded(
            StatusCode::UNPROCESSABLE_ENTITY,
            "no_stored_file",
            "No raw file is archived in private Storage for this resume, so it cannot be reprocessed. Please upload the file again.",
        ));
    };

    let bytes = parser::download_from_private_storage(
        &state.http,
        &state.supabase_url,
        &state.supabase_service_role_key,
        &state.supabase_storage_bucket,
        &storage_path,
    )
    .await
    .map_err(|err| api_error_coded(err.status, err.code, err.message))?;

    let file_type = match file_type_str.as_deref() {
        Some("pdf") => ResumeFileType::Pdf,
        Some("docx") => ResumeFileType::Docx,
        _ => parser::validate_file(&file_name, mime_type.as_deref(), &bytes)
            .map_err(|err| api_error_coded(err.status, err.code, err.message))?,
    };

    let extraction = tokio::task::spawn_blocking(move || parser::extract_resume(&bytes, file_type))
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to parse resume file."))?;

    let extraction = match extraction {
        Ok(res) => res,
        Err(err) => {
            let _ = db::update_resume_extraction(pool, user_id, resume_id, "", "failed").await;
            return Err(api_error_coded(err.status, err.code, err.message));
        }
    };

    let resume = db::update_resume_extraction(
        pool,
        user_id,
        resume_id,
        &extraction.text,
        "completed",
    )
    .await
    .map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not update extracted resume text.",
        )
    })?
    .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Resume not found."))?;

    Ok(Json(UploadResumeResponse {
        resume,
        extracted_text: extraction.text,
        quality: extraction.quality,
        stored_in_bucket: true,
    }))
}

async fn delete_resume(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
    Query(query): Query<DeleteResumeQuery>,
) -> Result<Json<DeleteResponse>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let resume_id = parse_id_uuid(&raw_id)?;
    let delete_analyses = query.delete_analyses.unwrap_or(false);

    match db::delete_resume_safe(pool, user_id, resume_id, delete_analyses).await {
        Ok(DeleteResumeOutcome::Deleted(storage_path)) => {
            if let Some(path) = storage_path {
                parser::delete_from_private_storage(
                    &state.http,
                    &state.supabase_url,
                    &state.supabase_service_role_key,
                    &state.supabase_storage_bucket,
                    &path,
                )
                .await;
            }
            Ok(Json(DeleteResponse { deleted: true }))
        }
        Ok(DeleteResumeOutcome::HasLinkedAnalyses(count)) => Err((
            StatusCode::CONFLICT,
            Json(ApiError {
                error: "This resume is linked to saved ATS analyses. Confirm deletion to remove both the resume and its linked analyses.",
                code: Some("has_linked_analyses"),
                linked_analyses_count: Some(count),
            }),
        )),
        Ok(DeleteResumeOutcome::NotFound) => {
            Err(api_error(StatusCode::NOT_FOUND, "Resume not found."))
        }
        Err(_) => Err(api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not delete this resume.",
        )),
    }
}

/* ---------- Jobs ---------- */

async fn create_job(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<CreateJobRequest>,
) -> Result<(StatusCode, Json<JobRecord>), (StatusCode, Json<ApiError>)> {
    let desc = payload.description.trim();
    if desc.is_empty() || desc.chars().count() > scoring::MAX_INPUT_CHARS {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Please provide a job description (max 50,000 characters).",
        ));
    }
    let title = payload
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Untitled Job");
    if title.chars().count() > 120 {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Job title is too long (max 120 characters).",
        ));
    }

    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;

    db::create_job(pool, user_id, title, desc)
        .await
        .map(|job| (StatusCode::CREATED, Json(job)))
        .map_err(|_| {
            api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not save job description.",
            )
        })
}

async fn list_jobs(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<JobRecord>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    db::list_jobs(pool, user_id).await.map(Json).map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not load saved job descriptions.",
        )
    })
}

/* ---------- Scoring & Analyses ---------- */

async fn score_resume(
    _user: AuthUser,
    Json(payload): Json<ScoreRequest>,
) -> Result<Json<ScoreResponse>, (StatusCode, Json<ApiError>)> {
    match scoring::score_resume(&payload.resume_text, &payload.job_description) {
        Ok(result) => Ok(Json(result)),
        Err(message) => Err(api_error(StatusCode::BAD_REQUEST, message)),
    }
}

#[derive(Serialize)]
struct CreateAnalysisResponse {
    #[serde(flatten)]
    analysis: AnalysisDetail,
    #[serde(skip_serializing_if = "Option::is_none")]
    ai_auto_status: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ai_auto_error: Option<&'static str>,
    ai_auto_count: usize,
}

/// Trims an optional job detail (company or location) and enforces its maximum length.
fn optional_job_field(
    raw: Option<&str>,
    max_chars: usize,
    too_long_msg: &'static str,
) -> Result<String, (StatusCode, Json<ApiError>)> {
    let value = raw.unwrap_or("").trim();
    if value.chars().count() > max_chars {
        return Err(api_error(StatusCode::BAD_REQUEST, too_long_msg));
    }
    Ok(value.to_string())
}

async fn create_analysis(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<CreateAnalysisRequest>,
) -> Result<(StatusCode, Json<CreateAnalysisResponse>), (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;

    let (file_name, resume_text) = match payload.resume_id {
        Some(rid) => {
            let (fname, rtext, status) = db::get_resume_text(pool, user_id, rid)
                .await
                .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not load resume."))?
                .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Uploaded resume not found."))?;
            if status != "completed" || rtext.trim().is_empty() {
                return Err(api_error_coded(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "resume_not_ready",
                    "This resume has no extracted text yet. Reprocess or upload a readable PDF/DOCX first.",
                ));
            }
            (fname, rtext)
        }
        None => {
            let fname = payload
                .file_name
                .as_deref()
                .map(parser::sanitize_file_name)
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "Pasted resume".to_string());
            let rtext = payload.resume_text.unwrap_or_default().trim().to_string();
            (fname, rtext)
        }
    };

    let (job_title, job_description) = match payload.job_id {
        Some(jid) => {
            let job = db::get_job(pool, user_id, jid)
                .await
                .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not load job."))?
                .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Job description not found."))?;
            (job.title, job.description)
        }
        None => {
            let jtitle = payload
                .job_title
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("Untitled Job")
                .to_string();
            let jdesc = payload.job_description.unwrap_or_default().trim().to_string();
            (jtitle, jdesc)
        }
    };

    if job_title.chars().count() > 120 {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Job title is too long (max 120 characters).",
        ));
    }

    let score_result = scoring::score_resume(&resume_text, &job_description)
        .map_err(|msg| api_error(StatusCode::BAD_REQUEST, msg))?;

    let job_meta = db::JobMeta {
        company: optional_job_field(payload.job_company.as_deref(), 120, "Company name is too long (max 120 characters).")?,
        location: optional_job_field(payload.job_location.as_deref(), 120, "Job location is too long (max 120 characters).")?,
        url: match payload.job_url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(raw) => crate::profile::validate_optional_url(raw)
                .map_err(|msg| api_error(StatusCode::BAD_REQUEST, msg))?,
            None => String::new(),
        },
    };

    let mut saved = db::create_analysis_tx(
        pool,
        user_id,
        payload.resume_id,
        &file_name,
        &resume_text,
        payload.job_id,
        &job_title,
        &job_description,
        &job_meta,
        &score_result,
    )
    .await
    .map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not save your analysis. Make sure db/schema.sql has been run in Supabase.",
        )
    })?;

    // Optional auto-run of AI Resume Coach (Tailor Resume) when student opted in with consent.
    // Never fails saving the deterministic ATS score if AI is unavailable or rate-limited.
    let mut ai_auto_status: Option<&'static str> = None;
    let mut ai_auto_error: Option<&'static str> = None;
    let mut ai_auto_count: usize = 0;

    if payload.run_ai.unwrap_or(false) {
        if !payload.ai_consent.unwrap_or(false) {
            ai_auto_status = Some("skipped_no_consent");
        } else if !state.ai.configured() {
            ai_auto_status = Some("not_configured");
        } else {
            let used = db::get_recent_ai_usage(pool, user_id)
                .await
                .map(|(c, _)| c)
                .unwrap_or(state.ai.rate_limit_per_hour);
            if used >= state.ai.rate_limit_per_hour {
                ai_auto_status = Some("rate_limited");
                ai_auto_error = Some("Hourly AI limit reached; your ATS score was still saved.");
            } else {
                let ats_context = format!(
                    "Score: {:?}/100\nMissing sections: {}\nMatched keywords: {}\nMissing keywords: {}\nSuggestions: {}",
                    saved.score,
                    saved.missing_sections.0,
                    saved.matched_keywords.0,
                    saved.missing_keywords.0,
                    saved.suggestions.0
                );
                match ai::generate_coach_items(
                    &state.http,
                    &state.ai,
                    AiAction::TailorResume,
                    &resume_text,
                    &job_description,
                    &ats_context,
                )
                .await
                {
                    Ok((items, tokens_used)) => {
                        let _ = db::record_ai_call(
                            pool,
                            user_id,
                            AiAction::TailorResume.as_str(),
                            tokens_used,
                        )
                        .await;
                        let _ = db::insert_ai_history_items(pool, user_id, Some(saved.id), &items)
                            .await;
                        if let Ok(json_items) = serde_json::to_value(&items) {
                            let _ = db::save_analysis_corrections(
                                pool,
                                user_id,
                                saved.id,
                                &json_items,
                            )
                            .await;
                            saved.corrections = sqlx::types::Json(json_items);
                        }
                        ai_auto_count = items.len();
                        ai_auto_status = Some("completed");
                    }
                    Err(err) => {
                        ai_auto_status = Some("failed");
                        ai_auto_error = Some(err.message());
                    }
                }
            }
        }
    }

    Ok((
        StatusCode::CREATED,
        Json(CreateAnalysisResponse {
            analysis: saved,
            ai_auto_status,
            ai_auto_error,
            ai_auto_count,
        }),
    ))
}

async fn list_analyses(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<AnalysesListResponse>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    db::list_analyses(pool, user_id).await.map(Json).map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not load saved checks.",
        )
    })
}

async fn get_analysis(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<AnalysisWithComparison>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let analysis_id = parse_id_uuid(&raw_id)?;

    match db::get_analysis_with_comparison(pool, user_id, analysis_id).await {
        Ok(Some(detail)) => Ok(Json(detail)),
        Ok(None) => Err(api_error(StatusCode::NOT_FOUND, "Analysis not found.")),
        Err(_) => Err(api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not load this analysis.",
        )),
    }
}

async fn delete_analysis(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<DeleteResponse>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let analysis_id = parse_id_uuid(&raw_id)?;

    match db::delete_analysis(pool, user_id, analysis_id).await {
        Ok((true, storage_path)) => {
            if let Some(path) = storage_path {
                parser::delete_from_private_storage(
                    &state.http,
                    &state.supabase_url,
                    &state.supabase_service_role_key,
                    &state.supabase_storage_bucket,
                    &path,
                )
                .await;
            }
            Ok(Json(DeleteResponse { deleted: true }))
        }
        Ok((false, _)) => Err(api_error(StatusCode::NOT_FOUND, "Analysis not found.")),
        Err(_) => Err(api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not delete this analysis.",
        )),
    }
}

/* ---------- Dashboard ---------- */

async fn dashboard_stats(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<DashboardStats>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    db::get_dashboard_stats(pool, user_id)
        .await
        .map(Json)
        .map_err(|_| {
            api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not load dashboard stats.",
            )
        })
}

async fn dashboard_progress(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<ProgressPoint>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    db::get_dashboard_progress(pool, user_id)
        .await
        .map(Json)
        .map_err(|_| {
            api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not load score progress.",
            )
        })
}

async fn dashboard_fixes(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<DashboardFixes>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    db::get_dashboard_fixes(pool, user_id)
        .await
        .map(Json)
        .map_err(|_| {
            api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not load fixes to do.",
            )
        })
}

/* ---------- AI Resume Coach Endpoints (rate-limited + consent-checked) ---------- */

#[derive(serde::Deserialize)]
struct HistoryQuery {
    analysis_id: Option<Uuid>,
}

async fn ai_status(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<AiStatusResponse>, (StatusCode, Json<ApiError>)> {
    let limit = state.ai.rate_limit_per_hour;
    let (used, tokens_used_last_hour) = match (&state.db_pool, Uuid::parse_str(&user.id)) {
        (Some(pool), Ok(uid)) => db::get_recent_ai_usage(pool, uid).await.unwrap_or((0, 0)),
        _ => (0, 0),
    };

    Ok(Json(AiStatusResponse {
        configured: state.ai.configured(),
        provider: state.ai.provider.as_str().to_string(),
        model: state.ai.model.clone(),
        base_url_configured: !state.ai.base_url.trim().is_empty(),
        embeddings_configured: state.embeddings.configured(),
        limit_per_hour: limit,
        remaining_calls: (limit - used).max(0),
        tokens_used_last_hour,
    }))
}

async fn ai_test_connection(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<crate::services::groq_service::ConnectionTestResult>, (StatusCode, Json<ApiError>)>
{
    if !state.ai.configured() {
        return Err(api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            crate::ai_provider::AiProviderError::NotConfigured.message(),
        ));
    }

    // Enforce the same per-user hourly limit if DB is connected so students cannot spam the provider.
    if let (Some(pool), Ok(user_id)) = (&state.db_pool, Uuid::parse_str(&user.id)) {
        if let Ok((used, _)) = db::get_recent_ai_usage(pool, user_id).await {
            if used >= state.ai.rate_limit_per_hour {
                return Err(api_error(
                    StatusCode::TOO_MANY_REQUESTS,
                    "You have reached your hourly AI request limit. Please try again later.",
                ));
            }
        }
    }

    let result = crate::services::groq_service::test_connection(&state.http, &state.ai)
        .await
        .map_err(|err| api_error(err.http_status(), err.message()))?;

    if let (Some(pool), Ok(user_id)) = (&state.db_pool, Uuid::parse_str(&user.id)) {
        let _ = db::record_ai_call(pool, user_id, "test_connection", result.tokens_used).await;
    }

    Ok(Json(result))
}

async fn run_ai_action(
    state: AppState,
    user: AuthUser,
    action: AiAction,
    payload: AiRequest,
) -> Result<Json<AiResponse>, (StatusCode, Json<ApiError>)> {
    if !payload.consent {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Please confirm that your resume text may be sent to the configured AI service before continuing.",
        ));
    }
    if !state.ai.configured() {
        return Err(api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "AI Not Configured. Add AI_API_KEY in apps/backend/.env and restart the server.",
        ));
    }

    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;

    let (used, _) = db::get_recent_ai_usage(pool, user_id)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not check AI rate limit."))?;

    if used >= state.ai.rate_limit_per_hour {
        return Err(api_error(
            StatusCode::TOO_MANY_REQUESTS,
            "You have reached your hourly AI suggestion limit. Please try again later.",
        ));
    }

    // Load resume, job description, and ATS context strictly scoped to user_id.
    let (resume_text, job_description, ats_context) = match payload.analysis_id {
        Some(aid) => {
            let found = db::get_analysis_with_comparison(pool, user_id, aid)
                .await
                .map_err(|_| {
                    api_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not load analysis.")
                })?
                .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Analysis not found."))?;
            let a = found.analysis;
            let ctx = format!(
                "Score: {:?}/100\nMissing sections: {}\nMatched keywords: {}\nMissing keywords: {}\nSuggestions: {}",
                a.score,
                a.missing_sections.0,
                a.matched_keywords.0,
                a.missing_keywords.0,
                a.suggestions.0
            );
            (a.resume_text, a.job_description, ctx)
        }
        None => (
            payload.resume_text.unwrap_or_default(),
            payload.job_description.unwrap_or_default(),
            "No saved analysis attached.".to_string(),
        ),
    };

    let (items, tokens_used) = ai::generate_coach_items(
        &state.http,
        &state.ai,
        action,
        &resume_text,
        &job_description,
        &ats_context,
    )
    .await
    .map_err(|err| api_error(err.http_status(), err.message()))?;

    let _ = db::record_ai_call(pool, user_id, action.as_str(), tokens_used).await;

    let history_ids: Vec<Uuid> = db::insert_ai_history_items(pool, user_id, payload.analysis_id, &items)
        .await
        .map(|rows| rows.into_iter().map(|r| r.id).collect())
        .unwrap_or_default();

    if let Some(aid) = payload.analysis_id {
        if let Ok(json_items) = serde_json::to_value(&items) {
            let _ = db::save_analysis_corrections(pool, user_id, aid, &json_items).await;
        }
    }

    let remaining = (state.ai.rate_limit_per_hour - used - 1).max(0);

    Ok(Json(AiResponse {
        action: action.as_str().to_string(),
        items,
        history_ids,
        tokens_used,
        note: "Suggestions use your existing text only and do not guarantee passing any employer ATS. Review carefully before copying.",
        remaining_calls: remaining,
    }))
}

async fn ai_improve_summary(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<AiRequest>,
) -> Result<Json<AiResponse>, (StatusCode, Json<ApiError>)> {
    run_ai_action(state, user, AiAction::ImproveSummary, payload).await
}

async fn ai_improve_project(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<AiRequest>,
) -> Result<Json<AiResponse>, (StatusCode, Json<ApiError>)> {
    run_ai_action(state, user, AiAction::ImproveProject, payload).await
}

async fn ai_fix_grammar(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<AiRequest>,
) -> Result<Json<AiResponse>, (StatusCode, Json<ApiError>)> {
    run_ai_action(state, user, AiAction::FixGrammar, payload).await
}

async fn ai_tailor_resume(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<AiRequest>,
) -> Result<Json<AiResponse>, (StatusCode, Json<ApiError>)> {
    run_ai_action(state, user, AiAction::TailorResume, payload).await
}

async fn ai_analyze_missing_keywords(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<AiRequest>,
) -> Result<Json<AiResponse>, (StatusCode, Json<ApiError>)> {
    run_ai_action(state, user, AiAction::AnalyzeMissingKeywords, payload).await
}

async fn ai_improvement_roadmap(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<AiRequest>,
) -> Result<Json<AiResponse>, (StatusCode, Json<ApiError>)> {
    run_ai_action(state, user, AiAction::ImprovementRoadmap, payload).await
}

async fn ai_list_history(
    State(state): State<AppState>,
    user: AuthUser,
    axum::extract::Query(query): axum::extract::Query<HistoryQuery>,
) -> Result<Json<Vec<AiHistoryRecord>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    db::list_ai_history(pool, user_id, query.analysis_id)
        .await
        .map(Json)
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not load AI history."))
}

async fn ai_update_suggestion_status(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<UpdateSuggestionStatusRequest>,
) -> Result<Json<AiHistoryRecord>, (StatusCode, Json<ApiError>)> {
    let status = payload.status.trim().to_lowercase();
    if !matches!(status.as_str(), "pending" | "accepted" | "rejected") {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Status must be 'pending', 'accepted', or 'rejected'.",
        ));
    }

    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    match db::update_ai_history_status(pool, user_id, payload.id, &status).await {
        Ok(Some(rec)) => Ok(Json(rec)),
        Ok(None) => Err(api_error(StatusCode::NOT_FOUND, "Suggestion not found.")),
        Err(_) => Err(api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not update suggestion status.",
        )),
    }
}

async fn ai_delete_history(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<DeleteResponse>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let history_id = parse_id_uuid(&raw_id)?;

    match db::delete_ai_history_item(pool, user_id, history_id).await {
        Ok(true) => Ok(Json(DeleteResponse { deleted: true })),
        Ok(false) => Err(api_error(StatusCode::NOT_FOUND, "History item not found.")),
        Err(_) => Err(api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not delete AI history item.",
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::AiConfig;
    use std::time::Duration;

    fn test_state() -> AppState {
        AppState {
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(5))
                .build()
                .unwrap(),
            supabase_url: "https://example.supabase.co".to_string(),
            supabase_publishable_key: "sb_publishable_test".to_string(),
            supabase_service_role_key: String::new(),
            supabase_storage_bucket: "student-resumes".to_string(),
            allowed_origins: vec!["http://127.0.0.1:3000".to_string()],
            ai: AiConfig {
                provider: crate::ai_provider::AiProvider::Groq,
                api_key: String::new(),
                base_url: "https://api.groq.com/openai/v1".to_string(),
                model: String::new(),
                rate_limit_per_hour: 10,
                timeout_secs: 5,
            },
            embeddings: crate::ai_provider::EmbeddingConfig {
                provider: String::new(),
                api_key: String::new(),
                base_url: String::new(),
                model: String::new(),
                dimensions: None,
                timeout_secs: 5,
            },
            db_pool: None,
        }
    }

    async fn spawn_test_server() -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let app = create_router(test_state());
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        format!("http://{addr}")
    }

    #[tokio::test]
    async fn health_and_unknown_api_route() {
        let base = spawn_test_server().await;
        let client = reqwest::Client::new();

        let health = client.get(format!("{base}/api/health")).send().await.unwrap();
        assert_eq!(health.status(), StatusCode::OK);
        assert_eq!(health.text().await.unwrap(), "ok");

        let unknown = client
            .get(format!("{base}/api/does-not-exist"))
            .send()
            .await
            .unwrap();
        assert_eq!(unknown.status(), StatusCode::NOT_FOUND);
        let body: serde_json::Value = unknown.json().await.unwrap();
        assert!(body.get("error").is_some());
    }

    #[tokio::test]
    async fn resume_endpoints_require_auth() {
        let base = spawn_test_server().await;
        let client = reqwest::Client::new();
        let sample_id = Uuid::new_v4();

        let upload = client
            .post(format!("{base}/api/resumes/upload"))
            .send()
            .await
            .unwrap();
        assert_eq!(upload.status(), StatusCode::UNAUTHORIZED);

        let list = client
            .get(format!("{base}/api/resumes"))
            .send()
            .await
            .unwrap();
        assert_eq!(list.status(), StatusCode::UNAUTHORIZED);

        let get_one = client
            .get(format!("{base}/api/resumes/{sample_id}"))
            .send()
            .await
            .unwrap();
        assert_eq!(get_one.status(), StatusCode::UNAUTHORIZED);

        let get_text = client
            .get(format!("{base}/api/resumes/{sample_id}/text"))
            .send()
            .await
            .unwrap();
        assert_eq!(get_text.status(), StatusCode::UNAUTHORIZED);

        let reprocess = client
            .post(format!("{base}/api/resumes/{sample_id}/reprocess"))
            .send()
            .await
            .unwrap();
        assert_eq!(reprocess.status(), StatusCode::UNAUTHORIZED);

        let del = client
            .delete(format!("{base}/api/resumes/{sample_id}"))
            .send()
            .await
            .unwrap();
        assert_eq!(del.status(), StatusCode::UNAUTHORIZED);

        let ai_test = client
            .post(format!("{base}/api/ai/test-connection"))
            .send()
            .await
            .unwrap();
        assert_eq!(ai_test.status(), StatusCode::UNAUTHORIZED);

        let rag_status = client
            .get(format!("{base}/api/admin/rag/status"))
            .send()
            .await
            .unwrap();
        assert_eq!(rag_status.status(), StatusCode::UNAUTHORIZED);

        let emb_test = client
            .post(format!("{base}/api/admin/embedding/test-connection"))
            .send()
            .await
            .unwrap();
        assert_eq!(emb_test.status(), StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn profile_endpoints_require_auth() {
        let base = spawn_test_server().await;
        let client = reqwest::Client::new();
        let sample_id = Uuid::new_v4();

        for (method, path) in [
            (Method::GET, "/api/profile".to_string()),
            (Method::GET, "/api/profile/social-links".to_string()),
            (Method::GET, "/api/profile/skills".to_string()),
            (Method::DELETE, format!("/api/profile/skills/{sample_id}")),
            (Method::GET, "/api/profile/certifications".to_string()),
            (Method::DELETE, format!("/api/profile/certifications/{sample_id}")),
            (Method::GET, "/api/profile/projects".to_string()),
            (Method::DELETE, format!("/api/profile/projects/{sample_id}")),
            (Method::GET, "/api/profile/experience".to_string()),
            (Method::DELETE, format!("/api/profile/experience/{sample_id}")),
            (Method::GET, "/api/profile/completion".to_string()),
        ] {
            let resp = client
                .request(method.clone(), format!("{base}{path}"))
                .send()
                .await
                .unwrap();
            assert_eq!(
                resp.status(),
                StatusCode::UNAUTHORIZED,
                "Expected 401 for {method} {path}"
            );
        }
    }

    #[tokio::test]
    async fn job_tracker_endpoints_require_auth() {
        let base = spawn_test_server().await;
        let client = reqwest::Client::new();
        let sample_id = Uuid::new_v4();
        let note_id = Uuid::new_v4();
        let rem_id = Uuid::new_v4();
        let event_id = Uuid::new_v4();
        let doc_id = Uuid::new_v4();

        for (method, path) in [
            (Method::GET, "/api/applications".to_string()),
            (Method::POST, "/api/applications".to_string()),
            (Method::GET, "/api/applications/analytics".to_string()),
            (Method::GET, "/api/applications/reminders".to_string()),
            (Method::GET, "/api/applications/export".to_string()),
            (Method::POST, "/api/applications/import".to_string()),
            (Method::GET, format!("/api/applications/{sample_id}")),
            (Method::PUT, format!("/api/applications/{sample_id}")),
            (Method::PATCH, format!("/api/applications/{sample_id}/status")),
            (Method::POST, format!("/api/applications/{sample_id}/confirm")),
            (Method::DELETE, format!("/api/applications/{sample_id}")),
            (Method::GET, format!("/api/applications/{sample_id}/history")),
            (Method::GET, format!("/api/applications/{sample_id}/events")),
            (Method::POST, format!("/api/applications/{sample_id}/events")),
            (Method::DELETE, format!("/api/applications/{sample_id}/events/{event_id}")),
            (Method::GET, format!("/api/applications/{sample_id}/documents")),
            (Method::POST, format!("/api/applications/{sample_id}/documents")),
            (Method::DELETE, format!("/api/applications/{sample_id}/documents/{doc_id}")),
            (Method::GET, format!("/api/applications/{sample_id}/notes")),
            (Method::POST, format!("/api/applications/{sample_id}/notes")),
            (Method::PUT, format!("/api/applications/{sample_id}/notes/{note_id}")),
            (Method::DELETE, format!("/api/applications/{sample_id}/notes/{note_id}")),
            (Method::GET, format!("/api/applications/{sample_id}/reminders")),
            (Method::POST, format!("/api/applications/{sample_id}/reminders")),
            (Method::PUT, format!("/api/applications/{sample_id}/reminders/{rem_id}")),
            (Method::DELETE, format!("/api/applications/{sample_id}/reminders/{rem_id}")),
            (Method::POST, format!("/api/applications/{sample_id}/analyze-description")),
            (Method::POST, format!("/api/applications/{sample_id}/ai-prep")),
            (Method::POST, format!("/api/applications/{sample_id}/resume-match")),
        ] {
            let resp = client
                .request(method.clone(), format!("{base}{path}"))
                .send()
                .await
                .unwrap();
            assert_eq!(
                resp.status(),
                StatusCode::UNAUTHORIZED,
                "Expected 401 for {method} {path}"
            );
        }
    }

    #[test]
    fn extracted_docx_text_scores_deterministically_with_existing_engine() {
        use std::io::{Cursor, Write};
        use zip::write::SimpleFileOptions;

        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = zip::ZipWriter::new(&mut cursor);
            zip.start_file("word/document.xml", SimpleFileOptions::default())
                .unwrap();
            let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<w:document><w:body>
  <w:p><w:r><w:t>Alice Student | alice@example.com | +91 9876543210</w:t></w:r></w:p>
  <w:p><w:r><w:t>Education</w:t></w:r></w:p>
  <w:p><w:r><w:t>B.Tech Computer Science, 2026</w:t></w:r></w:p>
  <w:p><w:r><w:t>Skills</w:t></w:r></w:p>
  <w:p><w:r><w:t>Rust, PostgreSQL, REST API, Docker, Git</w:t></w:r></w:p>
  <w:p><w:r><w:t>Projects</w:t></w:r></w:p>
  <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>Built an ATS Resume Checker backend using Rust, Axum, PostgreSQL, and REST APIs serving 100+ test requests.</w:t></w:r></w:p>
</w:body></w:document>"#;
            zip.write_all(xml.as_bytes()).unwrap();
            zip.finish().unwrap();
        }

        let bytes = cursor.into_inner();
        let kind = parser::validate_file("alice.docx", None, &bytes).unwrap();
        let extracted = parser::extract_resume(&bytes, kind).unwrap();

        let jd = "Required skills: Rust, PostgreSQL, REST API, Docker. Responsibilities: build backend APIs.";
        let score1 = scoring::score_resume(&extracted.text, jd).unwrap();
        let score2 = scoring::score_resume(&extracted.text, jd).unwrap();

        assert_eq!(score1.total, score2.total);
        assert!(score1.total >= 60);
        assert!(!score1.matched_keywords.is_empty());
    }
}
