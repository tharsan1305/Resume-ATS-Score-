use axum::http::StatusCode;
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AiProvider {
    Groq,
    OpenAi,
    HuggingFace,
    Ollama,
    OpenAiCompatible,
}

impl AiProvider {
    pub fn from_env(raw_provider: &str, base_url: &str) -> Self {
        match raw_provider.trim().to_lowercase().as_str() {
            "groq" => AiProvider::Groq,
            "openai" => AiProvider::OpenAi,
            "huggingface" | "hf" => AiProvider::HuggingFace,
            "ollama" => AiProvider::Ollama,
            "openai-compatible" | "openai_compatible" | "custom" => AiProvider::OpenAiCompatible,
            "" => {
                let u = base_url.to_lowercase();
                if u.contains("groq.com") {
                    AiProvider::Groq
                } else if u.contains("huggingface.co") {
                    AiProvider::HuggingFace
                } else if u.contains("11434") || u.contains("ollama") {
                    AiProvider::Ollama
                } else if u.contains("openai.com") {
                    AiProvider::OpenAi
                } else {
                    AiProvider::OpenAiCompatible
                }
            }
            _ => AiProvider::OpenAiCompatible,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            AiProvider::Groq => "groq",
            AiProvider::OpenAi => "openai",
            AiProvider::HuggingFace => "huggingface",
            AiProvider::Ollama => "ollama",
            AiProvider::OpenAiCompatible => "openai-compatible",
        }
    }

    pub fn default_base_url(self) -> &'static str {
        match self {
            AiProvider::Groq => "https://api.groq.com/openai/v1",
            AiProvider::OpenAi => "https://api.openai.com/v1",
            AiProvider::HuggingFace => "https://router.huggingface.co/v1",
            AiProvider::Ollama => "http://127.0.0.1:11434/v1",
            AiProvider::OpenAiCompatible => "",
        }
    }
}

/// Chat completion provider configuration loaded strictly from backend environment variables.
/// No model IDs or API keys are hardcoded.
#[derive(Debug, Clone)]
pub struct AiConfig {
    pub provider: AiProvider,
    pub api_key: String,
    pub base_url: String,
    pub model: String,
    pub rate_limit_per_hour: i64,
    pub timeout_secs: u64,
}

impl AiConfig {
    pub fn from_env() -> Self {
        let raw_provider = std::env::var("AI_PROVIDER").unwrap_or_default();
        let raw_base = std::env::var("AI_API_BASE_URL")
            .or_else(|_| std::env::var("HF_BASE_URL"))
            .unwrap_or_default()
            .trim()
            .to_string();

        let provider = AiProvider::from_env(&raw_provider, &raw_base);
        let base_url = if raw_base.is_empty() {
            provider.default_base_url().to_string()
        } else {
            raw_base
        };

        let api_key = std::env::var("AI_API_KEY")
            .or_else(|_| std::env::var("HF_TOKEN"))
            .unwrap_or_default()
            .trim()
            .to_string();

        let model = std::env::var("AI_MODEL")
            .or_else(|_| std::env::var("HF_MODEL"))
            .unwrap_or_default()
            .trim()
            .to_string();

        let rate_limit_per_hour = std::env::var("AI_RATE_LIMIT_PER_HOUR")
            .ok()
            .and_then(|v| v.trim().parse::<i64>().ok())
            .filter(|n| *n > 0 && *n <= 500)
            .unwrap_or(10);

        let timeout_secs = std::env::var("AI_TIMEOUT_SECS")
            .ok()
            .and_then(|v| v.trim().parse::<u64>().ok())
            .filter(|n| (5..=120).contains(n))
            .unwrap_or(30);

        Self {
            provider,
            api_key,
            base_url,
            model,
            rate_limit_per_hour,
            timeout_secs,
        }
    }

    pub fn configured(&self) -> bool {
        !self.api_key.trim().is_empty()
            && !self.base_url.trim().is_empty()
            && !self.model.trim().is_empty()
    }
}

/// Independent embedding provider configuration kept ready for RAG.
/// Groq chat completion does NOT automatically provide embeddings.
#[derive(Debug, Clone)]
pub struct EmbeddingConfig {
    pub provider: String,
    pub api_key: String,
    pub base_url: String,
    pub model: String,
    pub dimensions: Option<usize>,
    pub timeout_secs: u64,
}

