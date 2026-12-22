use axum::{
    extract::{DefaultBodyLimit, Path as AxumPath, State},
    http::StatusCode,
    response::Redirect,
    routing::{get, post},
    Json, Router,
};
use serde::Serialize;
use std::path::Path;
use tower_http::services::ServeDir;
use uuid::Uuid;

use crate::{
    auth::AuthUser,
    db::{
        self, AnalysesListResponse, AnalysisDetail, CreateAnalysisRequest, ProfileInput,
        StudentProfile,
    },
    scoring::{self, ScoreRequest, ScoreResponse},
    AppState,
};

#[derive(Serialize)]
struct PublicConfig {
    supabase_url: String,
    supabase_publishable_key: String,
}

#[derive(Serialize)]
struct ApiError {
    error: &'static str,
}

#[derive(Serialize)]
struct DeleteResponse {
    deleted: bool,
}

pub fn create_router(state: AppState) -> Router {
    let frontend_dir = find_frontend_dir();

    Router::new()
        .route("/", get(root_redirect))
        .route("/api/health", get(health_check))
        .route("/api/config", get(public_config))
        .route("/api/me", get(get_me))
        .route("/api/profile", get(get_profile).put(save_profile))
        .route("/api/score", post(score_resume))
        .route("/api/analyses", get(list_analyses).post(create_analysis))
        .route(
            "/api/analyses/{id}",
            get(get_analysis).delete(delete_analysis),
        )
        // Limit JSON request bodies to 256 KB so oversized payloads are rejected early.
        .layer(DefaultBodyLimit::max(256 * 1024))
        .with_state(state)
        .fallback_service(ServeDir::new(frontend_dir))
}

fn find_frontend_dir() -> &'static str {
    if Path::new("../frontend").is_dir() {
        "../frontend"
    } else if Path::new("frontend").is_dir() {
        "frontend"
    } else {
        eprintln!(
            "Error: Could not find the 'frontend' folder. \
             Run `cargo run` from inside `ats-checker/backend`."
        );
        std::process::exit(1);
    }
}

fn api_error(status: StatusCode, message: &'static str) -> (StatusCode, Json<ApiError>) {
    (status, Json(ApiError { error: message }))
}

fn parse_user_uuid(user: &AuthUser) -> Result<Uuid, (StatusCode, Json<ApiError>)> {
    Uuid::parse_str(&user.id)
        .map_err(|_| api_error(StatusCode::UNAUTHORIZED, "Invalid user ID in session."))
}

fn parse_id_uuid(raw_id: &str) -> Result<Uuid, (StatusCode, Json<ApiError>)> {
    Uuid::parse_str(raw_id)
        .map_err(|_| api_error(StatusCode::BAD_REQUEST, "Invalid analysis ID format."))
}

fn require_pool<'a>(
    state: &'a AppState,
) -> Result<&'a sqlx::PgPool, (StatusCode, Json<ApiError>)> {
    state.db_pool.as_ref().ok_or_else(|| {
        api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "Database is not connected yet. Set DATABASE_URL (Session pooler URI) in backend/.env and restart the server.",
        )
    })
}

async fn root_redirect() -> Redirect {
    Redirect::to("/login.html")
}

async fn health_check() -> &'static str {
    "ok"
}

/// Sends ONLY the public Supabase Project URL and Publishable key to the frontend.
/// Never sends secret keys, service_role keys, or DATABASE_URL.
async fn public_config(State(state): State<AppState>) -> Json<PublicConfig> {
    Json(PublicConfig {
        supabase_url: state.supabase_url,
        supabase_publishable_key: state.supabase_publishable_key,
    })
}

/// Protected endpoint to verify that the student's Supabase access token is valid.
async fn get_me(user: AuthUser) -> Json<AuthUser> {
    Json(user)
}

/// Protected endpoint returning only the logged-in student's profile row.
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

/// Protected endpoint creating/updating only the logged-in student's own profile row.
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

/// Protected endpoint that scores resume_text against job_description.
/// Never logs resume contents.
async fn score_resume(
    _user: AuthUser,
    Json(payload): Json<ScoreRequest>,
) -> Result<Json<ScoreResponse>, (StatusCode, Json<ApiError>)> {
    match scoring::score_resume(&payload.resume_text, &payload.job_description) {
        Ok(result) => Ok(Json(result)),
        Err(message) => Err(api_error(StatusCode::BAD_REQUEST, message)),
    }
}

/// Protected endpoint saving resume, job description, and analysis in ONE transaction.
/// Computes the score on the server and never logs resume text.
async fn create_analysis(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<CreateAnalysisRequest>,
) -> Result<(StatusCode, Json<AnalysisDetail>), (StatusCode, Json<ApiError>)> {
    let score_result = scoring::score_resume(&payload.resume_text, &payload.job_description)
        .map_err(|msg| api_error(StatusCode::BAD_REQUEST, msg))?;

    let file_name = payload
        .file_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Pasted resume");
    if file_name.chars().count() > 200 {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "File name is too long (max 200 characters).",
        ));
    }

    let job_title = payload
        .job_title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Untitled Job");
    if job_title.chars().count() > 120 {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Job title is too long (max 120 characters).",
        ));
    }

    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;

    let saved = db::create_analysis(
        pool,
        user_id,
        file_name,
        payload.resume_text.trim(),
        job_title,
        payload.job_description.trim(),
        Some(&score_result),
    )
    .await
    .map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not save your analysis. Make sure db/schema.sql has been run in Supabase.",
        )
    })?;

    Ok((StatusCode::CREATED, Json(saved)))
}

/// Protected endpoint listing past checks, latest score, and best score for user_id only.
async fn list_analyses(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<AnalysesListResponse>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;

    db::list_analyses(pool, user_id).await.map(Json).map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not load saved checks. Make sure db/schema.sql has been run in Supabase.",
        )
    })
}

/// Protected endpoint returning one analysis belonging to user_id only.
async fn get_analysis(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<AnalysisDetail>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let analysis_id = parse_id_uuid(&raw_id)?;

    match db::get_analysis(pool, user_id, analysis_id).await {
        Ok(Some(detail)) => Ok(Json(detail)),
        Ok(None) => Err(api_error(
            StatusCode::NOT_FOUND,
            "Analysis not found.",
        )),
        Err(_) => Err(api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not load this analysis.",
        )),
    }
}

/// Protected endpoint deleting an analysis along with its saved resume and job description.
async fn delete_analysis(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<DeleteResponse>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_user_uuid(&user)?;
    let analysis_id = parse_id_uuid(&raw_id)?;

    match db::delete_analysis(pool, user_id, analysis_id).await {
        Ok(true) => Ok(Json(DeleteResponse { deleted: true })),
        Ok(false) => Err(api_error(
            StatusCode::NOT_FOUND,
            "Analysis not found.",
        )),
        Err(_) => Err(api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not delete this analysis.",
        )),
    }
}
