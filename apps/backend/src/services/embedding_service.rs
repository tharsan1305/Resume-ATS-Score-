use axum::http::StatusCode;
use serde::Serialize;
use serde_json::{json, Value};
use std::time::{Duration, Instant};

use crate::ai_provider::EmbeddingConfig;

#[derive(Debug, Clone)]
pub struct EmbeddingBatchResult {
    pub vectors: Vec<Vec<f32>>,
    pub dimensions: usize,
    pub model: String,
    pub provider: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct EmbeddingConnectionTestResult {
    pub ok: bool,
    pub provider: String,
    pub model: String,
    pub detected_dimensions: usize,
    pub expected_dimensions: Option<usize>,
    pub latency_ms: u64,
    pub message: &'static str,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EmbeddingError {
    NotConfigured,
    UnsupportedProvider,
    EmptyInput,
    Unauthorized,
    PaymentRequired,
    RateLimited,
    UnsupportedModel,
    Unavailable,
    Timeout,
    DimensionMismatch { expected: usize, actual: usize },
    InvalidResponse,
}

impl EmbeddingError {
    pub fn message(&self) -> &'static str {
        match self {
            EmbeddingError::NotConfigured => {
                "Embedding provider is not configured. Set EMBEDDING_PROVIDER, EMBEDDING_API_KEY, EMBEDDING_BASE_URL (if needed), EMBEDDING_MODEL, and EMBEDDING_DIMENSIONS in apps/backend/.env."
            }
            EmbeddingError::UnsupportedProvider => {
                "Unsupported EMBEDDING_PROVIDER. Use 'openai', 'openai-compatible', 'gemini', 'ollama', or 'huggingface'."
            }
            EmbeddingError::EmptyInput => "Cannot generate embeddings for empty text.",
            EmbeddingError::Unauthorized => {
                "The configured EMBEDDING_API_KEY was rejected by the embedding provider."
            }
            EmbeddingError::PaymentRequired => {
                "The embedding provider requires billing or credits (HTTP 402)."
            }
            EmbeddingError::RateLimited => {
                "The embedding provider is rate-limiting requests right now. Please try again later."
            }
            EmbeddingError::UnsupportedModel => {
                "The configured EMBEDDING_MODEL was not found or is unsupported by the embedding provider."
            }
            EmbeddingError::Unavailable => {
                "The embedding provider is temporarily unavailable. Please try again later."
            }
            EmbeddingError::Timeout => "The embedding request timed out. Please try again.",
            EmbeddingError::DimensionMismatch { .. } => {
                "Embedding vector dimension mismatch. Verify EMBEDDING_DIMENSIONS matches the selected model so incompatible vectors are never mixed."
            }
            EmbeddingError::InvalidResponse => {
                "The embedding provider returned an unreadable or incomplete vector response."
            }
        }
    }

    pub fn http_status(&self) -> StatusCode {
        match self {
            EmbeddingError::NotConfigured => StatusCode::SERVICE_UNAVAILABLE,
            EmbeddingError::UnsupportedProvider | EmbeddingError::EmptyInput => {
                StatusCode::BAD_REQUEST
            }
            EmbeddingError::Unauthorized
            | EmbeddingError::PaymentRequired
            | EmbeddingError::UnsupportedModel
            | EmbeddingError::DimensionMismatch { .. }
            | EmbeddingError::InvalidResponse => StatusCode::BAD_GATEWAY,
            EmbeddingError::RateLimited => StatusCode::TOO_MANY_REQUESTS,
            EmbeddingError::Unavailable => StatusCode::SERVICE_UNAVAILABLE,
            EmbeddingError::Timeout => StatusCode::GATEWAY_TIMEOUT,
        }
    }
}

