use axum::{
    extract::FromRequestParts,
    http::{header::AUTHORIZATION, request::Parts, StatusCode},
    Json,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{db, AppState};

/// Verified student identity returned by protected routes.
#[derive(Debug, Clone, Serialize)]
pub struct AuthUser {
    pub id: String,
    pub email: Option<String>,
}

/// Verified identity guaranteed to have role = 'admin' in public.user_roles.
#[derive(Debug, Clone, Serialize)]
pub struct AdminUser {
    pub id: String,
    pub email: Option<String>,
}

/// Simple JSON error format shared by auth rejections.
#[derive(Debug, Serialize)]
pub struct AuthError {
    pub error: &'static str,
}

#[derive(Debug, Deserialize)]
struct SupabaseUserResponse {
    id: String,
    email: Option<String>,
}

fn reject(status: StatusCode, error: &'static str) -> (StatusCode, Json<AuthError>) {
    (status, Json(AuthError { error }))
}

/// Axum extractor that verifies the Supabase access token on every protected API request.
/// It never logs tokens, headers, or passwords.
impl FromRequestParts<AppState> for AuthUser {
    type Rejection = (StatusCode, Json<AuthError>);

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        if !state.supabase_configured() {
            return Err(reject(
                StatusCode::SERVICE_UNAVAILABLE,
                "Supabase Auth is not configured on the server. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in apps/backend/.env.",
            ));
        }

        let auth_header = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            .ok_or_else(|| {
                reject(
                    StatusCode::UNAUTHORIZED,
                    "Missing Authorization header. Please log in.",
                )
            })?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .map(str::trim)
            .filter(|t| !t.is_empty())
            .ok_or_else(|| {
                reject(
                    StatusCode::UNAUTHORIZED,
                    "Invalid Authorization header format. Expected 'Bearer <access_token>'.",
                )
            })?;

        let url = format!("{}/auth/v1/user", state.supabase_url);

        let response = state
            .http
            .get(&url)
            .header("apikey", &state.supabase_publishable_key)
            .bearer_auth(token)
            .send()
            .await
            .map_err(|_| {
                reject(
                    StatusCode::BAD_GATEWAY,
                    "Could not reach Supabase Auth to verify your session. Please try again.",
                )
            })?;

        if response.status() == StatusCode::UNAUTHORIZED
            || response.status() == StatusCode::FORBIDDEN
        {
            return Err(reject(
                StatusCode::UNAUTHORIZED,
                "Your session is invalid or expired. Please log in again.",
            ));
        }

        if !response.status().is_success() {
            return Err(reject(
                StatusCode::BAD_GATEWAY,
                "Supabase Auth returned an unexpected error while verifying your session.",
            ));
        }

        let user: SupabaseUserResponse = response.json().await.map_err(|_| {
            reject(
                StatusCode::BAD_GATEWAY,
                "Could not read the user profile returned by Supabase Auth.",
            )
        })?;

        Ok(AuthUser {
            id: user.id,
            email: user.email,
        })
    }
}

/// Axum extractor for /api/admin/* routes.
/// Always verifies the Supabase token AND checks role = 'admin' in public.user_roles.
impl FromRequestParts<AppState> for AdminUser {
    type Rejection = (StatusCode, Json<AuthError>);

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let user = AuthUser::from_request_parts(parts, state).await?;

        let pool = state.db_pool.as_ref().ok_or_else(|| {
            reject(
                StatusCode::SERVICE_UNAVAILABLE,
                "Database is not connected, so admin role cannot be verified.",
            )
        })?;

        let user_id = Uuid::parse_str(&user.id)
            .map_err(|_| reject(StatusCode::UNAUTHORIZED, "Invalid user ID in session."))?;

        let role = db::get_user_role(pool, user_id).await.map_err(|_| {
            reject(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not verify admin role. Make sure db/schema.sql has been run in Supabase.",
            )
        })?;

        if role != "admin" {
            return Err(reject(StatusCode::FORBIDDEN, "Admin access required."));
        }

        Ok(AdminUser {
            id: user.id,
            email: user.email,
        })
    }
}
