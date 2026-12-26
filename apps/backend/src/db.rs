use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::{postgres::PgPoolOptions, types::Json, FromRow, PgPool};
use std::time::Duration;
use uuid::Uuid;

use crate::scoring::ScoreResponse;

const SCHEMA_SQL: &str = include_str!("../../../database/schema.sql");
const RAG_SCHEMA_SQL: &str = include_str!("../../../database/rag_schema.sql");

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct StudentProfile {
    pub id: Uuid,
    pub user_id: Uuid,
    pub full_name: String,
    pub dept: String,
    pub sec: String,
    pub sprn_number: String,
    pub year: String,
    pub phone_number: String,
    pub email: String,
    pub college_name: String,
    pub graduation_year: String,
    pub location: String,
    pub target_job_role: String,
    pub preferred_industry: String,
    pub preferred_location: String,
    pub employment_type: String,
    pub career_objective: String,
    pub internship_preference: String,
    pub preferred_tech_stack: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct ProfileInput {
    pub full_name: String,
    pub dept: String,
    pub sec: String,
    pub sprn_number: String,
    pub year: String,
    pub phone_number: String,
    #[serde(default)]
    pub college_name: String,
    #[serde(default)]
    pub graduation_year: String,
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub target_job_role: String,
    #[serde(default)]
    pub preferred_industry: String,
    #[serde(default)]
    pub preferred_location: String,
    #[serde(default)]
    pub employment_type: String,
    #[serde(default)]
    pub career_objective: String,
    #[serde(default)]
    pub internship_preference: String,
    #[serde(default)]
    pub preferred_tech_stack: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct ResumeRecord {
    pub id: Uuid,
    pub file_name: String,
    pub file_type: Option<String>,
    pub mime_type: Option<String>,
    pub file_size: Option<i32>,
    pub extraction_status: String,
    pub stored_in_bucket: bool,
    pub char_count: i64,
    pub linked_analyses_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct ResumeTextDetail {
    pub id: Uuid,
    pub file_name: String,
    pub file_type: Option<String>,
    pub extraction_status: String,
    pub resume_text: String,
    pub stored_in_bucket: bool,
    pub char_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

pub enum DeleteResumeOutcome {
    NotFound,
    HasLinkedAnalyses(i64),
    Deleted(Option<String>),
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct JobRecord {
    pub id: Uuid,
    pub title: String,
    pub description: String,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateJobRequest {
    pub title: Option<String>,
    pub description: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateAnalysisRequest {
    pub resume_id: Option<Uuid>,
    pub job_id: Option<Uuid>,
    pub file_name: Option<String>,
    pub resume_text: Option<String>,
    pub job_title: Option<String>,
    pub job_description: Option<String>,
    #[serde(default)]
    pub job_company: Option<String>,
    #[serde(default)]
    pub job_location: Option<String>,
    #[serde(default)]
    pub job_url: Option<String>,
    #[serde(default)]
    pub run_ai: Option<bool>,
    #[serde(default)]
    pub ai_consent: Option<bool>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct AnalysisSummary {
    pub id: Uuid,
    pub file_name: String,
    pub job_title: String,
    pub job_company: String,
    pub score: Option<i32>,
    pub created_at: String,
}

#[derive(Debug, Serialize)]
pub struct AnalysesListResponse {
    pub checks: Vec<AnalysisSummary>,
    pub latest_score: Option<i32>,
    pub best_score: Option<i32>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct AnalysisDetail {
    pub id: Uuid,
    pub resume_id: Uuid,
    pub job_id: Uuid,
    pub file_name: String,
    pub resume_text: String,
    pub stored_in_bucket: bool,
    pub job_title: String,
    pub job_description: String,
    pub job_company: String,
    pub job_location: String,
    pub job_url: String,
    pub score: Option<i32>,
    pub breakdown: Option<Json<Value>>,
    pub matched_keywords: Json<Value>,
    pub missing_keywords: Json<Value>,
    pub missing_sections: Json<Value>,
    pub suggestions: Json<Value>,
    pub corrections: Json<Value>,
    pub created_at: String,
}

#[derive(Debug, Serialize)]
pub struct AnalysisWithComparison {
    #[serde(flatten)]
    pub analysis: AnalysisDetail,
    pub previous_analysis: Option<PreviousAnalysisComparison>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct PreviousAnalysisComparison {
    pub id: Uuid,
    pub job_title: String,
    pub score: Option<i32>,
    pub matched_keywords: Json<Value>,
    pub missing_keywords: Json<Value>,
    pub created_at: String,
}

#[derive(Debug, Serialize)]
pub struct DashboardStats {
    pub latest_score: Option<i32>,
    pub best_score: Option<i32>,
    pub average_score: Option<i32>,
    pub total_checks: i64,
}

#[derive(Debug, Serialize, FromRow)]
pub struct ProgressPoint {
    pub id: Uuid,
    pub job_title: String,
    pub score: i32,
    pub created_at: String,
}

#[derive(Debug, Serialize)]
pub struct DashboardFixes {
    pub latest_analysis_id: Option<Uuid>,
    pub latest_job_title: Option<String>,
    pub missing_sections: Vec<String>,
    pub missing_keywords: Vec<String>,
    pub suggestions: Vec<String>,
}

/// Connects to Supabase PostgreSQL using DATABASE_URL from apps/backend/.env.
/// Never logs the connection string, password, or resume text.
pub async fn connect_pool(database_url: &str) -> Option<PgPool> {
    if database_url.is_empty() {
        eprintln!(
            "Warning: DATABASE_URL is empty in apps/backend/.env. \
             Database endpoints will return 503 until configured."
        );
        return None;
    }

    match PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(8))
        .connect(database_url)
        .await
    {
        Ok(pool) => {
            println!("Connected to Supabase PostgreSQL.");
            Some(pool)
        }
        Err(_) => {
            eprintln!(
                "Warning: Could not connect to Supabase PostgreSQL using DATABASE_URL. \
                 On IPv4-only networks, copy the 'Session pooler' URI from Supabase -> Connect \
                 into apps/backend/.env and restart the server."
            );
            None
        }
    }
}

/// Applies the idempotent db/schema.sql migration safely on startup.
/// Never drops tables or deletes user data.
pub async fn ensure_schema(pool: &PgPool) {
    match sqlx::raw_sql(SCHEMA_SQL).execute(pool).await {
        Ok(_) => println!("Database schema verified (tables, indexes, RLS, and trigger ready)."),
        Err(err) => {
            eprintln!(
                "Warning: Automatic schema check could not finish ({}). \
                 Run db/schema.sql manually in Supabase SQL Editor.",
                err.to_string().lines().next().unwrap_or("SQL error")
            );
        }
    }
}

/// Applies the idempotent db/rag_schema.sql migration (pgvector + knowledge base tables + RPC).
/// Never drops tables or overwrites an existing embedding configuration row with a different model.
pub async fn ensure_rag_schema(pool: &PgPool) {
    match sqlx::raw_sql(RAG_SCHEMA_SQL).execute(pool).await {
        Ok(_) => println!(
            "RAG pgvector schema verified (vector ext, knowledge tables, HNSW index, RPC, and RLS ready)."
        ),
        Err(err) => {
            eprintln!(
                "Warning: Automatic RAG pgvector schema check could not finish ({}). \
                 Run db/rag_schema.sql manually in Supabase SQL Editor.",
                err.to_string().lines().next().unwrap_or("SQL error")
            );
        }
    }
}

/// Seeds row id=1 in public.ats_embedding_config ONLY if empty, so incompatible models are never silently mixed.
pub async fn seed_embedding_config_if_empty(
    pool: &PgPool,
    provider: &str,
    model_name: &str,
    dimensions: usize,
) {
    let res = sqlx::query(
        "INSERT INTO public.ats_embedding_config (id, provider, model_name, dimensions)
         VALUES (1, $1, $2, $3)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(provider)
    .bind(model_name)
    .bind(dimensions as i32)
    .execute(pool)
    .await;

    if let Err(err) = res {
        eprintln!(
            "Warning: Could not seed ats_embedding_config ({}).",
            err.to_string().lines().next().unwrap_or("SQL error")
        );
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct RagDbStatus {
    pub pgvector_ready: bool,
    pub knowledge_document_count: i64,
    pub knowledge_chunk_count: i64,
    pub active_embedding_model: Option<String>,
    pub active_embedding_dimensions: Option<i32>,
}

/// Checks live database readiness for pgvector extension, knowledge tables, and similarity RPC.
pub async fn get_rag_db_status(pool: &PgPool) -> RagDbStatus {
    let ready: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')
            AND EXISTS (SELECT 1 FROM information_schema.tables
                        WHERE table_schema = 'public' AND table_name = 'ats_knowledge_documents')
            AND EXISTS (SELECT 1 FROM information_schema.tables
                        WHERE table_schema = 'public' AND table_name = 'ats_knowledge_chunks')
            AND EXISTS (SELECT 1 FROM pg_proc p
                        INNER JOIN pg_namespace n ON n.oid = p.pronamespace
                        WHERE n.nspname = 'public' AND p.proname = 'match_ats_knowledge_chunks')",
    )
    .fetch_one(pool)
    .await
    .unwrap_or(false);

    if !ready {
        return RagDbStatus {
            pgvector_ready: false,
            knowledge_document_count: 0,
            knowledge_chunk_count: 0,
            active_embedding_model: None,
            active_embedding_dimensions: None,
        };
    }

    let doc_count: i64 = sqlx::query_scalar("SELECT COUNT(*)::bigint FROM public.ats_knowledge_documents")
        .fetch_one(pool)
        .await
        .unwrap_or(0);
    let chunk_count: i64 = sqlx::query_scalar("SELECT COUNT(*)::bigint FROM public.ats_knowledge_chunks")
        .fetch_one(pool)
        .await
        .unwrap_or(0);
    let cfg: Option<(String, i32)> = sqlx::query_as(
        "SELECT model_name, dimensions FROM public.ats_embedding_config WHERE id = 1",
    )
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();

    RagDbStatus {
        pgvector_ready: true,
        knowledge_document_count: doc_count,
        knowledge_chunk_count: chunk_count,
        active_embedding_model: cfg.as_ref().map(|(m, _)| m.clone()),
        active_embedding_dimensions: cfg.map(|(_, d)| d),
    }
}

pub fn validate_profile_input(input: &ProfileInput) -> Result<(), &'static str> {
    let checks = [
        (input.full_name.trim(), 100, "Please enter your full name (max 100 characters)."),
        (input.dept.trim(), 60, "Please enter your department (max 60 characters)."),
        (input.sec.trim(), 20, "Please enter your section (max 20 characters)."),
        (input.sprn_number.trim(), 40, "Please enter your SPRN number (max 40 characters)."),
        (input.year.trim(), 20, "Please select your year of study."),
    ];

    for (val, max_len, err_msg) in checks {
        if val.is_empty() || val.chars().count() > max_len {
            return Err(err_msg);
        }
    }

    let phone = input.phone_number.trim();
    let digit_count = phone.chars().filter(|c| c.is_ascii_digit()).count();
    if digit_count < 7 || digit_count > 15 || phone.chars().count() > 20 {
        return Err("Please enter a valid phone number (7 to 15 digits).");
    }

    let allowed_years = [
        "1st Year",
        "2nd Year",
        "3rd Year",
        "4th Year",
        "Postgraduate",
        "Graduated",
    ];
    if !allowed_years.contains(&input.year.trim()) {
        return Err("Please select a valid academic year.");
    }

    let optional_checks = [
        (input.college_name.trim(), 150, "College / University name is too long (max 150 characters)."),
        (input.graduation_year.trim(), 20, "Graduation year is too long (max 20 characters)."),
        (input.location.trim(), 120, "Location is too long (max 120 characters)."),
        (input.target_job_role.trim(), 120, "Target job role is too long (max 120 characters)."),
        (input.preferred_industry.trim(), 120, "Preferred industry is too long (max 120 characters)."),
        (input.preferred_location.trim(), 120, "Preferred location is too long (max 120 characters)."),
        (input.employment_type.trim(), 40, "Employment type is too long (max 40 characters)."),
        (input.career_objective.trim(), 1500, "Career objective is too long (max 1500 characters)."),
        (input.internship_preference.trim(), 120, "Internship preference is too long (max 120 characters)."),
        (input.preferred_tech_stack.trim(), 500, "Preferred tech stack is too long (max 500 characters)."),
    ];
    for (val, max_len, err_msg) in optional_checks {
        if val.chars().count() > max_len {
            return Err(err_msg);
        }
    }

    let emp = input.employment_type.trim();
    if !emp.is_empty() {
        let allowed_emp = ["Internship", "Full-time", "Part-time", "Contract", "Freelance"];
        if !allowed_emp.contains(&emp) {
            return Err("Please select a valid employment type.");
        }
    }

    Ok(())
}

/// Returns the user's role from public.user_roles (defaults to "student" if no row exists).
pub async fn get_user_role(pool: &PgPool, user_id: Uuid) -> Result<String, sqlx::Error> {
    let row: Option<(String,)> =
        sqlx::query_as("SELECT role FROM public.user_roles WHERE user_id = $1")
            .bind(user_id)
            .fetch_optional(pool)
            .await?;

    Ok(row
        .map(|(r,)| r)
        .filter(|r| r == "admin" || r == "student")
        .unwrap_or_else(|| "student".to_string()))
}

/* ---------- Profiles ---------- */

pub async fn get_profile(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<Option<StudentProfile>, sqlx::Error> {
    sqlx::query_as::<_, StudentProfile>(
        "SELECT id, user_id, full_name, dept, sec, sprn_number, year, phone_number, email,
                college_name, graduation_year, location, target_job_role, preferred_industry,
                preferred_location, employment_type, career_objective, internship_preference,
                preferred_tech_stack,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at
         FROM public.profiles
         WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

pub async fn upsert_profile(
    pool: &PgPool,
    user_id: Uuid,
    email: &str,
    input: &ProfileInput,
) -> Result<StudentProfile, sqlx::Error> {
    sqlx::query_as::<_, StudentProfile>(
        "INSERT INTO public.profiles (
            user_id, full_name, dept, sec, sprn_number, year, phone_number, email,
            college_name, graduation_year, location, target_job_role, preferred_industry,
            preferred_location, employment_type, career_objective, internship_preference,
            preferred_tech_stack, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, now())
         ON CONFLICT (user_id) DO UPDATE SET
            full_name = EXCLUDED.full_name,
            dept = EXCLUDED.dept,
            sec = EXCLUDED.sec,
            sprn_number = EXCLUDED.sprn_number,
            year = EXCLUDED.year,
            phone_number = EXCLUDED.phone_number,
            email = EXCLUDED.email,
            college_name = EXCLUDED.college_name,
            graduation_year = EXCLUDED.graduation_year,
            location = EXCLUDED.location,
            target_job_role = EXCLUDED.target_job_role,
            preferred_industry = EXCLUDED.preferred_industry,
            preferred_location = EXCLUDED.preferred_location,
            employment_type = EXCLUDED.employment_type,
            career_objective = EXCLUDED.career_objective,
            internship_preference = EXCLUDED.internship_preference,
            preferred_tech_stack = EXCLUDED.preferred_tech_stack,
            updated_at = now()
         RETURNING id, user_id, full_name, dept, sec, sprn_number, year, phone_number, email,
                   college_name, graduation_year, location, target_job_role, preferred_industry,
                   preferred_location, employment_type, career_objective, internship_preference,
                   preferred_tech_stack,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at",
    )
    .bind(user_id)
    .bind(input.full_name.trim())
    .bind(input.dept.trim())
    .bind(input.sec.trim())
    .bind(input.sprn_number.trim())
    .bind(input.year.trim())
    .bind(input.phone_number.trim())
    .bind(email.trim())
    .bind(input.college_name.trim())
    .bind(input.graduation_year.trim())
    .bind(input.location.trim())
    .bind(input.target_job_role.trim())
    .bind(input.preferred_industry.trim())
    .bind(input.preferred_location.trim())
    .bind(input.employment_type.trim())
    .bind(input.career_objective.trim())
    .bind(input.internship_preference.trim())
    .bind(input.preferred_tech_stack.trim())
    .fetch_one(pool)
    .await
}

/* ---------- Resumes ---------- */

#[allow(clippy::too_many_arguments)]
pub async fn create_resume(
    pool: &PgPool,
    user_id: Uuid,
    resume_id: Uuid,
    file_name: &str,
    file_type: Option<&str>,
    resume_text: &str,
    storage_path: Option<&str>,
    mime_type: Option<&str>,
    file_size: Option<i32>,
    extraction_status: &str,
) -> Result<ResumeRecord, sqlx::Error> {
    sqlx::query_as::<_, ResumeRecord>(
        "INSERT INTO public.resumes (
            id, user_id, file_name, file_type, resume_text, storage_path,
            mime_type, file_size, extraction_status, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
         RETURNING id, file_name, file_type, mime_type, file_size, extraction_status,
                   (storage_path IS NOT NULL) AS stored_in_bucket,
                   char_length(resume_text)::bigint AS char_count,
                   0::bigint AS linked_analyses_count,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at",
    )
    .bind(resume_id)
    .bind(user_id)
    .bind(file_name)
    .bind(file_type)
    .bind(resume_text)
    .bind(storage_path)
    .bind(mime_type)
    .bind(file_size)
    .bind(extraction_status)
    .fetch_one(pool)
    .await
}

pub async fn list_resumes(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<Vec<ResumeRecord>, sqlx::Error> {
    sqlx::query_as::<_, ResumeRecord>(
        "SELECT r.id, r.file_name, r.file_type, r.mime_type, r.file_size, r.extraction_status,
                (r.storage_path IS NOT NULL) AS stored_in_bucket,
                char_length(r.resume_text)::bigint AS char_count,
                (SELECT COUNT(*)::bigint FROM public.analyses a
                 WHERE a.resume_id = r.id AND a.user_id = $1) AS linked_analyses_count,
                to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                to_char(r.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at
         FROM public.resumes r
         WHERE r.user_id = $1
         ORDER BY r.created_at DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
}

pub async fn get_resume_record(
    pool: &PgPool,
    user_id: Uuid,
    resume_id: Uuid,
) -> Result<Option<ResumeRecord>, sqlx::Error> {
    sqlx::query_as::<_, ResumeRecord>(
        "SELECT r.id, r.file_name, r.file_type, r.mime_type, r.file_size, r.extraction_status,
                (r.storage_path IS NOT NULL) AS stored_in_bucket,
                char_length(r.resume_text)::bigint AS char_count,
                (SELECT COUNT(*)::bigint FROM public.analyses a
                 WHERE a.resume_id = r.id AND a.user_id = $2) AS linked_analyses_count,
                to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                to_char(r.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at
         FROM public.resumes r
         WHERE r.id = $1 AND r.user_id = $2",
    )
    .bind(resume_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

pub async fn get_resume_text_detail(
    pool: &PgPool,
    user_id: Uuid,
    resume_id: Uuid,
) -> Result<Option<ResumeTextDetail>, sqlx::Error> {
    sqlx::query_as::<_, ResumeTextDetail>(
        "SELECT id, file_name, file_type, extraction_status, resume_text,
                (storage_path IS NOT NULL) AS stored_in_bucket,
                char_length(resume_text)::bigint AS char_count,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at
         FROM public.resumes
         WHERE id = $1 AND user_id = $2",
    )
    .bind(resume_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

pub async fn get_resume_for_reprocess(
    pool: &PgPool,
    user_id: Uuid,
    resume_id: Uuid,
) -> Result<Option<(String, Option<String>, Option<String>, Option<String>)>, sqlx::Error> {
    sqlx::query_as(
        "SELECT file_name, file_type, mime_type, storage_path
         FROM public.resumes
         WHERE id = $1 AND user_id = $2",
    )
    .bind(resume_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

pub async fn update_resume_extraction(
    pool: &PgPool,
    user_id: Uuid,
    resume_id: Uuid,
    resume_text: &str,
    extraction_status: &str,
) -> Result<Option<ResumeRecord>, sqlx::Error> {
    let updated: Option<(Uuid,)> = sqlx::query_as(
        "UPDATE public.resumes
         SET resume_text = $3,
             extraction_status = $4,
             updated_at = now()
         WHERE id = $1 AND user_id = $2
         RETURNING id",
    )
    .bind(resume_id)
    .bind(user_id)
    .bind(resume_text)
    .bind(extraction_status)
    .fetch_optional(pool)
    .await?;

    if updated.is_none() {
        return Ok(None);
    }
    get_resume_record(pool, user_id, resume_id).await
}

pub async fn get_resume_text(
    pool: &PgPool,
    user_id: Uuid,
    resume_id: Uuid,
) -> Result<Option<(String, String, String)>, sqlx::Error> {
    sqlx::query_as(
        "SELECT file_name, resume_text, extraction_status
         FROM public.resumes
         WHERE id = $1 AND user_id = $2",
    )
    .bind(resume_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

/// Safely deletes a resume owned by user_id.
/// If analyses reference this resume and `delete_analyses` is false, returns HasLinkedAnalyses(count)
/// so the frontend can ask for explicit confirmation before removing analysis history.
pub async fn delete_resume_safe(
    pool: &PgPool,
    user_id: Uuid,
    resume_id: Uuid,
    delete_analyses: bool,
) -> Result<DeleteResumeOutcome, sqlx::Error> {
    let mut tx = pool.begin().await?;

    let found: Option<(Option<String>,)> = sqlx::query_as(
        "SELECT storage_path FROM public.resumes WHERE id = $1 AND user_id = $2",
    )
    .bind(resume_id)
    .bind(user_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((storage_path,)) = found else {
        tx.rollback().await?;
        return Ok(DeleteResumeOutcome::NotFound);
    };

    let (linked_count,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*)::bigint FROM public.analyses WHERE resume_id = $1 AND user_id = $2",
    )
    .bind(resume_id)
    .bind(user_id)
    .fetch_one(&mut *tx)
    .await?;

    if linked_count > 0 && !delete_analyses {
        tx.rollback().await?;
        return Ok(DeleteResumeOutcome::HasLinkedAnalyses(linked_count));
    }

    if linked_count > 0 {
        let job_ids: Vec<(Uuid,)> = sqlx::query_as(
            "SELECT job_id FROM public.analyses WHERE resume_id = $1 AND user_id = $2",
        )
        .bind(resume_id)
        .bind(user_id)
        .fetch_all(&mut *tx)
        .await?;

        sqlx::query("DELETE FROM public.analyses WHERE resume_id = $1 AND user_id = $2")
            .bind(resume_id)
            .bind(user_id)
            .execute(&mut *tx)
            .await?;

        for (jid,) in job_ids {
            sqlx::query(
                "DELETE FROM public.job_descriptions
                 WHERE id = $1 AND user_id = $2
                   AND NOT EXISTS (SELECT 1 FROM public.analyses WHERE job_id = $1)",
            )
            .bind(jid)
            .bind(user_id)
            .execute(&mut *tx)
            .await?;
        }
    }

    sqlx::query("DELETE FROM public.resumes WHERE id = $1 AND user_id = $2")
        .bind(resume_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;
    Ok(DeleteResumeOutcome::Deleted(storage_path))
}

/* ---------- Job Descriptions ---------- */

pub async fn create_job(
    pool: &PgPool,
    user_id: Uuid,
    title: &str,
    description: &str,
) -> Result<JobRecord, sqlx::Error> {
    sqlx::query_as::<_, JobRecord>(
        "INSERT INTO public.job_descriptions (user_id, title, description)
         VALUES ($1, $2, $3)
         RETURNING id, title, description,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at",
    )
    .bind(user_id)
    .bind(title)
    .bind(description)
    .fetch_one(pool)
    .await
}

pub async fn list_jobs(pool: &PgPool, user_id: Uuid) -> Result<Vec<JobRecord>, sqlx::Error> {
    sqlx::query_as::<_, JobRecord>(
        "SELECT id, title, description,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
         FROM public.job_descriptions
         WHERE user_id = $1
         ORDER BY created_at DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
}

pub async fn get_job(
    pool: &PgPool,
    user_id: Uuid,
    job_id: Uuid,
) -> Result<Option<JobRecord>, sqlx::Error> {
    sqlx::query_as::<_, JobRecord>(
        "SELECT id, title, description,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
         FROM public.job_descriptions
         WHERE id = $1 AND user_id = $2",
    )
    .bind(job_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

/* ---------- Analyses ---------- */

/// Saves resume (if new), job description (if new), and analysis in ONE transaction.
/// Every query strictly uses user_id from the verified Supabase token.
/// Optional target-job details saved with a new job description.
#[derive(Debug, Default, Clone)]
pub struct JobMeta {
    pub company: String,
    pub location: String,
    pub url: String,
}

#[allow(clippy::too_many_arguments)]
pub async fn create_analysis_tx(
    pool: &PgPool,
    user_id: Uuid,
    existing_resume_id: Option<Uuid>,
    file_name: &str,
    resume_text: &str,
    existing_job_id: Option<Uuid>,
    job_title: &str,
    job_description: &str,
    job_meta: &JobMeta,
    score_result: &ScoreResponse,
) -> Result<AnalysisDetail, sqlx::Error> {
    let mut tx = pool.begin().await?;

    let (resume_id, stored_in_bucket): (Uuid, bool) = match existing_resume_id {
        Some(rid) => {
            let row: (Option<String>,) = sqlx::query_as(
                "SELECT storage_path FROM public.resumes WHERE id = $1 AND user_id = $2",
            )
            .bind(rid)
            .bind(user_id)
            .fetch_one(&mut *tx)
            .await?;
            (rid, row.0.is_some())
        }
        None => {
            let (rid,): (Uuid,) = sqlx::query_as(
                "INSERT INTO public.resumes (user_id, file_name, file_type, resume_text, extraction_status, updated_at)
                 VALUES ($1, $2, 'text', $3, 'completed', now())
                 RETURNING id",
            )
            .bind(user_id)
            .bind(file_name)
            .bind(resume_text)
            .fetch_one(&mut *tx)
            .await?;
            (rid, false)
        }
    };

    // The job row's company, location and URL as stored (an existing job keeps its own values).
    let (job_id, stored_company, stored_location, stored_url): (Uuid, String, String, String) =
        match existing_job_id {
            Some(jid) => sqlx::query_as(
                "SELECT id, company, location, job_url FROM public.job_descriptions
                 WHERE id = $1 AND user_id = $2",
            )
            .bind(jid)
            .bind(user_id)
            .fetch_one(&mut *tx)
            .await?,
            None => sqlx::query_as(
                "INSERT INTO public.job_descriptions (user_id, title, description, company, location, job_url)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 RETURNING id, company, location, job_url",
            )
            .bind(user_id)
            .bind(job_title)
            .bind(job_description)
            .bind(&job_meta.company)
            .bind(&job_meta.location)
            .bind(&job_meta.url)
            .fetch_one(&mut *tx)
            .await?,
        };

    let score = score_result.total.min(100) as i32;
    let breakdown = Some(Json(serde_json::json!({
        "keywords": score_result.breakdown.keywords,
        "experience_and_projects": score_result.breakdown.experience_and_projects,
        "sections": score_result.breakdown.sections,
        "wording_and_formatting": score_result.breakdown.wording_and_formatting,
        "details": score_result.details
    })));
    let matched = Json(
        serde_json::to_value(&score_result.matched_keywords)
            .unwrap_or_else(|_| serde_json::json!([])),
    );
    let missing = Json(
        serde_json::to_value(&score_result.missing_keywords)
            .unwrap_or_else(|_| serde_json::json!([])),
    );
    let missing_sections = Json(
        serde_json::to_value(&score_result.missing_sections)
            .unwrap_or_else(|_| serde_json::json!([])),
    );
    let suggestions = Json(
        serde_json::to_value(&score_result.suggestions).unwrap_or_else(|_| serde_json::json!([])),
    );
    let corrections = Json(serde_json::json!([]));

    let (analysis_id, created_at): (Uuid, String) = sqlx::query_as(
        "INSERT INTO public.analyses (
            user_id, resume_id, job_id, score, breakdown,
            matched_keywords, missing_keywords, missing_sections, suggestions, corrections
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')",
    )
    .bind(user_id)
    .bind(resume_id)
    .bind(job_id)
    .bind(score)
    .bind(&breakdown)
    .bind(&matched)
    .bind(&missing)
    .bind(&missing_sections)
    .bind(&suggestions)
    .bind(&corrections)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(AnalysisDetail {
        id: analysis_id,
        resume_id,
        job_id,
        file_name: file_name.to_string(),
        resume_text: resume_text.to_string(),
        stored_in_bucket,
        job_title: job_title.to_string(),
        job_description: job_description.to_string(),
        job_company: stored_company,
        job_location: stored_location,
        job_url: stored_url,
        score: Some(score),
        breakdown,
        matched_keywords: matched,
        missing_keywords: missing,
        missing_sections,
        suggestions,
        corrections,
        created_at,
    })
}

pub async fn list_analyses(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<AnalysesListResponse, sqlx::Error> {
    let checks = sqlx::query_as::<_, AnalysisSummary>(
        "SELECT a.id,
                r.file_name,
                j.title AS job_title,
                j.company AS job_company,
                a.score,
                to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
         FROM public.analyses a
         INNER JOIN public.resumes r ON r.id = a.resume_id AND r.user_id = $1
         INNER JOIN public.job_descriptions j ON j.id = a.job_id AND j.user_id = $1
         WHERE a.user_id = $1
         ORDER BY a.created_at DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;

    let latest_score = checks.first().and_then(|c| c.score);
    let best_score = checks.iter().filter_map(|c| c.score).max();

    Ok(AnalysesListResponse {
        checks,
        latest_score,
        best_score,
    })
}

pub async fn get_analysis_with_comparison(
    pool: &PgPool,
    user_id: Uuid,
    analysis_id: Uuid,
) -> Result<Option<AnalysisWithComparison>, sqlx::Error> {
    let analysis = sqlx::query_as::<_, AnalysisDetail>(
        "SELECT a.id,
                a.resume_id,
                a.job_id,
                r.file_name,
                r.resume_text,
                (r.storage_path IS NOT NULL) AS stored_in_bucket,
                j.title AS job_title,
                j.description AS job_description,
                j.company AS job_company,
                j.location AS job_location,
                j.job_url AS job_url,
                a.score,
                a.breakdown,
                a.matched_keywords,
                a.missing_keywords,
                a.missing_sections,
                a.suggestions,
                a.corrections,
                to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
         FROM public.analyses a
         INNER JOIN public.resumes r ON r.id = a.resume_id AND r.user_id = $2
         INNER JOIN public.job_descriptions j ON j.id = a.job_id AND j.user_id = $2
         WHERE a.id = $1 AND a.user_id = $2",
    )
    .bind(analysis_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    let Some(detail) = analysis else {
        return Ok(None);
    };

    let previous_analysis = sqlx::query_as::<_, PreviousAnalysisComparison>(
        "SELECT a.id,
                j.title AS job_title,
                a.score,
                a.matched_keywords,
                a.missing_keywords,
                to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
         FROM public.analyses a
         INNER JOIN public.job_descriptions j ON j.id = a.job_id AND j.user_id = $2
         WHERE a.user_id = $2
           AND a.id <> $1
           AND a.created_at < (SELECT created_at FROM public.analyses WHERE id = $1 AND user_id = $2)
         ORDER BY a.created_at DESC
         LIMIT 1",
    )
    .bind(analysis_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    Ok(Some(AnalysisWithComparison {
        analysis: detail,
        previous_analysis,
    }))
}

/// Appends AI correction cards to an analysis owned by user_id.
pub async fn save_analysis_corrections(
    pool: &PgPool,
    user_id: Uuid,
    analysis_id: Uuid,
    new_corrections: &Value,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE public.analyses
         SET corrections = COALESCE(corrections, '[]'::jsonb) || $3::jsonb
         WHERE id = $1 AND user_id = $2",
    )
    .bind(analysis_id)
    .bind(user_id)
    .bind(new_corrections)
    .execute(pool)
    .await?;
    Ok(())
}

/// Deletes an analysis and its linked resume and job description in ONE transaction.
/// Returns (deleted, optional_storage_path_to_remove).
pub async fn delete_analysis(
    pool: &PgPool,
    user_id: Uuid,
    analysis_id: Uuid,
) -> Result<(bool, Option<String>), sqlx::Error> {
    let mut tx = pool.begin().await?;

    let deleted: Option<(Uuid, Uuid)> = sqlx::query_as(
        "DELETE FROM public.analyses
         WHERE id = $1 AND user_id = $2
         RETURNING resume_id, job_id",
    )
    .bind(analysis_id)
    .bind(user_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((resume_id, job_id)) = deleted else {
        tx.rollback().await?;
        return Ok((false, None));
    };

    let storage_row: Option<(Option<String>,)> = sqlx::query_as(
        "DELETE FROM public.resumes
         WHERE id = $1 AND user_id = $2
         RETURNING storage_path",
    )
    .bind(resume_id)
    .bind(user_id)
    .fetch_optional(&mut *tx)
    .await?;

    sqlx::query("DELETE FROM public.job_descriptions WHERE id = $1 AND user_id = $2")
        .bind(job_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;
    Ok((true, storage_row.and_then(|(p,)| p)))
}

/* ---------- Dashboard ---------- */

pub async fn get_dashboard_stats(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<DashboardStats, sqlx::Error> {
    let (total_checks, best_score, avg_score): (i64, Option<i32>, Option<f64>) = sqlx::query_as(
        "SELECT COUNT(*)::bigint,
                MAX(score),
                AVG(score)::double precision
         FROM public.analyses
         WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await?;

    let latest_row: Option<(Option<i32>,)> = sqlx::query_as(
        "SELECT score
         FROM public.analyses
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    Ok(DashboardStats {
        latest_score: latest_row.and_then(|(s,)| s),
        best_score,
        average_score: avg_score.map(|v| v.round() as i32),
        total_checks,
    })
}

pub async fn get_dashboard_progress(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<Vec<ProgressPoint>, sqlx::Error> {
    sqlx::query_as::<_, ProgressPoint>(
        "SELECT a.id,
                j.title AS job_title,
                a.score,
                to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
         FROM public.analyses a
         INNER JOIN public.job_descriptions j ON j.id = a.job_id AND j.user_id = $1
         WHERE a.user_id = $1 AND a.score IS NOT NULL
         ORDER BY a.created_at ASC
         LIMIT 20",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
}

pub async fn get_dashboard_fixes(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<DashboardFixes, sqlx::Error> {
    let row: Option<(Uuid, String, Json<Value>, Json<Value>, Json<Value>)> = sqlx::query_as(
        "SELECT a.id,
                j.title,
                a.missing_sections,
                a.missing_keywords,
                a.suggestions
         FROM public.analyses a
         INNER JOIN public.job_descriptions j ON j.id = a.job_id AND j.user_id = $1
         WHERE a.user_id = $1
         ORDER BY a.created_at DESC
         LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    let Some((id, title, sections, keywords, suggestions)) = row else {
        return Ok(DashboardFixes {
            latest_analysis_id: None,
            latest_job_title: None,
            missing_sections: vec![],
            missing_keywords: vec![],
            suggestions: vec![],
        });
    };

    let to_vec = |v: Value| -> Vec<String> {
        v.as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default()
    };

    Ok(DashboardFixes {
        latest_analysis_id: Some(id),
        latest_job_title: Some(title),
        missing_sections: to_vec(sections.0),
        missing_keywords: to_vec(keywords.0).into_iter().take(12).collect(),
        suggestions: to_vec(suggestions.0),
    })
}

/* ---------- AI Rate Limiting & Improvement History ---------- */

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct AiHistoryRecord {
    pub id: Uuid,
    pub analysis_id: Option<Uuid>,
    pub improvement_type: String,
    pub original_text: String,
    pub suggested_text: String,
    pub explanation: String,
    pub missing_info_note: Option<String>,
    pub unsupported_warning: bool,
    pub status: String,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateSuggestionStatusRequest {
    pub id: Uuid,
    pub status: String,
}

pub async fn get_recent_ai_usage(pool: &PgPool, user_id: Uuid) -> Result<(i64, i64), sqlx::Error> {
    let (count, tokens): (i64, i64) = sqlx::query_as(
        "SELECT COUNT(*)::bigint, COALESCE(SUM(tokens_used), 0)::bigint
         FROM public.ai_usage
         WHERE user_id = $1 AND created_at > now() - interval '1 hour'",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await?;
    Ok((count, tokens))
}

pub async fn record_ai_call(
    pool: &PgPool,
    user_id: Uuid,
    action: &str,
    tokens_used: Option<i32>,
) -> Result<(), sqlx::Error> {
    sqlx::query("INSERT INTO public.ai_usage (user_id, action, tokens_used) VALUES ($1, $2, $3)")
        .bind(user_id)
        .bind(action)
        .bind(tokens_used)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn insert_ai_history_items(
    pool: &PgPool,
    user_id: Uuid,
    analysis_id: Option<Uuid>,
    items: &[crate::ai::CorrectionItem],
) -> Result<Vec<AiHistoryRecord>, sqlx::Error> {
    let mut saved = Vec::with_capacity(items.len());
    for item in items {
        let rec = sqlx::query_as::<_, AiHistoryRecord>(
            "INSERT INTO public.ai_improvement_history (
                user_id, analysis_id, improvement_type, original_text,
                suggested_text, explanation, missing_info_note, unsupported_warning, status
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
             RETURNING id, analysis_id, improvement_type, original_text, suggested_text,
                       explanation, missing_info_note, unsupported_warning, status,
                       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at",
        )
        .bind(user_id)
        .bind(analysis_id)
        .bind(&item.action)
        .bind(&item.before)
        .bind(&item.after)
        .bind(&item.explanation)
        .bind(&item.missing_info_note)
        .bind(item.unsupported_warning)
        .fetch_one(pool)
        .await?;
        saved.push(rec);
    }
    Ok(saved)
}

pub async fn list_ai_history(
    pool: &PgPool,
    user_id: Uuid,
    analysis_id: Option<Uuid>,
) -> Result<Vec<AiHistoryRecord>, sqlx::Error> {
    match analysis_id {
        Some(aid) => {
            sqlx::query_as::<_, AiHistoryRecord>(
                "SELECT id, analysis_id, improvement_type, original_text, suggested_text,
                        explanation, missing_info_note, unsupported_warning, status,
                        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
                 FROM public.ai_improvement_history
                 WHERE user_id = $1 AND analysis_id = $2
                 ORDER BY created_at DESC
                 LIMIT 50",
            )
            .bind(user_id)
            .bind(aid)
            .fetch_all(pool)
            .await
        }
        None => {
            sqlx::query_as::<_, AiHistoryRecord>(
                "SELECT id, analysis_id, improvement_type, original_text, suggested_text,
                        explanation, missing_info_note, unsupported_warning, status,
                        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
                 FROM public.ai_improvement_history
                 WHERE user_id = $1
                 ORDER BY created_at DESC
                 LIMIT 50",
            )
            .bind(user_id)
            .fetch_all(pool)
            .await
        }
    }
}

pub async fn update_ai_history_status(
    pool: &PgPool,
    user_id: Uuid,
    history_id: Uuid,
    status: &str,
) -> Result<Option<AiHistoryRecord>, sqlx::Error> {
    sqlx::query_as::<_, AiHistoryRecord>(
        "UPDATE public.ai_improvement_history
         SET status = $3
         WHERE id = $1 AND user_id = $2
         RETURNING id, analysis_id, improvement_type, original_text, suggested_text,
                   explanation, missing_info_note, unsupported_warning, status,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at",
    )
    .bind(history_id)
    .bind(user_id)
    .bind(status)
    .fetch_optional(pool)
    .await
}

pub async fn delete_ai_history_item(
    pool: &PgPool,
    user_id: Uuid,
    history_id: Uuid,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query(
        "DELETE FROM public.ai_improvement_history WHERE id = $1 AND user_id = $2",
    )
    .bind(history_id)
    .bind(user_id)
    .execute(pool)
    .await?;
    Ok(result.rows_affected() > 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_profile() -> ProfileInput {
        ProfileInput {
            full_name: "Alice Student".to_string(),
            dept: "CSE".to_string(),
            sec: "A".to_string(),
            sprn_number: "SPRN12345".to_string(),
            year: "3rd Year".to_string(),
            phone_number: "9876543210".to_string(),
            college_name: String::new(),
            graduation_year: String::new(),
            location: String::new(),
            target_job_role: String::new(),
            preferred_industry: String::new(),
            preferred_location: String::new(),
            employment_type: String::new(),
            career_objective: String::new(),
            internship_preference: String::new(),
            preferred_tech_stack: String::new(),
        }
    }

    #[test]
    fn valid_profile_passes() {
        assert!(validate_profile_input(&sample_profile()).is_ok());
    }

    #[test]
    fn rejects_empty_profile_fields() {
        let mut p = sample_profile();
        p.full_name = "   ".to_string();
        assert!(validate_profile_input(&p).is_err());

        let mut p = sample_profile();
        p.sprn_number = "".to_string();
        assert!(validate_profile_input(&p).is_err());
    }

    #[test]
    fn rejects_invalid_phone_numbers() {
        let mut p = sample_profile();
        p.phone_number = "123".to_string();
        assert!(validate_profile_input(&p).is_err());

        let mut p = sample_profile();
        p.phone_number = "12345678901234567890".to_string();
        assert!(validate_profile_input(&p).is_err());
    }

    #[test]
    fn rag_schema_enables_pgvector_768_and_rls_on_all_four_tables() {
        assert!(RAG_SCHEMA_SQL.contains("create extension if not exists vector"));
        assert!(RAG_SCHEMA_SQL.contains("embedding vector(768)"));
        assert!(RAG_SCHEMA_SQL.contains("match_ats_knowledge_chunks"));
        assert!(RAG_SCHEMA_SQL.contains("vector_cosine_ops"));
        for table in [
            "ats_embedding_config",
            "ats_knowledge_documents",
            "ats_knowledge_chunks",
            "ats_rag_queries",
        ] {
            let expected = format!("alter table public.{table} enable row level security");
            assert!(RAG_SCHEMA_SQL.contains(&expected), "missing RLS on {table}");
        }
    }
}