/// Generates embeddings for a batch of non-empty texts using the configured provider.
/// Never invents fake embeddings and never mixes incompatible vector dimensions.
pub async fn embed_texts(
    http: &reqwest::Client,
    config: &EmbeddingConfig,
    texts: &[String],
) -> Result<EmbeddingBatchResult, EmbeddingError> {
    if !config.configured() {
        return Err(EmbeddingError::NotConfigured);
    }
    if texts.is_empty() || texts.iter().any(|t| t.trim().is_empty()) {
        return Err(EmbeddingError::EmptyInput);
    }

    let raw_vectors = match config.provider.as_str() {
        "openai" | "openai-compatible" | "ollama" | "voyage" => {
            call_openai_compatible_embeddings(http, config, texts).await?
        }
        "gemini" => call_gemini_embeddings(http, config, texts).await?,
        "huggingface" | "hf" => call_huggingface_embeddings(http, config, texts).await?,
        _ => return Err(EmbeddingError::UnsupportedProvider),
    };

    if raw_vectors.len() != texts.len() {
        return Err(EmbeddingError::InvalidResponse);
    }

    let first_dim = raw_vectors
        .first()
        .map(|v| v.len())
        .filter(|&d| d > 0)
        .ok_or(EmbeddingError::InvalidResponse)?;

    for vec in &raw_vectors {
        if vec.len() != first_dim {
            return Err(EmbeddingError::DimensionMismatch {
                expected: first_dim,
                actual: vec.len(),
            });
        }
        if vec.iter().any(|x| !x.is_finite()) {
            return Err(EmbeddingError::InvalidResponse);
        }
    }

    if let Some(expected) = config.dimensions {
        if first_dim != expected {
            return Err(EmbeddingError::DimensionMismatch {
                expected,
                actual: first_dim,
            });
        }
    }

    Ok(EmbeddingBatchResult {
        vectors: raw_vectors,
        dimensions: first_dim,
        model: config.model.clone(),
        provider: config.provider.clone(),
    })
}

/// Convenience helper for generating a single query embedding.
#[allow(dead_code)]
pub async fn embed_query(
    http: &reqwest::Client,
    config: &EmbeddingConfig,
    query: &str,
) -> Result<Vec<f32>, EmbeddingError> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Err(EmbeddingError::EmptyInput);
    }
    let batch = embed_texts(http, config, &[trimmed.to_string()]).await?;
    batch
        .vectors
        .into_iter()
        .next()
        .ok_or(EmbeddingError::InvalidResponse)
}

/// Performs a real minimal embedding call to verify credentials, model availability, and dimensions.
pub async fn test_embedding_connection(
    http: &reqwest::Client,
    config: &EmbeddingConfig,
) -> Result<EmbeddingConnectionTestResult, EmbeddingError> {
    let started = Instant::now();
    let sample = vec!["ATS resume checker embedding connectivity test".to_string()];
    let batch = embed_texts(http, config, &sample).await?;
    let latency_ms = started.elapsed().as_millis() as u64;

    Ok(EmbeddingConnectionTestResult {
        ok: batch.dimensions > 0,
        provider: batch.provider,
        model: batch.model,
        detected_dimensions: batch.dimensions,
        expected_dimensions: config.dimensions,
        latency_ms,
        message: "Live embedding connection verified successfully.",
    })
}

async fn send_json_with_retry(
    http: &reqwest::Client,
    url: &str,
    bearer_key: Option<&str>,
    api_key_header: Option<(&str, &str)>,
    payload: &Value,
    timeout_secs: u64,
) -> Result<Value, EmbeddingError> {
    let mut last_err = EmbeddingError::Unavailable;

    for attempt in 0..2 {
        let mut req = http
            .post(url)
            .timeout(Duration::from_secs(timeout_secs))
            .json(payload);
        if let Some(key) = bearer_key {
            req = req.bearer_auth(key);
        }
        if let Some((h, v)) = api_key_header {
            req = req.header(h, v);
        }

        match req.send().await {
            Ok(resp) => {
                let status = resp.status();
                if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
                    return Err(EmbeddingError::RateLimited);
                }
                if status == reqwest::StatusCode::UNAUTHORIZED
                    || status == reqwest::StatusCode::FORBIDDEN
                {
                    return Err(EmbeddingError::Unauthorized);
                }
                if status == reqwest::StatusCode::PAYMENT_REQUIRED {
                    return Err(EmbeddingError::PaymentRequired);
                }
                if status == reqwest::StatusCode::NOT_FOUND {
                    return Err(EmbeddingError::UnsupportedModel);
                }
                if matches!(
                    status,
                    reqwest::StatusCode::INTERNAL_SERVER_ERROR
                        | reqwest::StatusCode::BAD_GATEWAY
                        | reqwest::StatusCode::SERVICE_UNAVAILABLE
                        | reqwest::StatusCode::GATEWAY_TIMEOUT
                ) {
                    last_err = EmbeddingError::Unavailable;
                    if attempt == 0 {
                        tokio::time::sleep(Duration::from_millis(500)).await;
                        continue;
                    }
                    return Err(last_err);
                }
                if !status.is_success() {
                    return Err(EmbeddingError::InvalidResponse);
                }
                return resp.json::<Value>().await.map_err(|_| EmbeddingError::InvalidResponse);
            }
            Err(err) => {
                if err.is_timeout() {
                    last_err = EmbeddingError::Timeout;
                    if attempt == 0 {
                        continue;
                    }
                    return Err(EmbeddingError::Timeout);
                }
                last_err = EmbeddingError::Unavailable;
                if attempt == 0 {
                    tokio::time::sleep(Duration::from_millis(400)).await;
                    continue;
                }
            }
        }
    }

    Err(last_err)
}

