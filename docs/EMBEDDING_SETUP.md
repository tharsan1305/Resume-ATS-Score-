# Embedding Provider Setup Guide (Stage 2)

Groq chat completion (`openai/gpt-oss-20b`) does **not** provide text embeddings. Configure a separate embedding provider in `apps/backend/.env` before moving to Stage 3 (`pgvector` vector column sizing).

> **Security:** Never commit real API keys or paste them into docs, screenshots, or chat.

## Supported Providers (`apps/backend/src/services/embedding_service.rs`)

| `EMBEDDING_PROVIDER` | Endpoint Shape | Notes |
|---|---|---|
| `gemini` | `{base}/models/{model}:batchEmbedContents` | Default base: `https://generativelanguage.googleapis.com/v1beta`. Free tier available via Google AI Studio. |
| `openai` | `{base}/embeddings` | Default base: `https://api.openai.com/v1`. Supports `dimensions` parameter. |
| `openai-compatible` | `{base}/embeddings` | Any OpenAI-compatible embeddings API (Voyage, Together, custom server). |
| `ollama` | `{base}/embeddings` | Local/offline (default base: `http://127.0.0.1:11434/v1`, e.g. `nomic-embed-text`). |
| `huggingface` | `{base}/{model}` | Requires HF Inference credits / verified billing (otherwise returns `HTTP 402`). |

## Configuration in `apps/backend/.env`

```env
EMBEDDING_PROVIDER=gemini
EMBEDDING_API_KEY=your_embedding_api_key_here
EMBEDDING_BASE_URL=https://generativelanguage.googleapis.com/v1beta
EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIMENSIONS=768
EMBEDDING_TIMEOUT_SECS=30
```

*(As of 2026-12-26, `gemini-embedding-001` was verified live against Google Gemini `batchEmbedContents` returning `768`-dimensional vectors. Do not mix vectors from different models or dimensions.)*

## Verify Embedding Configuration

### 1. Automated mocked tests (no API key / no cost):
```powershell
cd "d:\ATS -Resume\ats-checker\backend"
cargo test embedding_service
```

### 2. Live embedding connection test (once `EMBEDDING_*` is set in `apps/backend/.env`):
```powershell
cd "d:\ATS -Resume\ats-checker\backend"
cargo test manual_embedding_live_connection_test -- --ignored --nocapture
```

### 3. Admin HTTP endpoints (requires `AdminUser` JWT — returns `403` for students):
- `GET /api/admin/rag/status`
- `POST /api/admin/embedding/test-connection`

## Current Status
Configured with **Google Gemini (`gemini-embedding-001`, `768` dimensions)** in gitignored `apps/backend/.env` — ready for Stage 3 (`pgvector` `vector(768)` migration).
