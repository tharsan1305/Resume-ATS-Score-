# AI Architecture — ATS Resume Checker

This document explains how AI features are separated from the deterministic ATS scoring engine, how providers are swapped safely via environment variables, and where future RAG/embeddings fit in.

## 1. High-Level Separation

```
React Frontend (/check, /result/:id, /coach, /prompts)
        │  Bearer Supabase JWT
        ▼
Axum Routes (apps/backend/src/routes.rs)
   ├── Deterministic Scoring (scoring.rs + scoring_taxonomy.rs)  ← ZERO LLM dependency
   └── AI Resume Coach (apps/backend/src/ai.rs)                       ← prompts, XML safety, JSON validation, metric guard
            │
            ▼
       AI Service Layer (apps/backend/src/services/groq_service.rs)  ← /models verification & real connection test
            │
            ▼
       AI Provider Layer (apps/backend/src/ai_provider.rs)            ← HTTP, retries, timeouts, safe error mapping
            │  POST {AI_API_BASE_URL}/chat/completions
            ▼
       Active Provider (default: Groq)
```

- **Deterministic ATS scoring** (`50 / 25 / 15 / 10`) is 100% independent of any AI provider. It always runs cleanly even if AI is unconfigured, rate-limited, or down.
- **AI suggestions never overwrite the original resume.** Students must explicitly copy or accept suggestions into a separate draft.
- **Untrusted-data defense:** All resume text, job descriptions, and ATS context are wrapped in `<resume_data>`, `<job_description_data>`, and `<ats_context>` XML tags with strict prompt-injection rules.

## 2. Provider Configuration (`apps/backend/src/ai_provider.rs`)

All values come strictly from `apps/backend/.env` (no hardcoded keys or model IDs):

| Variable | Purpose | Example |
|---|---|---|
| `AI_PROVIDER` | Selects provider label (`groq`, `openai`, `huggingface`, `ollama`, `openai-compatible`) | `groq` |
| `AI_API_KEY` | Bearer secret key (server-only, never exposed to React) | *(set in `apps/backend/.env`)* |
| `AI_API_BASE_URL` | OpenAI-compatible base URL | `https://api.groq.com/openai/v1` |
| `AI_MODEL` | Active model ID verified via provider's `/models` endpoint | *(verified from `/v1/models`)* |
| `AI_RATE_LIMIT_PER_HOUR` | Per-student hourly limit enforced via `public.ai_usage` | `10` |
| `AI_TIMEOUT_SECS` | Per-request timeout (5–120 s, default `30`) | `30` |

Legacy fallbacks (`HF_TOKEN`, `HF_BASE_URL`, `HF_MODEL`) remain supported for backwards compatibility only.

## 3. Six AI Resume Coach Operations

All six operations call `ai_provider::call_chat_completion` and preserve existing frontend contracts:

1. **Improve Summary** — `POST /api/ai/improve-summary`
2. **Improve Project** — `POST /api/ai/improve-project` *(alias: `/api/ai/rewrite-projects`)*
3. **Fix Grammar** — `POST /api/ai/fix-grammar`
4. **Tailor Resume** — `POST /api/ai/tailor-resume` *(also available as opt-in auto-check on `POST /api/analyses`)*
5. **Explain Missing Keywords** — `POST /api/ai/analyze-missing-keywords`
6. **Generate Improvement Roadmap** — `POST /api/ai/improvement-roadmap`

Status endpoint (`GET /api/ai/status` and `/api/ai/config-status`) returns `configured`, `provider`, `model`, `base_url_configured`, `embeddings_configured`, `limit_per_hour`, `remaining_calls`, and `tokens_used_last_hour` (never any secret).

## 4. Safe Error Handling

`AiProviderError` maps provider responses to student-safe messages and appropriate HTTP status codes without leaking API keys or raw provider bodies:

- Missing config → `503 Service Unavailable` (`NotConfigured`)
- Invalid / rejected key (`401` / `403`) → `502 Bad Gateway` (`Unauthorized`)
- Billing / credits required (`402`) → `502 Bad Gateway` (`PaymentRequired`)
- Decommissioned / unsupported model (`404`, or `400` mentioning model/decommission/unsupported) → `502 Bad Gateway` (`UnsupportedModel`)
- Generic bad request (`400`) → `502 Bad Gateway` (`BadRequest`)
- Rate limited (`429`) → `429 Too Many Requests` (`RateLimited`)
- Provider down (`500` / `502` / `503` / `504`) → retries once, then `503 Service Unavailable` (`Unavailable`)
- Timeout → retries once, then `504 Gateway Timeout` (`Timeout`)
- Empty or invalid JSON response → `502 Bad Gateway` (`EmptyResponse` / `InvalidResponse`)

## 5. RAG & Embeddings Readiness

- **Current status:** **Not implemented.** There are no embedding generators, vector columns, or `pgvector` indexes in the codebase or database yet.
- `EmbeddingConfig` (`EMBEDDING_PROVIDER`, `EMBEDDING_API_KEY`, `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL`) is wired into `AppState` completely independent of the chat provider (`AiConfig`), so future RAG can be added without modifying Groq chat integration.
- Groq chat completion does **not** automatically supply embeddings — a separate embedding provider (or local embedding model) must be configured when RAG is built.