async fn call_openai_compatible_embeddings(
    http: &reqwest::Client,
    config: &EmbeddingConfig,
    texts: &[String],
) -> Result<Vec<Vec<f32>>, EmbeddingError> {
    let url = format!("{}/embeddings", config.base_url.trim_end_matches('/'));
    let mut payload = json!({
        "model": config.model,
        "input": texts
    });
    if let Some(dim) = config.dimensions {
        if config.provider == "openai" {
            payload["dimensions"] = json!(dim);
        }
    }

    let body = send_json_with_retry(
        http,
        &url,
        Some(&config.api_key),
        None,
        &payload,
        config.timeout_secs,
    )
    .await?;

    let data = body
        .get("data")
        .and_then(Value::as_array)
        .ok_or(EmbeddingError::InvalidResponse)?;

    let mut vectors = Vec::with_capacity(data.len());
    for item in data {
        let vec = parse_f32_array(
            item.get("embedding")
                .ok_or(EmbeddingError::InvalidResponse)?,
        )?;
        vectors.push(vec);
    }
    Ok(vectors)
}

async fn call_gemini_embeddings(
    http: &reqwest::Client,
    config: &EmbeddingConfig,
    texts: &[String],
) -> Result<Vec<Vec<f32>>, EmbeddingError> {
    let base = config.base_url.trim_end_matches('/');
    let model = config.model.trim_start_matches("models/");
    let url = format!("{base}/models/{model}:batchEmbedContents");

    let requests: Vec<Value> = texts
        .iter()
        .map(|text| {
            let mut req = json!({
                "model": format!("models/{model}"),
                "content": { "parts": [{ "text": text }] }
            });
            if let Some(dim) = config.dimensions {
                req["outputDimensionality"] = json!(dim);
            }
            req
        })
        .collect();

    let payload = json!({ "requests": requests });
    let body = send_json_with_retry(
        http,
        &url,
        None,
        Some(("x-goog-api-key", &config.api_key)),
        &payload,
        config.timeout_secs,
    )
    .await?;

    let embeddings = body
        .get("embeddings")
        .and_then(Value::as_array)
        .ok_or(EmbeddingError::InvalidResponse)?;

    let mut vectors = Vec::with_capacity(embeddings.len());
    for item in embeddings {
        let vec = parse_f32_array(
            item.get("values").ok_or(EmbeddingError::InvalidResponse)?,
        )?;
        vectors.push(vec);
    }
    Ok(vectors)
}

async fn call_huggingface_embeddings(
    http: &reqwest::Client,
    config: &EmbeddingConfig,
    texts: &[String],
) -> Result<Vec<Vec<f32>>, EmbeddingError> {
    let base = config.base_url.trim_end_matches('/');
    let url = format!("{base}/{}", config.model.trim_start_matches('/'));
    let payload = json!({ "inputs": texts });

    let body = send_json_with_retry(
        http,
        &url,
        Some(&config.api_key),
        None,
        &payload,
        config.timeout_secs,
    )
    .await?;

    let arr = body.as_array().ok_or(EmbeddingError::InvalidResponse)?;
    let mut vectors = Vec::with_capacity(arr.len());
    for item in arr {
        vectors.push(parse_f32_array(item)?);
    }
    Ok(vectors)
}

