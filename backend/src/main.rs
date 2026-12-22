mod ai;
mod auth;
mod db;
mod parser;
mod routes;
mod scoring;

use sqlx::PgPool;
use std::net::SocketAddr;
use std::time::Duration;

#[derive(Clone)]
pub struct AppState {
    pub http: reqwest::Client,
    pub supabase_url: String,
    pub supabase_publishable_key: String,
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

    let port: u16 = match std::env::var("PORT") {
        Ok(value) => match value.parse() {
            Ok(p) => p,
            Err(_) => {
                eprintln!("Error: PORT must be a number between 1 and 65535 (got '{value}').");
                std::process::exit(1);
            }
        },
        Err(_) => 3000,
    };

    let supabase_url = std::env::var("SUPABASE_URL")
        .unwrap_or_default()
        .trim()
        .trim_end_matches('/')
        .to_string();

    let supabase_publishable_key = std::env::var("SUPABASE_PUBLISHABLE_KEY")
        .unwrap_or_default()
        .trim()
        .to_string();

    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_default()
        .trim()
        .to_string();

    let http = match reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
    {
        Ok(client) => client,
        Err(err) => {
            eprintln!("Error: Could not initialize HTTP client: {err}");
            std::process::exit(1);
        }
    };

    let db_pool = db::connect_pool(&database_url).await;

    let state = AppState {
        http,
        supabase_url,
        supabase_publishable_key,
        db_pool,
    };

    if !state.supabase_configured() {
        eprintln!(
            "Warning: SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is empty in backend/.env. \
             Auth endpoints will return 503 until you fill them in."
        );
    }

    let app = routes::create_router(state);
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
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
