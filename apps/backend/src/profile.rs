use axum::{
    extract::{Path as AxumPath, State},
    http::StatusCode,
    routing::{delete, get, put},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::{auth::AuthUser, db, AppState};

const PROFILE_SCHEMA_SQL: &str = include_str!("../../../database/profile_schema.sql");

pub const SKILL_CATEGORIES: &[&str] = &[
    "Programming Languages",
    "Frontend Development",
    "Backend Development",
    "Databases",
    "Cloud Computing",
    "AI / Machine Learning",
    "Data Science",
    "Cybersecurity",
    "DevOps",
    "Developer Tools",
];

pub const PROJECT_STATUSES: &[&str] = &["Planned", "In Progress", "Completed", "Archived"];

#[derive(Serialize)]
struct ApiError {
    error: &'static str,
}

#[derive(Serialize)]
struct DeleteOk {
    deleted: bool,
}

fn err(status: StatusCode, msg: &'static str) -> (StatusCode, Json<ApiError>) {
    (status, Json(ApiError { error: msg }))
}

fn require_pool(state: &AppState) -> Result<&PgPool, (StatusCode, Json<ApiError>)> {
    state.db_pool.as_ref().ok_or_else(|| {
        err(
            StatusCode::SERVICE_UNAVAILABLE,
            "Database is not connected. Check DATABASE_URL in apps/backend/.env.",
        )
    })
}

fn parse_uid(user: &AuthUser) -> Result<Uuid, (StatusCode, Json<ApiError>)> {
    Uuid::parse_str(&user.id).map_err(|_| err(StatusCode::UNAUTHORIZED, "Invalid session user ID."))
}

fn parse_id(raw: &str) -> Result<Uuid, (StatusCode, Json<ApiError>)> {
    Uuid::parse_str(raw).map_err(|_| err(StatusCode::BAD_REQUEST, "Invalid ID format."))
}

/// Applies db/profile_schema.sql idempotently on server startup.
pub async fn ensure_profile_schema(pool: &PgPool) {
    match sqlx::raw_sql(PROFILE_SCHEMA_SQL).execute(pool).await {
        Ok(_) => println!(
            "Profile & portfolio schema verified (profiles extended, social_profiles, skills, certifications, projects, experience ready)."
        ),
        Err(e) => eprintln!(
            "Warning: Profile schema check could not finish ({}). Run db/profile_schema.sql in Supabase SQL Editor.",
            e.to_string().lines().next().unwrap_or("SQL error")
        ),
    }
}

pub fn profile_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/profile/social-links",
            get(get_social_links).put(save_social_links),
        )
        .route("/api/profile/skills", get(list_skills).post(add_skill))
        .route("/api/profile/skills/{id}", delete(delete_skill))
        .route(
            "/api/profile/certifications",
            get(list_certifications).post(create_certification),
        )
        .route(
            "/api/profile/certifications/{id}",
            put(update_certification).delete(delete_certification),
        )
        .route(
            "/api/profile/projects",
            get(list_projects).post(create_project),
        )
        .route(
            "/api/profile/projects/{id}",
            put(update_project).delete(delete_project),
        )
        .route(
            "/api/profile/experience",
            get(list_experience).post(create_experience),
        )
        .route(
            "/api/profile/experience/{id}",
            put(update_experience).delete(delete_experience),
        )
        .route("/api/profile/completion", get(get_profile_completion))
}

/* ---------- Validation Helpers ---------- */

/// Validates an optional public HTTP/HTTPS URL.
/// Empty strings are allowed. Rejects javascript:, data:, file:, whitespace, or malformed hosts.
pub fn validate_optional_url(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.chars().count() > 300 {
        return Err("URL must be 300 characters or fewer.");
    }
    if trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("URL must not contain spaces or control characters.");
    }

    let lower = trimmed.to_ascii_lowercase();
    let rest = if let Some(after) = lower.strip_prefix("https://") {
        &trimmed[trimmed.len() - after.len()..]
    } else if let Some(after) = lower.strip_prefix("http://") {
        &trimmed[trimmed.len() - after.len()..]
    } else {
        return Err("URL must start with https:// or http://.");
    };

    if rest.is_empty() {
        return Err("Please enter a valid URL with a domain name.");
    }

    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() || authority.contains('@') || authority.contains('\\') {
        return Err("Please enter a valid public web URL.");
    }

    let host = match authority.split_once(':') {
        Some((h, port)) => {
            if port.is_empty()
                || !port.chars().all(|c| c.is_ascii_digit())
                || port.parse::<u16>().map(|p| p == 0).unwrap_or(true)
            {
                return Err("Please enter a valid port in the URL (1–65535).");
            }
            h
        }
        None => authority,
    };

    if !host.contains('.') || host.starts_with('.') || host.ends_with('.') || host.contains("..") {
        return Err("Please enter a valid domain name (for example, https://github.com/username).");
    }
    if !host
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
    {
        return Err("URL domain contains invalid characters.");
    }

    Ok(trimmed.to_string())
}

fn validate_optional_url_opt(raw: Option<&str>) -> Result<Option<String>, &'static str> {
    match raw {
        Some(s) => {
            let clean = validate_optional_url(s)?;
            if clean.is_empty() {
                Ok(None)
            } else {
                Ok(Some(clean))
            }
        }
        None => Ok(None),
    }
}