impl EmbeddingConfig {
    pub fn from_env() -> Self {
        let provider = std::env::var("EMBEDDING_PROVIDER")
            .unwrap_or_default()
            .trim()
            .to_lowercase();
        let raw_base = std::env::var("EMBEDDING_BASE_URL")
            .unwrap_or_default()
            .trim()
            .to_string();
        let base_url = if raw_base.is_empty() {
            match provider.as_str() {
                "openai" => "https://api.openai.com/v1".to_string(),
                "gemini" => "https://generativelanguage.googleapis.com/v1beta".to_string(),
                "ollama" => "http://127.0.0.1:11434/v1".to_string(),
                "huggingface" | "hf" => "https://router.huggingface.co/hf-inference/models".to_string(),
                _ => String::new(),
            }
        } else {
            raw_base
        };

        let dimensions = std::env::var("EMBEDDING_DIMENSIONS")
            .ok()
            .and_then(|v| v.trim().parse::<usize>().ok())
            .filter(|n| *n > 0 && *n <= 8192);

        let timeout_secs = std::env::var("EMBEDDING_TIMEOUT_SECS")
            .ok()
            .and_then(|v| v.trim().parse::<u64>().ok())
            .filter(|n| (5..=120).contains(n))
            .unwrap_or(30);

        Self {
            provider,
            api_key: std::env::var("EMBEDDING_API_KEY").unwrap_or_default().trim().to_string(),
            base_url,
            model: std::env::var("EMBEDDING_MODEL").unwrap_or_default().trim().to_string(),
            dimensions,
            timeout_secs,
        }
    }

    pub fn configured(&self) -> bool {
        !self.provider.is_empty()
            && !self.api_key.is_empty()
            && !self.base_url.is_empty()
            && !self.model.is_empty()
    }
}

#[derive(Debug, Clone)]
pub struct ChatCompletionResult {
    pub content: String,
    pub tokens_used: Option<i32>,
}

/// Student-safe AI provider errors. Never include API keys or raw provider error payloads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AiProviderError {
    NotConfigured,
    BadRequest,
    UnsupportedModel,
    Unauthorized,
    PaymentRequired,
    RateLimited,
    Unavailable,
    Timeout,
    EmptyResponse,
    InvalidResponse,
}

impl AiProviderError {
    pub fn message(&self) -> &'static str {
        match self {
            AiProviderError::NotConfigured => {
                "AI Not Configured. Set AI_PROVIDER, AI_API_KEY, AI_API_BASE_URL, and AI_MODEL in apps/backend/.env, then restart the server."
            }
            AiProviderError::BadRequest => {
                "The AI request could not be processed. Please try again with shorter text."
            }
            AiProviderError::UnsupportedModel => {
                "The configured AI_MODEL is not supported or unavailable on this provider. Check your provider's active model list and update AI_MODEL in apps/backend/.env."
            }
            AiProviderError::Unauthorized => {
                "The configured AI_API_KEY was rejected by the AI provider. Check your key in apps/backend/.env."
            }
            AiProviderError::PaymentRequired => {
                "The AI provider requires billing or credits (HTTP 402). Add credits or switch to a free-tier provider such as Groq."
            }
            AiProviderError::RateLimited => {
                "The AI provider is rate-limiting requests right now. Please wait a moment and try again."
            }
            AiProviderError::Unavailable => {
                "The AI provider is temporarily unavailable. Please try again later."
            }
            AiProviderError::Timeout => {
                "The AI request timed out. Please try again in a moment."
            }
            AiProviderError::EmptyResponse => {
                "The AI provider returned an empty response. Please try again."
            }
            AiProviderError::InvalidResponse => {
                "The AI provider returned an unreadable response. Please try again."
            }
        }
    }

    pub fn http_status(&self) -> StatusCode {
        match self {
            AiProviderError::NotConfigured => StatusCode::SERVICE_UNAVAILABLE,
            AiProviderError::BadRequest => StatusCode::BAD_GATEWAY,
            AiProviderError::UnsupportedModel => StatusCode::BAD_GATEWAY,
            AiProviderError::Unauthorized => StatusCode::BAD_GATEWAY,
            AiProviderError::PaymentRequired => StatusCode::BAD_GATEWAY,
            AiProviderError::RateLimited => StatusCode::TOO_MANY_REQUESTS,
            AiProviderError::Unavailable => StatusCode::SERVICE_UNAVAILABLE,
            AiProviderError::Timeout => StatusCode::GATEWAY_TIMEOUT,
            AiProviderError::EmptyResponse => StatusCode::BAD_GATEWAY,
            AiProviderError::InvalidResponse => StatusCode::BAD_GATEWAY,
        }
    }
}

