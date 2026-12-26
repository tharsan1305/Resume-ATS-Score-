use serde::Serialize;
use serde_json::Value;
use std::time::{Duration, Instant};

use crate::ai_provider::{call_chat_completion, AiConfig, AiProvider, AiProviderError};

#[derive(Debug, Clone, Serialize)]
pub struct ConnectionTestResult {
    pub ok: bool,
    pub provider: String,
    pub model: String,
    pub model_verified: bool,
    pub latency_ms: u64,
    pub tokens_used: Option<i32>,
    pub message: &'static str,
}

/// Checks `GET {base_url}/models` to verify that `config.model` is currently listed as active.
/// Never logs API keys or raw provider error payloads.
pub async fn verify_model_supported(
    http: &reqwest::Client,
    config: &AiConfig,
) -> Result<bool, AiProviderError> {
    if !config.configured() {
        return Err(AiProviderError::NotConfigured);
    }

    let url = format!("{}/models", config.base_url.trim_end_matches('/'));
    let response = http
        .get(&url)
        .timeout(Duration::from_secs(config.timeout_secs.min(15)))
        .bearer_auth(&config.api_key)
        .send()
        .await
        .map_err(|err| {
            if err.is_timeout() {
                AiProviderError::Timeout
            } else {
                AiProviderError::Unavailable
            }
        })?;

    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return Err(AiProviderError::Unauthorized);
    }
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return Err(AiProviderError::RateLimited);
    }
    if status == reqwest::StatusCode::PAYMENT_REQUIRED {
        return Err(AiProviderError::PaymentRequired);
    }
    if !status.is_success() {
        return Err(AiProviderError::Unavailable);
    }

    let body: Value = response
        .json()
        .await
        .map_err(|_| AiProviderError::InvalidResponse)?;

    let found = body
        .get("data")
        .and_then(Value::as_array)
        .map(|models| {
            models.iter().any(|m| {
                m.get("id")
                    .and_then(Value::as_str)
                    .map(|id| id == config.model)
                    .unwrap_or(false)
            })
        })
        .unwrap_or(false);

    if !found {
        return Err(AiProviderError::UnsupportedModel);
    }

    Ok(true)
}

/// Sends a real minimal connectivity check to the configured Groq/OpenAI-compatible provider.
/// Delegates chat completion transport directly to `ai_provider::call_chat_completion` (no duplication).
/// Never exposes the API key and never returns fake success.
pub async fn test_connection(
    http: &reqwest::Client,
    config: &AiConfig,
) -> Result<ConnectionTestResult, AiProviderError> {
    if !config.configured() {
        return Err(AiProviderError::NotConfigured);
    }

    let started = Instant::now();

    // Verify model ID against `/models` for Groq and OpenAI-compatible routers that expose it.
    let model_verified = if matches!(config.provider, AiProvider::Groq | AiProvider::HuggingFace) {
        verify_model_supported(http, config).await?
    } else {
        false
    };

    let completion = call_chat_completion(
        http,
        config,
        "Reply with the single word OK.",
        "Connection test.",
        0.0,
        256,
    )
    .await?;

    let latency_ms = started.elapsed().as_millis() as u64;

    Ok(ConnectionTestResult {
        ok: !completion.content.trim().is_empty(),
        provider: config.provider.as_str().to_string(),
        model: config.model.clone(),
        model_verified,
        latency_ms,
        tokens_used: completion.tokens_used,
        message: "Live AI connection verified successfully.",
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        http::StatusCode,
        routing::{get, post},
        Json, Router,
    };
    use serde_json::json;

    async fn spawn_mock(app: Router) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        format!("http://{addr}/v1")
    }

    fn cfg(base_url: String, model: &str) -> AiConfig {
        AiConfig {
            provider: AiProvider::Groq,
            api_key: "mock-groq-key-secret".to_string(),
            base_url,
            model: model.to_string(),
            rate_limit_per_hour: 10,
            timeout_secs: 5,
        }
    }

    #[tokio::test]
    async fn verifies_model_and_chat_connection_against_mock_groq() {
        let app = Router::new()
            .route(
                "/v1/models",
                get(|| async {
                    Json(json!({ "data": [{ "id": "openai/gpt-oss-20b" }] }))
                }),
            )
            .route(
                "/v1/chat/completions",
                post(|| async {
                    Json(json!({
                        "choices": [{ "message": { "content": "OK" } }],
                        "usage": { "total_tokens": 12 }
                    }))
                }),
            );

        let base = spawn_mock(app).await;
        let client = reqwest::Client::new();
        let res = test_connection(&client, &cfg(base, "openai/gpt-oss-20b"))
            .await
            .expect("mock connection test should pass");
        assert!(res.ok);
        assert!(res.model_verified);
        assert_eq!(res.provider, "groq");
        assert_eq!(res.tokens_used, Some(12));
    }

    #[tokio::test]
    async fn rejects_unsupported_model_during_connection_test() {
        let app = Router::new().route(
            "/v1/models",
            get(|| async {
                Json(json!({ "data": [{ "id": "some-other-model" }] }))
            }),
        );
        let base = spawn_mock(app).await;
        let client = reqwest::Client::new();
        let err = test_connection(&client, &cfg(base, "deprecated-model"))
            .await
            .unwrap_err();
        assert_eq!(err, AiProviderError::UnsupportedModel);
    }

    #[tokio::test]
    async fn rejects_invalid_key_without_leaking_secret() {
        let app = Router::new().route(
            "/v1/models",
            get(|| async { (StatusCode::UNAUTHORIZED, "Invalid API key mock-groq-key-secret") }),
        );
        let base = spawn_mock(app).await;
        let client = reqwest::Client::new();
        let err = test_connection(&client, &cfg(base, "openai/gpt-oss-20b"))
            .await
            .unwrap_err();
        assert_eq!(err, AiProviderError::Unauthorized);
        assert!(!err.message().contains("mock-groq-key-secret"));
    }

    /// Manual real Groq connection test via groq_service. Run explicitly:
    ///   cargo test manual_groq_service_connection_test -- --ignored --nocapture
    #[tokio::test]
    #[ignore]
    async fn manual_groq_service_connection_test() {
        if dotenvy::dotenv().is_err() {
            let _ = dotenvy::from_filename("apps/backend/.env");
        }
        let config = AiConfig::from_env();
        let client = reqwest::Client::new();
        let res = test_connection(&client, &config)
            .await
            .expect("live groq_service connection test should succeed");
        assert!(res.ok);
        assert!(res.model_verified);
        println!(
            "groq_service live test OK: provider={}, model={}, model_verified={}, latency_ms={}, tokens={:?}",
            res.provider, res.model, res.model_verified, res.latency_ms, res.tokens_used
        );
    }
}