fn clean_optional_text(raw: Option<&str>, max_len: usize, err_msg: &'static str) -> Result<Option<String>, &'static str> {
    match raw {
        Some(s) => {
            let t = s.trim();
            if t.is_empty() {
                Ok(None)
            } else if t.chars().count() > max_len {
                Err(err_msg)
            } else {
                Ok(Some(t.to_string()))
            }
        }
        None => Ok(None),
    }
}

pub fn validate_skill_input(skill_name: &str, category: &str) -> Result<(String, String), &'static str> {
    let name = skill_name.trim();
    if name.is_empty() {
        return Err("Please enter a skill name.");
    }
    if name.chars().count() > 80 {
        return Err("Skill name must be 80 characters or fewer.");
    }
    let cat = category.trim();
    if !SKILL_CATEGORIES.contains(&cat) {
        return Err("Please select a valid skill category.");
    }
    Ok((name.to_string(), cat.to_string()))
}

fn is_unique_violation(err: &sqlx::Error) -> bool {
    match err {
        sqlx::Error::Database(db_err) => db_err.code().as_deref() == Some("23505"),
        _ => false,
    }
}

/* ---------- 1. Social & Developer Profiles ---------- */

#[derive(Debug, Clone, Serialize, Deserialize, Default, FromRow)]
pub struct SocialProfiles {
    pub linkedin_url: String,
    pub github_url: String,
    pub aws_builder_id: String,
    pub aws_builder_profile_url: String,
    pub leetcode_url: String,
    pub hackerrank_url: String,
    pub codechef_url: String,
    pub geeksforgeeks_url: String,
    pub portfolio_url: String,
    pub personal_website_url: String,
    #[serde(default)]
    pub updated_at: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
pub struct SocialProfilesInput {
    #[serde(default)]
    pub linkedin_url: String,
    #[serde(default)]
    pub github_url: String,
    #[serde(default)]
    pub aws_builder_id: String,
    #[serde(default)]
    pub aws_builder_profile_url: String,
    #[serde(default)]
    pub leetcode_url: String,
    #[serde(default)]
    pub hackerrank_url: String,
    #[serde(default)]
    pub codechef_url: String,
    #[serde(default)]
    pub geeksforgeeks_url: String,
    #[serde(default)]
    pub portfolio_url: String,
    #[serde(default)]
    pub personal_website_url: String,
}

fn validate_social_profiles_input(input: &SocialProfilesInput) -> Result<SocialProfiles, &'static str> {
    let aws_id = input.aws_builder_id.trim();
    if aws_id.chars().count() > 120 {
        return Err("AWS Builder ID must be 120 characters or fewer.");
    }
    if aws_id.chars().any(|c| c.is_control()) {
        return Err("AWS Builder ID contains invalid characters.");
    }

    Ok(SocialProfiles {
        linkedin_url: validate_optional_url(&input.linkedin_url)
            .map_err(|_| "LinkedIn URL must be a valid https:// or http:// URL.")?,
        github_url: validate_optional_url(&input.github_url)
            .map_err(|_| "GitHub URL must be a valid https:// or http:// URL.")?,
        aws_builder_id: aws_id.to_string(),
        aws_builder_profile_url: validate_optional_url(&input.aws_builder_profile_url)
            .map_err(|_| "AWS Builder Profile URL must be a valid https:// or http:// URL.")?,
        leetcode_url: validate_optional_url(&input.leetcode_url)
            .map_err(|_| "LeetCode URL must be a valid https:// or http:// URL.")?,
        hackerrank_url: validate_optional_url(&input.hackerrank_url)
            .map_err(|_| "HackerRank URL must be a valid https:// or http:// URL.")?,
        codechef_url: validate_optional_url(&input.codechef_url)
            .map_err(|_| "CodeChef URL must be a valid https:// or http:// URL.")?,
        geeksforgeeks_url: validate_optional_url(&input.geeksforgeeks_url)
            .map_err(|_| "GeeksforGeeks URL must be a valid https:// or http:// URL.")?,
        portfolio_url: validate_optional_url(&input.portfolio_url)
            .map_err(|_| "Portfolio URL must be a valid https:// or http:// URL.")?,
        personal_website_url: validate_optional_url(&input.personal_website_url)
            .map_err(|_| "Personal website URL must be a valid https:// or http:// URL.")?,
        updated_at: None,
    })
}

