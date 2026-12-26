mod ai;
mod ai_provider;
mod auth;
mod coach_chat;
mod dashboard;
mod db;
mod features;
mod job_importer;
mod job_tracker;
mod knowledge_routes;
mod parser;
mod profile;
mod routes;
mod scoring;
mod scoring_taxonomy;
mod services;

use ai_provider::{AiConfig, EmbeddingConfig};
use sqlx::PgPool;
use std::net::{IpAddr, SocketAddr};
use std::time::Duration;

#[derive(Clone)]
pub struct AppState {
    pub http: reqwest::Client,
    pub supabase_url: String,
    pub supabase_publishable_key: String,
    pub supabase_service_role_key: String,
    pub supabase_storage_bucket: String,
    pub allowed_origins: Vec<String>,
    pub ai: AiConfig,
    pub embeddings: EmbeddingConfig,
    pub db_pool: Option<PgPool>,
}

impl AppState {
    pub fn supabase_configured(&self) -> bool {
        !self.supabase_url.is_empty() && !self.supabase_publishable_key.is_empty()
    }
}

#[tokio::main]
async fn main() {
    // Load apps/backend/.env if present (works when run from apps/backend/ or the repo root).
    if dotenvy::dotenv().is_err() {
        let _ = dotenvy::from_filename("apps/backend/.env");
    }

    let host_str = std::env::var("HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
    let host: IpAddr = match host_str.trim().parse() {
        Ok(ip) => ip,
        Err(_) => {
            eprintln!("Error: HOST must be a valid IP address (got '{host_str}').");
            std::process::exit(1);
        }
    };

    let port: u16 = match std::env::var("PORT") {
        Ok(value) => match value.trim().parse() {
            Ok(p) => p,
            Err(_) => {
                eprintln!("Error: PORT must be a number between 1 and 65535 (got '{value}').");
                std::process::exit(1);
            }
        },
        Err(_) => 3000,
    };

    let allowed_origins: Vec<String> = std::env::var("ALLOWED_ORIGINS")
        .unwrap_or_else(|_| "http://127.0.0.1:3000,http://localhost:5173".to_string())
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let supabase_url = std::env::var("SUPABASE_URL")
        .unwrap_or_default()
        .trim()
        .trim_end_matches('/')
        .to_string();

    let supabase_publishable_key = std::env::var("SUPABASE_PUBLISHABLE_KEY")
        .unwrap_or_default()
        .trim()
        .to_string();

    let supabase_service_role_key = std::env::var("SUPABASE_SERVICE_ROLE_KEY")
        .or_else(|_| std::env::var("SUPABASE_SECRET_KEY"))
        .unwrap_or_default()
        .trim()
        .to_string();

    let supabase_storage_bucket = std::env::var("SUPABASE_STORAGE_BUCKET")
        .unwrap_or_else(|_| "student-resumes".to_string())
        .trim()
        .to_string();

    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_default()
        .trim()
        .to_string();

    let ai = AiConfig::from_env();
    let embeddings = EmbeddingConfig::from_env();

    let http = match reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
    {
        Ok(client) => client,
        Err(err) => {
            eprintln!("Error: Could not initialize HTTP client: {err}");
            std::process::exit(1);
        }
    };

    let db_pool = db::connect_pool(&database_url).await;
    if let Some(pool) = &db_pool {
        db::ensure_schema(pool).await;
        db::ensure_rag_schema(pool).await;
        features::ensure_features_schema(pool).await;
        job_tracker::ensure_job_tracker_schema(pool).await;
        profile::ensure_profile_schema(pool).await;
        if embeddings.configured() {
            if let Some(dim) = embeddings.dimensions {
                db::seed_embedding_config_if_empty(
                    pool,
                    &embeddings.provider,
                    &embeddings.model,
                    dim,
                )
                .await;
            }
        }
    }

    let state = AppState {
        http,
        supabase_url,
        supabase_publishable_key,
        supabase_service_role_key,
        supabase_storage_bucket,
        allowed_origins,
        ai,
        embeddings,
        db_pool,
    };

    if !state.supabase_configured() {
        eprintln!(
            "Warning: SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is empty in apps/backend/.env. \
             Auth endpoints will return 503 until you fill them in."
        );
    }
    if state.supabase_service_role_key.is_empty() {
        println!(
            "Info: SUPABASE_SERVICE_ROLE_KEY not set — PDF/DOCX text extraction works, \
             and raw file archiving to private Storage bucket '{}' is skipped until configured.",
            state.supabase_storage_bucket
        );
    }
    if !state.ai.configured() {
        println!(
            "Info: AI chat provider not fully configured (need AI_API_KEY, AI_API_BASE_URL, and AI_MODEL) — AI endpoints will return 503."
        );
    } else {
        println!(
            "AI chat provider configured: {} (model: {}).",
            state.ai.provider.as_str(),
            state.ai.model
        );
    }

    let app = routes::create_router(state);
    let addr = SocketAddr::from((host, port));
    println!("ATS Resume Checker running at http://{addr}");

    let listener = match tokio::net::TcpListener::bind(addr).await {
        Ok(listener) => listener,
        Err(err) => {
            eprintln!("Error: Could not bind to http://{addr}: {err}");
            std::process::exit(1);
        }
    };

    if let Err(err) = axum::serve(listener, app).await {
        eprintln!("Error: Server stopped unexpectedly: {err}");
        std::process::exit(1);
    }
}
