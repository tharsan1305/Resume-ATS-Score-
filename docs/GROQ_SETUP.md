# Groq Setup Guide (Current Primary AI Provider)

The ATS Resume Checker uses **Groq** (`https://api.groq.com/openai/v1/chat/completions`) for fast, free-tier AI Resume Coach suggestions while keeping deterministic ATS scoring completely independent.

> **Security:** Never paste real API keys into source code, documentation, screenshots, or GitHub. Put them only in gitignored `apps/backend/.env`.

## 1. Create a Groq API Key
1. Sign in at `https://console.groq.com`.
2. Open **API Keys** and create a new key.

## 2. Check Currently Supported Models
Always verify active model IDs from Groq directly (models change over time):

```powershell
$headers = @{ Authorization = "Bearer YOUR_GROQ_API_KEY" }
(Invoke-RestMethod -Uri "https://api.groq.com/openai/v1/models" -Headers $headers).data |
  Select-Object -ExpandProperty id | Sort-Object
```

## 3. Configure `apps/backend/.env`
Add these lines to `ats-checker/apps/backend/.env`:

```env
AI_PROVIDER=groq
AI_API_KEY=your_groq_api_key_here
AI_API_BASE_URL=https://api.groq.com/openai/v1
AI_MODEL=your_verified_active_model_id
AI_RATE_LIMIT_PER_HOUR=10
AI_TIMEOUT_SECS=30
```

*(As of 2026-12-24, `openai/gpt-oss-20b` was verified active and returning valid JSON against `/chat/completions`. Always re-check `/v1/models` if you encounter an unsupported-model error.)*

## 4. Verify Connection
### Automated mocked tests (no API calls / no cost):
```powershell
cd "d:\ATS -Resume\ats-checker\backend"
cargo test
```

### Manual live Groq integration tests (uses 1 tiny API call each):
```powershell
cd "d:\ATS -Resume\ats-checker\backend"
cargo test manual_groq_live_connection_test -- --ignored --nocapture
cargo test manual_groq_service_connection_test -- --ignored --nocapture
```

You can also click **Test AI Connection** inside **`/coach`** (calls authenticated `POST /api/ai/test-connection`).

## 5. Run the App
```powershell
cd "d:\ATS -Resume\ats-checker\backend"
cargo run
```

Open `http://127.0.0.1:3000`, log in, and visit **`/coach`** (or check the opt-in auto-run AI checkbox on **`/check`**).

## 6. Note on Embeddings / RAG
Groq chat completions do **not** provide text embeddings. If RAG is added later, configure the separate `EMBEDDING_*` variables documented in [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md).
