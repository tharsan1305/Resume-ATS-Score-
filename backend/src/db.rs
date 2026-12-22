use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::{postgres::PgPoolOptions, types::Json, FromRow, PgPool};
use std::time::Duration;
use uuid::Uuid;

use crate::scoring::ScoreResponse;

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
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct ProfileInput {
    pub full_name: String,
    pub dept: String,
    pub sec: String,
    pub sprn_number: String,
    pub year: String,
    pub phone_number: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateAnalysisRequest {
    pub file_name: Option<String>,
    pub resume_text: String,
    pub job_title: Option<String>,
    pub job_description: String,
}

#[derive(Debug, Serialize, FromRow)]
pub struct AnalysisSummary {
    pub id: Uuid,
    pub file_name: String,
    pub job_title: String,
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
    pub job_title: String,
    pub score: Option<i32>,
    pub breakdown: Option<Json<Value>>,
    pub matched_keywords: Json<Value>,
    pub missing_keywords: Json<Value>,
    pub missing_sections: Json<Value>,
    pub corrections: Json<Value>,
    pub created_at: String,
}

/// Connects to Supabase PostgreSQL using DATABASE_URL from backend/.env.
/// Never logs the connection string, password, or resume text.
pub async fn connect_pool(database_url: &str) -> Option<PgPool> {
    if database_url.is_empty() {
        eprintln!(
            "Warning: DATABASE_URL is empty in backend/.env. \
             Database endpoints will return 503 until configured."
        );
        return None;
    }

    match PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(6))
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
                 into backend/.env and restart the server."
            );
            None
        }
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

    Ok(())
}

/// Fetches only the authenticated student's own profile (filtered by user_id).
pub async fn get_profile(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<Option<StudentProfile>, sqlx::Error> {
    sqlx::query_as::<_, StudentProfile>(
        "SELECT id, user_id, full_name, dept, sec, sprn_number, year, phone_number, email,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
         FROM public.profiles
         WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

/// Inserts or updates only the authenticated student's own profile row.
pub async fn upsert_profile(
    pool: &PgPool,
    user_id: Uuid,
    email: &str,
    input: &ProfileInput,
) -> Result<StudentProfile, sqlx::Error> {
    sqlx::query_as::<_, StudentProfile>(
        "INSERT INTO public.profiles (
            user_id, full_name, dept, sec, sprn_number, year, phone_number, email
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id) DO UPDATE SET
            full_name = EXCLUDED.full_name,
            dept = EXCLUDED.dept,
            sec = EXCLUDED.sec,
            sprn_number = EXCLUDED.sprn_number,
            year = EXCLUDED.year,
            phone_number = EXCLUDED.phone_number,
            email = EXCLUDED.email
         RETURNING id, user_id, full_name, dept, sec, sprn_number, year, phone_number, email,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at",
    )
    .bind(user_id)
    .bind(input.full_name.trim())
    .bind(input.dept.trim())
    .bind(input.sec.trim())
    .bind(input.sprn_number.trim())
    .bind(input.year.trim())
    .bind(input.phone_number.trim())
    .bind(email.trim())
    .fetch_one(pool)
    .await
}

/// Saves resume, job description, and analysis in ONE database transaction.
/// Every insert uses user_id from the verified Supabase token.
pub async fn create_analysis(
    pool: &PgPool,
    user_id: Uuid,
    file_name: &str,
    resume_text: &str,
    job_title: &str,
    job_description: &str,
    score_result: Option<&ScoreResponse>,
) -> Result<AnalysisDetail, sqlx::Error> {
    let mut tx = pool.begin().await?;

    let (resume_id,): (Uuid,) = sqlx::query_as(
        "INSERT INTO public.resumes (user_id, file_name, resume_text)
         VALUES ($1, $2, $3)
         RETURNING id",
    )
    .bind(user_id)
    .bind(file_name)
    .bind(resume_text)
    .fetch_one(&mut *tx)
    .await?;

    let (job_id,): (Uuid,) = sqlx::query_as(
        "INSERT INTO public.job_descriptions (user_id, title, description)
         VALUES ($1, $2, $3)
         RETURNING id",
    )
    .bind(user_id)
    .bind(job_title)
    .bind(job_description)
    .fetch_one(&mut *tx)
    .await?;

    let score: Option<i32> = score_result.map(|s| s.total.min(100) as i32);
    let breakdown: Option<Json<Value>> = score_result
        .and_then(|s| serde_json::to_value(&s.breakdown).ok())
        .map(Json);
    let matched: Json<Value> = Json(
        score_result
            .and_then(|s| serde_json::to_value(&s.matched_keywords).ok())
            .unwrap_or_else(|| serde_json::json!([])),
    );
    let missing: Json<Value> = Json(
        score_result
            .and_then(|s| serde_json::to_value(&s.missing_keywords).ok())
            .unwrap_or_else(|| serde_json::json!([])),
    );
    let missing_sections: Json<Value> = Json(
        score_result
            .and_then(|s| serde_json::to_value(&s.missing_sections).ok())
            .unwrap_or_else(|| serde_json::json!([])),
    );
    let corrections: Json<Value> = Json(serde_json::json!([]));

    let (analysis_id, created_at): (Uuid, String) = sqlx::query_as(
        "INSERT INTO public.analyses (
            user_id, resume_id, job_id, score, breakdown,
            matched_keywords, missing_keywords, missing_sections, corrections
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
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
    .bind(&corrections)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(AnalysisDetail {
        id: analysis_id,
        resume_id,
        job_id,
        file_name: file_name.to_string(),
        job_title: job_title.to_string(),
        score,
        breakdown,
        matched_keywords: matched,
        missing_keywords: missing,
        missing_sections,
        corrections,
        created_at,
    })
}

/// Lists the authenticated student's past checks along with latest_score and best_score.
pub async fn list_analyses(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<AnalysesListResponse, sqlx::Error> {
    let checks = sqlx::query_as::<_, AnalysisSummary>(
        "SELECT a.id,
                r.file_name,
                j.title AS job_title,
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

/// Loads one analysis belonging strictly to user_id.
pub async fn get_analysis(
    pool: &PgPool,
    user_id: Uuid,
    analysis_id: Uuid,
) -> Result<Option<AnalysisDetail>, sqlx::Error> {
    sqlx::query_as::<_, AnalysisDetail>(
        "SELECT a.id,
                a.resume_id,
                a.job_id,
                r.file_name,
                j.title AS job_title,
                a.score,
                a.breakdown,
                a.matched_keywords,
                a.missing_keywords,
                a.missing_sections,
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
    .await
}

/// Deletes an analysis and its linked resume and job description in ONE transaction,
/// strictly scoped to user_id. Returns true if a row was deleted.
pub async fn delete_analysis(
    pool: &PgPool,
    user_id: Uuid,
    analysis_id: Uuid,
) -> Result<bool, sqlx::Error> {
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
        return Ok(false);
    };

    sqlx::query("DELETE FROM public.resumes WHERE id = $1 AND user_id = $2")
        .bind(resume_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await?;

    sqlx::query("DELETE FROM public.job_descriptions WHERE id = $1 AND user_id = $2")
        .bind(job_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;
    Ok(true)
}