async fn get_social_links(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<SocialProfiles>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    let row = sqlx::query_as::<_, SocialProfiles>(
        "SELECT linkedin_url, github_url, aws_builder_id, aws_builder_profile_url,
                leetcode_url, hackerrank_url, codechef_url, geeksforgeeks_url,
                portfolio_url, personal_website_url,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at
         FROM public.student_social_profiles
         WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not load social profiles."))?;

    Ok(Json(row.unwrap_or_default()))
}

async fn save_social_links(
    State(state): State<AppState>,
    user: AuthUser,
    Json(input): Json<SocialProfilesInput>,
) -> Result<Json<SocialProfiles>, (StatusCode, Json<ApiError>)> {
    let clean = validate_social_profiles_input(&input).map_err(|msg| err(StatusCode::BAD_REQUEST, msg))?;
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    let saved = sqlx::query_as::<_, SocialProfiles>(
        "INSERT INTO public.student_social_profiles (
            user_id, linkedin_url, github_url, aws_builder_id, aws_builder_profile_url,
            leetcode_url, hackerrank_url, codechef_url, geeksforgeeks_url,
            portfolio_url, personal_website_url, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
         ON CONFLICT (user_id) DO UPDATE SET
            linkedin_url = EXCLUDED.linkedin_url,
            github_url = EXCLUDED.github_url,
            aws_builder_id = EXCLUDED.aws_builder_id,
            aws_builder_profile_url = EXCLUDED.aws_builder_profile_url,
            leetcode_url = EXCLUDED.leetcode_url,
            hackerrank_url = EXCLUDED.hackerrank_url,
            codechef_url = EXCLUDED.codechef_url,
            geeksforgeeks_url = EXCLUDED.geeksforgeeks_url,
            portfolio_url = EXCLUDED.portfolio_url,
            personal_website_url = EXCLUDED.personal_website_url,
            updated_at = now()
         RETURNING linkedin_url, github_url, aws_builder_id, aws_builder_profile_url,
                   leetcode_url, hackerrank_url, codechef_url, geeksforgeeks_url,
                   portfolio_url, personal_website_url,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at",
    )
    .bind(user_id)
    .bind(&clean.linkedin_url)
    .bind(&clean.github_url)
    .bind(&clean.aws_builder_id)
    .bind(&clean.aws_builder_profile_url)
    .bind(&clean.leetcode_url)
    .bind(&clean.hackerrank_url)
    .bind(&clean.codechef_url)
    .bind(&clean.geeksforgeeks_url)
    .bind(&clean.portfolio_url)
    .bind(&clean.personal_website_url)
    .fetch_one(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not save social profiles."))?;

    Ok(Json(saved))
}

/* ---------- 2. Technical Skills ---------- */

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct StudentSkill {
    pub id: Uuid,
    pub skill_name: String,
    pub category: String,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct SkillInput {
    pub skill_name: String,
    pub category: String,
}

async fn list_skills(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<StudentSkill>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    sqlx::query_as::<_, StudentSkill>(
        "SELECT id, skill_name, category,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at
         FROM public.student_skills
         WHERE user_id = $1
         ORDER BY category ASC, lower(skill_name) ASC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map(Json)
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not load technical skills."))
}

async fn add_skill(
    State(state): State<AppState>,
    user: AuthUser,
    Json(input): Json<SkillInput>,
) -> Result<(StatusCode, Json<StudentSkill>), (StatusCode, Json<ApiError>)> {
    let (skill_name, category) = validate_skill_input(&input.skill_name, &input.category)
        .map_err(|msg| err(StatusCode::BAD_REQUEST, msg))?;
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    let existing: Option<(Uuid,)> = sqlx::query_as(
        "SELECT id FROM public.student_skills WHERE user_id = $1 AND lower(skill_name) = lower($2)",
    )
    .bind(user_id)
    .bind(&skill_name)
    .fetch_optional(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not check existing skills."))?;

    if existing.is_some() {
        return Err(err(
            StatusCode::CONFLICT,
            "You have already added this skill.",
        ));
    }

    let created = sqlx::query_as::<_, StudentSkill>(
        "INSERT INTO public.student_skills (user_id, skill_name, category)
         VALUES ($1, $2, $3)
         RETURNING id, skill_name, category,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at",
    )
    .bind(user_id)
    .bind(&skill_name)
    .bind(&category)
    .fetch_one(pool)
    .await
    .map_err(|e| {
        if is_unique_violation(&e) {
            err(StatusCode::CONFLICT, "You have already added this skill.")
        } else {
            err(StatusCode::INTERNAL_SERVER_ERROR, "Could not add skill.")
        }
    })?;

    Ok((StatusCode::CREATED, Json(created)))
}

async fn delete_skill(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<DeleteOk>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;
    let skill_id = parse_id(&raw_id)?;

    let res = sqlx::query("DELETE FROM public.student_skills WHERE id = $1 AND user_id = $2")
        .bind(skill_id)
        .bind(user_id)
        .execute(pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not delete skill."))?;

    if res.rows_affected() == 0 {
        return Err(err(StatusCode::NOT_FOUND, "Skill not found."));
    }
    Ok(Json(DeleteOk { deleted: true }))
}

/* ---------- 3. Certifications ---------- */

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct StudentCertification {
    pub id: Uuid,
    pub certification_name: String,
    pub issuing_organization: String,
    pub issue_date: String,
    pub expiry_date: Option<String>,
    pub credential_id: Option<String>,
    pub credential_url: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CertificationInput {
    pub certification_name: String,
    pub issuing_organization: String,
    pub issue_date: String,
    #[serde(default)]
    pub expiry_date: Option<String>,
    #[serde(default)]
    pub credential_id: Option<String>,
    #[serde(default)]
    pub credential_url: Option<String>,
}

fn validate_certification_input(
    input: &CertificationInput,
) -> Result<(String, String, String, Option<String>, Option<String>, Option<String>), &'static str> {
    let name = input.certification_name.trim();
    if name.is_empty() || name.chars().count() > 160 {
        return Err("Please enter a certification name (max 160 characters).");
    }
    let org = input.issuing_organization.trim();
    if org.is_empty() || org.chars().count() > 160 {
        return Err("Please enter the issuing organization (max 160 characters).");
    }
    let issue_date = input.issue_date.trim();
    if issue_date.is_empty() || issue_date.chars().count() > 40 {
        return Err("Please enter the issue date.");
    }
    let expiry_date = clean_optional_text(
        input.expiry_date.as_deref(),
        40,
        "Expiry date must be 40 characters or fewer.",
    )?;
    let credential_id = clean_optional_text(
        input.credential_id.as_deref(),
        120,
        "Credential ID must be 120 characters or fewer.",
    )?;
    let credential_url = validate_optional_url_opt(input.credential_url.as_deref())
        .map_err(|_| "Credential URL must be a valid https:// or http:// URL.")?;

    Ok((
        name.to_string(),
        org.to_string(),
        issue_date.to_string(),
        expiry_date,
        credential_id,
        credential_url,
    ))
}

async fn list_certifications(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<StudentCertification>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    sqlx::query_as::<_, StudentCertification>(
        "SELECT id, certification_name, issuing_organization, issue_date,
                expiry_date, credential_id, credential_url,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at
         FROM public.student_certifications
         WHERE user_id = $1
         ORDER BY created_at DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map(Json)
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not load certifications."))
}

async fn create_certification(
    State(state): State<AppState>,
    user: AuthUser,
    Json(input): Json<CertificationInput>,
) -> Result<(StatusCode, Json<StudentCertification>), (StatusCode, Json<ApiError>)> {
    let (name, org, issue_date, expiry_date, credential_id, credential_url) =
        validate_certification_input(&input).map_err(|msg| err(StatusCode::BAD_REQUEST, msg))?;
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    let created = sqlx::query_as::<_, StudentCertification>(
        "INSERT INTO public.student_certifications (
            user_id, certification_name, issuing_organization, issue_date,
            expiry_date, credential_id, credential_url, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, now())
         RETURNING id, certification_name, issuing_organization, issue_date,
                   expiry_date, credential_id, credential_url,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at",
    )
    .bind(user_id)
    .bind(&name)
    .bind(&org)
    .bind(&issue_date)
    .bind(&expiry_date)
    .bind(&credential_id)
    .bind(&credential_url)
    .fetch_one(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not add certification."))?;

    Ok((StatusCode::CREATED, Json(created)))
}

async fn update_certification(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
    Json(input): Json<CertificationInput>,
) -> Result<Json<StudentCertification>, (StatusCode, Json<ApiError>)> {
    let (name, org, issue_date, expiry_date, credential_id, credential_url) =
        validate_certification_input(&input).map_err(|msg| err(StatusCode::BAD_REQUEST, msg))?;
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;
    let cert_id = parse_id(&raw_id)?;

    let updated = sqlx::query_as::<_, StudentCertification>(
        "UPDATE public.student_certifications
         SET certification_name = $3,
             issuing_organization = $4,
             issue_date = $5,
             expiry_date = $6,
             credential_id = $7,
             credential_url = $8,
             updated_at = now()
         WHERE id = $1 AND user_id = $2
         RETURNING id, certification_name, issuing_organization, issue_date,
                   expiry_date, credential_id, credential_url,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at",
    )
    .bind(cert_id)
    .bind(user_id)
    .bind(&name)
    .bind(&org)
    .bind(&issue_date)
    .bind(&expiry_date)
    .bind(&credential_id)
    .bind(&credential_url)
    .fetch_optional(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not update certification."))?;

    updated
        .map(Json)
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Certification not found."))
}

async fn delete_certification(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<DeleteOk>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;
    let cert_id = parse_id(&raw_id)?;

    let res = sqlx::query("DELETE FROM public.student_certifications WHERE id = $1 AND user_id = $2")
        .bind(cert_id)
        .bind(user_id)
        .execute(pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not delete certification."))?;

    if res.rows_affected() == 0 {
        return Err(err(StatusCode::NOT_FOUND, "Certification not found."));
    }
    Ok(Json(DeleteOk { deleted: true }))
}

/* ---------- 4. Projects ---------- */

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct StudentProject {
    pub id: Uuid,
    pub project_name: String,
    pub description: String,
    pub technologies: String,
    pub github_url: Option<String>,
    pub demo_url: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub status: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct ProjectInput {
    pub project_name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub technologies: String,
    #[serde(default)]
    pub github_url: Option<String>,
    #[serde(default)]
    pub demo_url: Option<String>,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub end_date: Option<String>,
    #[serde(default = "default_project_status")]
    pub status: String,
}

fn default_project_status() -> String {
    "Completed".to_string()
}

fn validate_project_input(
    input: &ProjectInput,
) -> Result<(String, String, String, Option<String>, Option<String>, Option<String>, Option<String>, String), &'static str> {
    let name = input.project_name.trim();
    if name.is_empty() || name.chars().count() > 140 {
        return Err("Please enter a project name (max 140 characters).");
    }
    let desc = input.description.trim();
    if desc.chars().count() > 2500 {
        return Err("Project description must be 2500 characters or fewer.");
    }
    let tech = input.technologies.trim();
    if tech.chars().count() > 400 {
        return Err("Technologies list must be 400 characters or fewer.");
    }
    let github_url = validate_optional_url_opt(input.github_url.as_deref())
        .map_err(|_| "GitHub URL must be a valid https:// or http:// URL.")?;
    let demo_url = validate_optional_url_opt(input.demo_url.as_deref())
        .map_err(|_| "Live demo URL must be a valid https:// or http:// URL.")?;
    let start_date = clean_optional_text(
        input.start_date.as_deref(),
        40,
        "Start date must be 40 characters or fewer.",
    )?;
    let end_date = clean_optional_text(
        input.end_date.as_deref(),
        40,
        "End date must be 40 characters or fewer.",
    )?;
    let status = input.status.trim();
    let status = if status.is_empty() { "Completed" } else { status };
    if !PROJECT_STATUSES.contains(&status) {
        return Err("Please select a valid project status.");
    }

    Ok((
        name.to_string(),
        desc.to_string(),
        tech.to_string(),
        github_url,
        demo_url,
        start_date,
        end_date,
        status.to_string(),
    ))
}

async fn list_projects(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<StudentProject>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    sqlx::query_as::<_, StudentProject>(
        "SELECT id, project_name, description, technologies, github_url, demo_url,
                start_date, end_date, status,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at
         FROM public.student_projects
         WHERE user_id = $1
         ORDER BY created_at DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map(Json)
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not load projects."))
}

async fn create_project(
    State(state): State<AppState>,
    user: AuthUser,
    Json(input): Json<ProjectInput>,
) -> Result<(StatusCode, Json<StudentProject>), (StatusCode, Json<ApiError>)> {
    let (name, desc, tech, github_url, demo_url, start_date, end_date, status) =
        validate_project_input(&input).map_err(|msg| err(StatusCode::BAD_REQUEST, msg))?;
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    let created = sqlx::query_as::<_, StudentProject>(
        "INSERT INTO public.student_projects (
            user_id, project_name, description, technologies, github_url, demo_url,
            start_date, end_date, status, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
         RETURNING id, project_name, description, technologies, github_url, demo_url,
                   start_date, end_date, status,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at",
    )
    .bind(user_id)
    .bind(&name)
    .bind(&desc)
    .bind(&tech)
    .bind(&github_url)
    .bind(&demo_url)
    .bind(&start_date)
    .bind(&end_date)
    .bind(&status)
    .fetch_one(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not add project."))?;

    Ok((StatusCode::CREATED, Json(created)))
}

async fn update_project(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
    Json(input): Json<ProjectInput>,
) -> Result<Json<StudentProject>, (StatusCode, Json<ApiError>)> {
    let (name, desc, tech, github_url, demo_url, start_date, end_date, status) =
        validate_project_input(&input).map_err(|msg| err(StatusCode::BAD_REQUEST, msg))?;
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;
    let project_id = parse_id(&raw_id)?;

    let updated = sqlx::query_as::<_, StudentProject>(
        "UPDATE public.student_projects
         SET project_name = $3,
             description = $4,
             technologies = $5,
             github_url = $6,
             demo_url = $7,
             start_date = $8,
             end_date = $9,
             status = $10,
             updated_at = now()
         WHERE id = $1 AND user_id = $2
         RETURNING id, project_name, description, technologies, github_url, demo_url,
                   start_date, end_date, status,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at",
    )
    .bind(project_id)
    .bind(user_id)
    .bind(&name)
    .bind(&desc)
    .bind(&tech)
    .bind(&github_url)
    .bind(&demo_url)
    .bind(&start_date)
    .bind(&end_date)
    .bind(&status)
    .fetch_optional(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not update project."))?;

    updated
        .map(Json)
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Project not found."))
}

async fn delete_project(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<DeleteOk>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;
    let project_id = parse_id(&raw_id)?;

    let res = sqlx::query("DELETE FROM public.student_projects WHERE id = $1 AND user_id = $2")
        .bind(project_id)
        .bind(user_id)
        .execute(pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not delete project."))?;

    if res.rows_affected() == 0 {
        return Err(err(StatusCode::NOT_FOUND, "Project not found."));
    }
    Ok(Json(DeleteOk { deleted: true }))
}

/* ---------- 5. Experience ---------- */

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct StudentExperience {
    pub id: Uuid,
    pub organization: String,
    pub role: String,
    pub description: String,
    pub start_date: String,
    pub end_date: Option<String>,
    pub is_current: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct ExperienceInput {
    pub organization: String,
    pub role: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub start_date: String,
    #[serde(default)]
    pub end_date: Option<String>,
    #[serde(default)]
    pub is_current: bool,
}

fn validate_experience_input(
    input: &ExperienceInput,
) -> Result<(String, String, String, String, Option<String>, bool), &'static str> {
    let org = input.organization.trim();
    if org.is_empty() || org.chars().count() > 160 {
        return Err("Please enter the organization name (max 160 characters).");
    }
    let role = input.role.trim();
    if role.is_empty() || role.chars().count() > 120 {
        return Err("Please enter your role or title (max 120 characters).");
    }
    let desc = input.description.trim();
    if desc.chars().count() > 2500 {
        return Err("Description must be 2500 characters or fewer.");
    }
    let start_date = input.start_date.trim();
    if start_date.is_empty() || start_date.chars().count() > 40 {
        return Err("Please enter the start date.");
    }
    let end_date = if input.is_current {
        None
    } else {
        clean_optional_text(
            input.end_date.as_deref(),
            40,
            "End date must be 40 characters or fewer.",
        )?
    };

    Ok((
        org.to_string(),
        role.to_string(),
        desc.to_string(),
        start_date.to_string(),
        end_date,
        input.is_current,
    ))
}

async fn list_experience(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<StudentExperience>>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    sqlx::query_as::<_, StudentExperience>(
        "SELECT id, organization, role, description, start_date, end_date, is_current,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at
         FROM public.student_experience
         WHERE user_id = $1
         ORDER BY is_current DESC, created_at DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map(Json)
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not load experience."))
}

async fn create_experience(
    State(state): State<AppState>,
    user: AuthUser,
    Json(input): Json<ExperienceInput>,
) -> Result<(StatusCode, Json<StudentExperience>), (StatusCode, Json<ApiError>)> {
    let (org, role, desc, start_date, end_date, is_current) =
        validate_experience_input(&input).map_err(|msg| err(StatusCode::BAD_REQUEST, msg))?;
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    let created = sqlx::query_as::<_, StudentExperience>(
        "INSERT INTO public.student_experience (
            user_id, organization, role, description, start_date, end_date, is_current, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, now())
         RETURNING id, organization, role, description, start_date, end_date, is_current,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at",
    )
    .bind(user_id)
    .bind(&org)
    .bind(&role)
    .bind(&desc)
    .bind(&start_date)
    .bind(&end_date)
    .bind(is_current)
    .fetch_one(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not add experience."))?;

    Ok((StatusCode::CREATED, Json(created)))
}

async fn update_experience(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
    Json(input): Json<ExperienceInput>,
) -> Result<Json<StudentExperience>, (StatusCode, Json<ApiError>)> {
    let (org, role, desc, start_date, end_date, is_current) =
        validate_experience_input(&input).map_err(|msg| err(StatusCode::BAD_REQUEST, msg))?;
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;
    let exp_id = parse_id(&raw_id)?;

    let updated = sqlx::query_as::<_, StudentExperience>(
        "UPDATE public.student_experience
         SET organization = $3,
             role = $4,
             description = $5,
             start_date = $6,
             end_date = $7,
             is_current = $8,
             updated_at = now()
         WHERE id = $1 AND user_id = $2
         RETURNING id, organization, role, description, start_date, end_date, is_current,
                   to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS created_at,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at",
    )
    .bind(exp_id)
    .bind(user_id)
    .bind(&org)
    .bind(&role)
    .bind(&desc)
    .bind(&start_date)
    .bind(&end_date)
    .bind(is_current)
    .fetch_optional(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not update experience."))?;

    updated
        .map(Json)
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Experience entry not found."))
}

async fn delete_experience(
    State(state): State<AppState>,
    user: AuthUser,
    AxumPath(raw_id): AxumPath<String>,
) -> Result<Json<DeleteOk>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;
    let exp_id = parse_id(&raw_id)?;

    let res = sqlx::query("DELETE FROM public.student_experience WHERE id = $1 AND user_id = $2")
        .bind(exp_id)
        .bind(user_id)
        .execute(pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not delete experience."))?;

    if res.rows_affected() == 0 {
        return Err(err(StatusCode::NOT_FOUND, "Experience entry not found."));
    }
    Ok(Json(DeleteOk { deleted: true }))
}

/* ---------- 6. Profile Completion ---------- */

#[derive(Debug, Clone, Serialize)]
pub struct CompletionSection {
    pub key: &'static str,
    pub label: &'static str,
    pub completed: bool,
    pub percent: u32,
    pub hint: &'static str,
    pub tab: &'static str,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProfileCompletionResponse {
    pub overall_percent: u32,
    pub sections: Vec<CompletionSection>,
    pub missing_recommended: Vec<String>,
}

pub struct CompletionSnapshot {
    pub profile: Option<db::StudentProfile>,
    pub social: SocialProfiles,
    pub skills_count: i64,
    pub certs_count: i64,
    pub projects_count: i64,
}

fn filled(s: &str) -> bool {
    !s.trim().is_empty()
}

pub fn calculate_profile_completion(snap: &CompletionSnapshot) -> ProfileCompletionResponse {
    let p = snap.profile.as_ref();

    // Personal Info (weight 15): full_name, phone_number, location
    let personal_filled = p
        .map(|x| usize::from(filled(&x.full_name)) + usize::from(filled(&x.phone_number)) + usize::from(filled(&x.location)))
        .unwrap_or(0);
    let personal_pct = ((personal_filled * 100) / 3) as u32;

    // Academic Details (weight 15): dept, sec, sprn_number, year, college_name, graduation_year
    let academic_filled = p
        .map(|x| {
            usize::from(filled(&x.dept))
                + usize::from(filled(&x.sec))
                + usize::from(filled(&x.sprn_number))
                + usize::from(filled(&x.year))
                + usize::from(filled(&x.college_name))
                + usize::from(filled(&x.graduation_year))
        })
        .unwrap_or(0);
    let academic_pct = ((academic_filled * 100) / 6) as u32;

    // Developer Profiles (weight 10, optional bonus/recommended)
    let social_fields = [
        &snap.social.linkedin_url,
        &snap.social.github_url,
        &snap.social.aws_builder_id,
        &snap.social.aws_builder_profile_url,
        &snap.social.leetcode_url,
        &snap.social.hackerrank_url,
        &snap.social.codechef_url,
        &snap.social.geeksforgeeks_url,
        &snap.social.portfolio_url,
        &snap.social.personal_website_url,
    ];
    let social_count = social_fields.iter().filter(|s| filled(s)).count();
    let social_pct = match social_count {
        0 => 0,
        1 => 50,
        2 => 75,
        _ => 100,
    };

    // Technical Skills (weight 20)
    let skills_pct = match snap.skills_count {
        0 => 0,
        1..=2 => 50,
        3..=4 => 80,
        _ => 100,
    };

    // Certifications (weight 10, optional recommended)
    let certs_pct = if snap.certs_count >= 1 { 100 } else { 0 };

    // Projects (weight 15)
    let projects_pct = match snap.projects_count {
        0 => 0,
        1 => 75,
        _ => 100,
    };

    // Career Preferences (weight 15)
    let career_filled = p
        .map(|x| {
            usize::from(filled(&x.target_job_role))
                + usize::from(filled(&x.preferred_industry))
                + usize::from(filled(&x.preferred_location))
                + usize::from(filled(&x.employment_type))
                + usize::from(filled(&x.career_objective))
                + usize::from(filled(&x.internship_preference))
                + usize::from(filled(&x.preferred_tech_stack))
        })
        .unwrap_or(0);
    let career_pct = ((career_filled * 100) / 7) as u32;

    let weighted = (personal_pct * 15
        + academic_pct * 15
        + social_pct * 10
        + skills_pct * 20
        + certs_pct * 10
        + projects_pct * 15
        + career_pct * 15)
        / 100;

    let sections = vec![
        CompletionSection {
            key: "personal",
            label: "Personal Info",
            completed: personal_pct == 100,
            percent: personal_pct,
            hint: if personal_pct == 100 {
                "Name, phone, and location saved."
            } else {
                "Add your name, phone number, and city/location."
            },
            tab: "personal",
        },
        CompletionSection {
            key: "academic",
            label: "Academic Details",
            completed: academic_pct == 100,
            percent: academic_pct,
            hint: if academic_pct == 100 {
                "College and academic details complete."
            } else {
                "Add your college name, graduation year, and department info."
            },
            tab: "academic",
        },
        CompletionSection {
            key: "social",
            label: "Developer Profiles",
            completed: social_count >= 1,
            percent: social_pct,
            hint: if social_count >= 3 {
                "Strong set of public developer profiles."
            } else {
                "Optional: add LinkedIn, GitHub, coding, or portfolio links."
            },
            tab: "social",
        },
        CompletionSection {
            key: "skills",
            label: "Technical Skills",
            completed: snap.skills_count >= 5,
            percent: skills_pct,
            hint: if snap.skills_count >= 5 {
                "5+ categorized skills added."
            } else {
                "Add at least 5 real skills you can discuss in interviews."
            },
            tab: "skills",
        },
        CompletionSection {
            key: "certifications",
            label: "Certifications",
            completed: snap.certs_count >= 1,
            percent: certs_pct,
            hint: if snap.certs_count >= 1 {
                "Certification credentials saved."
            } else {
                "Optional: list verified courses or certifications."
            },
            tab: "certifications",
        },
        CompletionSection {
            key: "projects",
            label: "Projects",
            completed: snap.projects_count >= 2,
            percent: projects_pct,
            hint: if snap.projects_count >= 2 {
                "Portfolio projects documented."
            } else {
                "Add 2+ projects with tech stack and optional links."
            },
            tab: "projects",
        },
        CompletionSection {
            key: "career",
            label: "Career Preferences",
            completed: career_pct >= 70,
            percent: career_pct,
            hint: if career_pct >= 70 {
                "Target role and preferences saved."
            } else {
                "Define your target job role, location, and career objective."
            },
            tab: "career",
        },
    ];

    let mut missing_recommended = Vec::new();
    if personal_pct < 100 {
        missing_recommended.push("Complete Personal Information (add your location and phone)".to_string());
    }
    if academic_pct < 100 {
        missing_recommended.push("Add your College/University name and Graduation Year".to_string());
    }
    if social_count == 0 {
        missing_recommended.push("Optional: add a GitHub, LinkedIn, or Portfolio link".to_string());
    }
    if snap.skills_count < 5 {
        missing_recommended.push("Add at least 5 categorized Technical Skills".to_string());
    }
    if snap.certs_count == 0 {
        missing_recommended.push("Optional: add a verified Certification or credential".to_string());
    }
    if snap.projects_count == 0 {
        missing_recommended.push("Add your key academic or personal Projects".to_string());
    }
    if career_pct < 50 {
        missing_recommended.push("Set your Target Job Role and Career Objective".to_string());
    }

    ProfileCompletionResponse {
        overall_percent: weighted.min(100),
        sections,
        missing_recommended,
    }
}

async fn get_profile_completion(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<ProfileCompletionResponse>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let user_id = parse_uid(&user)?;

    let profile = db::get_profile(pool, user_id)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not load profile."))?;

    let social = sqlx::query_as::<_, SocialProfiles>(
        "SELECT linkedin_url, github_url, aws_builder_id, aws_builder_profile_url,
                leetcode_url, hackerrank_url, codechef_url, geeksforgeeks_url,
                portfolio_url, personal_website_url,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS updated_at
         FROM public.student_social_profiles
         WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not load social links."))?
    .unwrap_or_default();

    let (skills_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*)::bigint FROM public.student_skills WHERE user_id = $1")
            .bind(user_id)
            .fetch_one(pool)
            .await
            .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not count skills."))?;

    let (certs_count,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*)::bigint FROM public.student_certifications WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not count certifications."))?;

    let (projects_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*)::bigint FROM public.student_projects WHERE user_id = $1")
            .bind(user_id)
            .fetch_one(pool)
            .await
            .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Could not count projects."))?;

    let result = calculate_profile_completion(&CompletionSnapshot {
        profile,
        social,
        skills_count,
        certs_count,
        projects_count,
    });

    Ok(Json(result))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn url_validation_accepts_valid_http_and_empty_and_rejects_dangerous_urls() {
        assert_eq!(validate_optional_url("").unwrap(), "");
        assert_eq!(validate_optional_url("   ").unwrap(), "");
        assert_eq!(
            validate_optional_url("https://github.com/alice").unwrap(),
            "https://github.com/alice"
        );
        assert_eq!(
            validate_optional_url("http://example.com:8080/portfolio?tab=1").unwrap(),
            "http://example.com:8080/portfolio?tab=1"
        );
        assert_eq!(
            validate_optional_url("HTTPS://www.linkedin.com/in/alice-dev").unwrap(),
            "HTTPS://www.linkedin.com/in/alice-dev"
        );

        assert!(validate_optional_url("javascript:alert(1)").is_err());
        assert!(validate_optional_url("JAVASCRIPT:alert(1)").is_err());
        assert!(validate_optional_url("data:text/html,<script>alert(1)</script>").is_err());
        assert!(validate_optional_url("ftp://example.com/file").is_err());
        assert!(validate_optional_url("not-a-url").is_err());
        assert!(validate_optional_url("https://localhost").is_err());
        assert!(validate_optional_url("https://github.com/has space").is_err());
        assert!(validate_optional_url("https://user:pass@github.com").is_err());
        assert!(validate_optional_url("https://..example.com").is_err());
    }

    #[test]
    fn profile_schema_enables_rls_and_creates_all_five_tables_and_case_insensitive_index() {
        for col in [
            "college_name",
            "graduation_year",
            "location",
            "target_job_role",
            "preferred_industry",
            "preferred_location",
            "employment_type",
            "career_objective",
            "internship_preference",
            "preferred_tech_stack",
            "updated_at",
        ] {
            let expected = format!("alter table public.profiles add column if not exists {col}");
            assert!(PROFILE_SCHEMA_SQL.contains(&expected), "missing column {col}");
        }

        for table in [
            "student_social_profiles",
            "student_skills",
            "student_certifications",
            "student_projects",
            "student_experience",
        ] {
            let expected_rls = format!("alter table public.{table} enable row level security");
            assert!(PROFILE_SCHEMA_SQL.contains(&expected_rls), "missing RLS on {table}");
            let expected_fk = format!("create table if not exists public.{table}");
            assert!(PROFILE_SCHEMA_SQL.contains(&expected_fk), "missing table {table}");
        }

        assert!(PROFILE_SCHEMA_SQL.contains("references auth.users (id) on delete cascade"));
        assert!(PROFILE_SCHEMA_SQL.contains("(user_id, lower(skill_name))"));
        assert!(PROFILE_SCHEMA_SQL.contains("auth.uid() = user_id or public.is_admin()"));
        assert!(PROFILE_SCHEMA_SQL.contains("check (status in ('Planned', 'In Progress', 'Completed', 'Archived'))"));
    }

    #[test]
    fn skill_validation_checks_name_and_ten_categories() {
        assert_eq!(SKILL_CATEGORIES.len(), 10);
        assert!(validate_skill_input("Rust", "Programming Languages").is_ok());
        assert!(validate_skill_input("AWS", "Cloud Computing").is_ok());
        assert!(validate_skill_input("   ", "Backend Development").is_err());
        assert!(validate_skill_input("Rust", "Invalid Category").is_err());
        assert!(validate_skill_input(&"x".repeat(81), "Databases").is_err());
    }

    #[test]
    fn completion_calculation_handles_empty_partial_and_full_profiles() {
        let empty = calculate_profile_completion(&CompletionSnapshot {
            profile: None,
            social: SocialProfiles::default(),
            skills_count: 0,
            certs_count: 0,
            projects_count: 0,
        });
        assert_eq!(empty.overall_percent, 0);
        assert_eq!(empty.sections.len(), 7);
        assert!(!empty.missing_recommended.is_empty());

        let full_profile = db::StudentProfile {
            id: Uuid::new_v4(),
            user_id: Uuid::new_v4(),
            full_name: "Alice".to_string(),
            dept: "CSE".to_string(),
            sec: "A".to_string(),
            sprn_number: "SPRN01".to_string(),
            year: "4th Year".to_string(),
            phone_number: "9876543210".to_string(),
            email: "alice@example.com".to_string(),
            college_name: "MIT".to_string(),
            graduation_year: "2026".to_string(),
            location: "Bengaluru".to_string(),
            target_job_role: "Backend Engineer".to_string(),
            preferred_industry: "SaaS".to_string(),
            preferred_location: "Remote".to_string(),
            employment_type: "Full-time".to_string(),
            career_objective: "Build reliable distributed systems.".to_string(),
            internship_preference: "Summer 2026".to_string(),
            preferred_tech_stack: "Rust, PostgreSQL, React".to_string(),
            created_at: "2026-01-01T00:00:00Z".to_string(),
            updated_at: "2026-01-01T00:00:00Z".to_string(),
        };
        let full = calculate_profile_completion(&CompletionSnapshot {
            profile: Some(full_profile),
            social: SocialProfiles {
                github_url: "https://github.com/alice".to_string(),
                linkedin_url: "https://linkedin.com/in/alice".to_string(),
                portfolio_url: "https://alice.dev".to_string(),
                ..SocialProfiles::default()
            },
            skills_count: 6,
            certs_count: 1,
            projects_count: 2,
        });
        assert_eq!(full.overall_percent, 100);
        assert!(full.missing_recommended.is_empty());
        assert!(full.sections.iter().all(|s| s.completed));

        let partial = calculate_profile_completion(&CompletionSnapshot {
            profile: Some(db::StudentProfile {
                id: Uuid::new_v4(),
                user_id: Uuid::new_v4(),
                full_name: "Bob".to_string(),
                dept: "IT".to_string(),
                sec: "B".to_string(),
                sprn_number: "SPRN02".to_string(),
                year: "3rd Year".to_string(),
                phone_number: "9876543211".to_string(),
                email: "bob@example.com".to_string(),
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
                created_at: "2026-01-01T00:00:00Z".to_string(),
                updated_at: "2026-01-01T00:00:00Z".to_string(),
            }),
            social: SocialProfiles::default(),
            skills_count: 2,
            certs_count: 0,
            projects_count: 1,
        });
        assert!(partial.overall_percent > 20 && partial.overall_percent < 70);
    }
}
