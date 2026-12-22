mod ai;
mod auth;
mod db;
mod parser;
mod routes;
mod scoring;
mod scoring_taxonomy;

use ai::AiConfig;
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
    pub db_pool: Option<PgPool>,
}

impl AppState {
    pub fn supabase_configured(&self) -> bool {
        !self.supabase_url.is_empty() && !self.supabase_publishable_key.is_empty()
    }
}

#[tokio::main]
async fn main() {
    // Load backend/.env if present (works when run from backend/ or ats-checker/).
    if dotenvy::dotenv().is_err() {
        let _ = dotenvy::from_filename("backend/.env");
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

    let ai = AiConfig {
        api_key: std::env::var("AI_API_KEY").unwrap_or_default().trim().to_string(),
        base_url: std::env::var("AI_API_BASE_URL")
            .unwrap_or_else(|_| "https://api.openai.com/v1".to_string())
            .trim()
            .to_string(),
        model: std::env::var("AI_MODEL")
            .unwrap_or_else(|_| "gpt-4o-mini".to_string())
            .trim()
            .to_string(),
        rate_limit_per_hour: std::env::var("AI_RATE_LIMIT_PER_HOUR")
            .ok()
            .and_then(|v| v.trim().parse::<i64>().ok())
            .filter(|n| *n > 0 && *n <= 500)
            .unwrap_or(10),
    };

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
    }

    let state = AppState {
        http,
        supabase_url,
        supabase_publishable_key,
        supabase_service_role_key,
        supabase_storage_bucket,
        allowed_origins,
        ai,
        db_pool,
    };

    if !state.supabase_configured() {
        eprintln!(
            "Warning: SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is empty in backend/.env. \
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
            "Info: AI_API_KEY not set — AI correction endpoints will return 503 until configured."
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