/// Executes an OpenAI-compatible POST /chat/completions request (Groq, OpenAI, HF Router, Ollama).
/// Retries once on temporary network/500/502/503/504 errors.
/// Never logs API keys, raw provider responses, or resume text.
pub async fn call_chat_completion(
    http: &reqwest::Client,
    config: &AiConfig,
    system_prompt: &str,
    user_prompt: &str,
    temperature: f32,
    max_tokens: u32,
) -> Result<ChatCompletionResult, AiProviderError> {
    if !config.configured() {
        return Err(AiProviderError::NotConfigured);
    }

    let endpoint = format!("{}/chat/completions", config.base_url.trim_end_matches('/'));
    let payload = json!({
        "model": config.model,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "messages": [
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": user_prompt }
        ]
    });

    let mut last_err = AiProviderError::Unavailable;

    for attempt in 0..2 {
        let req = http
            .post(&endpoint)
            .timeout(Duration::from_secs(config.timeout_secs))
            .bearer_auth(&config.api_key)
            .json(&payload);

        match req.send().await {
            Ok(response) => {
                let status = response.status();

                if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
                    return Err(AiProviderError::RateLimited);
                }
                if status == reqwest::StatusCode::UNAUTHORIZED
                    || status == reqwest::StatusCode::FORBIDDEN
                {
                    return Err(AiProviderError::Unauthorized);
                }
                if status == reqwest::StatusCode::PAYMENT_REQUIRED {
                    return Err(AiProviderError::PaymentRequired);
                }
                if status == reqwest::StatusCode::NOT_FOUND {
                    return Err(AiProviderError::UnsupportedModel);
                }
                if status == reqwest::StatusCode::BAD_REQUEST {
                    // Inspect body internally only to classify model-not-found vs generic 400.
                    // Never expose the raw provider error payload to students.
                    let raw = response.text().await.unwrap_or_default().to_lowercase();
                    if raw.contains("model")
                        && (raw.contains("not found")
                            || raw.contains("does not exist")
                            || raw.contains("decommission")
                            || raw.contains("unsupported")
                            || raw.contains("invalid"))
                    {
                        return Err(AiProviderError::UnsupportedModel);
                    }
                    return Err(AiProviderError::BadRequest);
                }
                if matches!(
                    status,
                    reqwest::StatusCode::INTERNAL_SERVER_ERROR
                        | reqwest::StatusCode::BAD_GATEWAY
                        | reqwest::StatusCode::SERVICE_UNAVAILABLE
                        | reqwest::StatusCode::GATEWAY_TIMEOUT
                ) {
                    last_err = AiProviderError::Unavailable;
                    if attempt == 0 {
                        tokio::time::sleep(Duration::from_millis(500)).await;
                        continue;
                    }
                    return Err(last_err);
                }
                if !status.is_success() {
                    return Err(AiProviderError::InvalidResponse);
                }

                let body: Value = response
                    .json()
                    .await
                    .map_err(|_| AiProviderError::InvalidResponse)?;

                let tokens_used = body
                    .pointer("/usage/total_tokens")
                    .and_then(Value::as_i64)
                    .map(|n| n.clamp(0, i32::MAX as i64) as i32);

                let content = body
                    .pointer("/choices/0/message/content")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .ok_or(AiProviderError::EmptyResponse)?
                    .to_string();

                return Ok(ChatCompletionResult {
                    content,
                    tokens_used,
                });
            }
            Err(err) => {
                if err.is_timeout() {
                    last_err = AiProviderError::Timeout;
                    if attempt == 0 {
                        continue;
                    }
                    return Err(AiProviderError::Timeout);
                }
                last_err = AiProviderError::Unavailable;
                if attempt == 0 {
                    tokio::time::sleep(Duration::from_millis(400)).await;
                    continue;
                }
            }
        }
    }

    Err(last_err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        routing::post,
        Json, Router,
    };
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    };

    async fn spawn_mock_provider(app: Router) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        format!("http://{addr}/v1")
    }

    fn mock_config(base_url: String) -> AiConfig {
        AiConfig {
            provider: AiProvider::Groq,
            api_key: "test-key-never-leaked".to_string(),
            base_url,
            model: "mock-model".to_string(),
            rate_limit_per_hour: 10,
            timeout_secs: 5,
        }
    }

    #[test]
    fn provider_detection_and_embedding_independence() {
        assert_eq!(
            AiProvider::from_env("groq", ""),
            AiProvider::Groq
        );
        assert_eq!(
            AiProvider::from_env("", "https://api.groq.com/openai/v1"),
            AiProvider::Groq
        );
        assert_eq!(
            AiProvider::from_env("", "https://router.huggingface.co/v1"),
            AiProvider::HuggingFace
        );
        assert_eq!(
            AiProvider::from_env("ollama", ""),
            AiProvider::Ollama
        );

        let emb_empty = EmbeddingConfig {
            provider: String::new(),
            api_key: String::new(),
            base_url: String::new(),
            model: String::new(),
            dimensions: None,
            timeout_secs: 5,
        };
        assert!(!emb_empty.configured());
    }

    #[tokio::test]
    async fn mock_success_parses_content_and_tokens() {
        let app = Router::new().route(
            "/v1/chat/completions",
            post(|| async {
                Json(json!({
                    "choices": [{
                        "message": {
                            "content": "{\"items\":[{\"before\":\"a\",\"after\":\"b\",\"explanation\":\"c\"}]}"
                        }
                    }],
                    "usage": { "total_tokens": 123 }
                }))
            }),
        );
        let base = spawn_mock_provider(app).await;
        let client = reqwest::Client::new();
        let res = call_chat_completion(&client, &mock_config(base), "sys", "usr", 0.2, 512)
            .await
            .expect("should succeed");
        assert_eq!(res.tokens_used, Some(123));
        assert!(res.content.contains("\"items\""));
    }

    #[tokio::test]
    async fn mock_handles_401_400_unsupported_model_402_429_500_503_and_empty() {
        let client = reqwest::Client::new();

        // 401
        let base_401 = spawn_mock_provider(Router::new().route(
            "/v1/chat/completions",
            post(|| async { (StatusCode::UNAUTHORIZED, "secret provider detail") }),
        ))
        .await;
        let err = call_chat_completion(&client, &mock_config(base_401), "s", "u", 0.2, 100)
            .await
            .unwrap_err();
        assert_eq!(err, AiProviderError::Unauthorized);
        assert!(!err.message().contains("secret provider detail"));

        // 400 unsupported model
        let base_model = spawn_mock_provider(Router::new().route(
            "/v1/chat/completions",
            post(|| async {
                (
                    StatusCode::BAD_REQUEST,
                    Json(json!({"error":{"message":"The model foo has been decommissioned"}})),
                )
            }),
        ))
        .await;
        assert_eq!(
            call_chat_completion(&client, &mock_config(base_model), "s", "u", 0.2, 100)
                .await
                .unwrap_err(),
            AiProviderError::UnsupportedModel
        );

        // 400 generic bad request
        let base_400 = spawn_mock_provider(Router::new().route(
            "/v1/chat/completions",
            post(|| async { (StatusCode::BAD_REQUEST, "malformed payload") }),
        ))
        .await;
        assert_eq!(
            call_chat_completion(&client, &mock_config(base_400), "s", "u", 0.2, 100)
                .await
                .unwrap_err(),
            AiProviderError::BadRequest
        );

        // 402
        let base_402 = spawn_mock_provider(Router::new().route(
            "/v1/chat/completions",
            post(|| async { (StatusCode::PAYMENT_REQUIRED, "billing required") }),
        ))
        .await;
        assert_eq!(
            call_chat_completion(&client, &mock_config(base_402), "s", "u", 0.2, 100)
                .await
                .unwrap_err(),
            AiProviderError::PaymentRequired
        );

        // 429
        let base_429 = spawn_mock_provider(Router::new().route(
            "/v1/chat/completions",
            post(|| async { (StatusCode::TOO_MANY_REQUESTS, "rate limited") }),
        ))
        .await;
        let err_429 = call_chat_completion(&client, &mock_config(base_429), "s", "u", 0.2, 100)
            .await
            .unwrap_err();
        assert_eq!(err_429, AiProviderError::RateLimited);
        assert_eq!(err_429.http_status(), StatusCode::TOO_MANY_REQUESTS);

        // 500 -> retries once and returns Unavailable
        let attempts_500 = Arc::new(AtomicUsize::new(0));
        let counter = attempts_500.clone();
        let base_500 = spawn_mock_provider(Router::new().route(
            "/v1/chat/completions",
            post(move || {
                let c = counter.clone();
                async move {
                    c.fetch_add(1, Ordering::SeqCst);
                    (StatusCode::INTERNAL_SERVER_ERROR, "boom")
                }
            }),
        ))
        .await;
        assert_eq!(
            call_chat_completion(&client, &mock_config(base_500), "s", "u", 0.2, 100)
                .await
                .unwrap_err(),
            AiProviderError::Unavailable
        );
        assert_eq!(attempts_500.load(Ordering::SeqCst), 2);

        // 503
        let base_503 = spawn_mock_provider(Router::new().route(
            "/v1/chat/completions",
            post(|| async { (StatusCode::SERVICE_UNAVAILABLE, "down") }),
        ))
        .await;
        assert_eq!(
            call_chat_completion(&client, &mock_config(base_503), "s", "u", 0.2, 100)
                .await
                .unwrap_err(),
            AiProviderError::Unavailable
        );

        // Empty content
        let base_empty = spawn_mock_provider(Router::new().route(
            "/v1/chat/completions",
            post(|| async { Json(json!({ "choices": [{ "message": { "content": "   " } }] })) }),
        ))
        .await;
        assert_eq!(
            call_chat_completion(&client, &mock_config(base_empty), "s", "u", 0.2, 100)
                .await
                .unwrap_err(),
            AiProviderError::EmptyResponse
        );
    }

    #[tokio::test]
    async fn mock_handles_timeout() {
        let app = Router::new().route(
            "/v1/chat/completions",
            post(|| async {
                tokio::time::sleep(Duration::from_secs(3)).await;
                Json(json!({ "choices": [{ "message": { "content": "late" } }] }))
            }),
        );
        let base = spawn_mock_provider(app).await;
        let mut cfg = mock_config(base);
        cfg.timeout_secs = 1;
        let client = reqwest::Client::new();
        assert_eq!(
            call_chat_completion(&client, &cfg, "s", "u", 0.2, 100)
                .await
                .unwrap_err(),
            AiProviderError::Timeout
        );
    }

    /// Manual live Groq connectivity check. Run explicitly with:
    ///   cargo test manual_groq_live_connection_test -- --ignored --nocapture
    #[tokio::test]
    #[ignore]
    async fn manual_groq_live_connection_test() {
        if dotenvy::dotenv().is_err() {
            let _ = dotenvy::from_filename("apps/backend/.env");
        }
        let cfg = AiConfig::from_env();
        assert!(cfg.configured(), "AI_API_KEY, AI_API_BASE_URL, and AI_MODEL must be set");
        let client = reqwest::Client::new();
        let res = call_chat_completion(
            &client,
            &cfg,
            "Return strictly JSON: {\"items\":[{\"before\":\"a\",\"after\":\"b\",\"explanation\":\"c\"}]}",
            "Improve: built a website using React",
            0.2,
            512,
        )
        .await
        .expect("live provider call should succeed");
        assert!(!res.content.is_empty());
        println!(
            "Live provider check OK: provider={}, model={}, tokens={:?}",
            cfg.provider.as_str(),
            cfg.model,
            res.tokens_used
        );
    }
}