fn parse_f32_array(value: &Value) -> Result<Vec<f32>, EmbeddingError> {
    let arr = value.as_array().ok_or(EmbeddingError::InvalidResponse)?;
    let mut out = Vec::with_capacity(arr.len());
    for num in arr {
        let f = num.as_f64().ok_or(EmbeddingError::InvalidResponse)? as f32;
        out.push(f);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{routing::post, Json, Router};
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    };

    async fn spawn_mock(app: Router) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        format!("http://{addr}")
    }

    fn cfg(provider: &str, base_url: String, dimensions: Option<usize>) -> EmbeddingConfig {
        EmbeddingConfig {
            provider: provider.to_string(),
            api_key: "secret-emb-key".to_string(),
            base_url,
            model: "test-embed-model".to_string(),
            dimensions,
            timeout_secs: 5,
        }
    }

    #[tokio::test]
    async fn mock_openai_compatible_batch_embedding_succeeds() {
        let app = Router::new().route(
            "/embeddings",
            post(|| async {
                Json(json!({
                    "data": [
                        { "embedding": [0.1, 0.2, 0.3] },
                        { "embedding": [0.4, 0.5, 0.6] }
                    ]
                }))
            }),
        );
        let base = spawn_mock(app).await;
        let client = reqwest::Client::new();
        let res = embed_texts(
            &client,
            &cfg("openai-compatible", base, Some(3)),
            &["doc one".to_string(), "doc two".to_string()],
        )
        .await
        .expect("batch embedding should pass");
        assert_eq!(res.dimensions, 3);
        assert_eq!(res.vectors.len(), 2);
    }

    #[tokio::test]
    async fn mock_gemini_batch_embedding_succeeds() {
        let app = Router::new().route(
            "/models/test-embed-model:batchEmbedContents",
            post(|| async {
                Json(json!({
                    "embeddings": [
                        { "values": [0.25, -0.5, 0.75, 0.1] }
                    ]
                }))
            }),
        );
        let base = spawn_mock(app).await;
        let client = reqwest::Client::new();
        let vec = embed_query(&client, &cfg("gemini", base, Some(4)), "backend developer")
            .await
            .expect("gemini embedding should pass");
        assert_eq!(vec.len(), 4);
    }

    #[tokio::test]
    async fn rejects_dimension_mismatch_empty_input_and_unconfigured() {
        let app = Router::new().route(
            "/embeddings",
            post(|| async {
                Json(json!({ "data": [{ "embedding": [0.1, 0.2] }] }))
            }),
        );
        let base = spawn_mock(app).await;
        let client = reqwest::Client::new();

        let err = embed_query(&client, &cfg("openai-compatible", base.clone(), Some(768)), "hello")
            .await
            .unwrap_err();
        assert_eq!(err, EmbeddingError::DimensionMismatch { expected: 768, actual: 2 });

        let empty_err = embed_query(&client, &cfg("openai-compatible", base, None), "   ")
            .await
            .unwrap_err();
        assert_eq!(empty_err, EmbeddingError::EmptyInput);

        let unconf = EmbeddingConfig {
            provider: String::new(),
            api_key: String::new(),
            base_url: String::new(),
            model: String::new(),
            dimensions: None,
            timeout_secs: 5,
        };
        assert_eq!(
            embed_query(&client, &unconf, "hello").await.unwrap_err(),
            EmbeddingError::NotConfigured
        );
    }

    #[tokio::test]
    async fn handles_401_429_and_503_with_retry_safely() {
        let client = reqwest::Client::new();

        let b401 = spawn_mock(Router::new().route(
            "/embeddings",
            post(|| async { (StatusCode::UNAUTHORIZED, "bad secret-emb-key") }),
        ))
        .await;
        let e401 = embed_query(&client, &cfg("openai-compatible", b401, None), "hi")
            .await
            .unwrap_err();
        assert_eq!(e401, EmbeddingError::Unauthorized);
        assert!(!e401.message().contains("secret-emb-key"));

        let b429 = spawn_mock(Router::new().route(
            "/embeddings",
            post(|| async { (StatusCode::TOO_MANY_REQUESTS, "slow down") }),
        ))
        .await;
        assert_eq!(
            embed_query(&client, &cfg("openai-compatible", b429, None), "hi")
                .await
                .unwrap_err(),
            EmbeddingError::RateLimited
        );

        let count = Arc::new(AtomicUsize::new(0));
        let c = count.clone();
        let b503 = spawn_mock(Router::new().route(
            "/embeddings",
            post(move || {
                let c = c.clone();
                async move {
                    c.fetch_add(1, Ordering::SeqCst);
                    (StatusCode::SERVICE_UNAVAILABLE, "outage")
                }
            }),
        ))
        .await;
        assert_eq!(
            embed_query(&client, &cfg("openai-compatible", b503, None), "hi")
                .await
                .unwrap_err(),
            EmbeddingError::Unavailable
        );
        assert_eq!(count.load(Ordering::SeqCst), 2);
    }

    /// Manual live embedding provider check. Run explicitly once EMBEDDING_* vars are set:
    ///   cargo test manual_embedding_live_connection_test -- --ignored --nocapture
    #[tokio::test]
    #[ignore]
    async fn manual_embedding_live_connection_test() {
        if dotenvy::dotenv().is_err() {
            let _ = dotenvy::from_filename("apps/backend/.env");
        }
        let config = EmbeddingConfig::from_env();
        let client = reqwest::Client::new();
        let res = test_embedding_connection(&client, &config)
            .await
            .expect("live embedding test should succeed");
        println!(
            "Embedding live test OK: provider={}, model={}, dim={}, latency_ms={}",
            res.provider, res.model, res.detected_dimensions, res.latency_ms
        );
    }
}
