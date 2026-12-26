# API Documentation — ATS Resume Checker

All protected endpoints require a valid Supabase Auth access token:

```http
Authorization: Bearer <supabase_access_token>
```

Every query derives `user_id` strictly from the verified JWT — never from the request body. Secrets, tokens, and resume contents are never logged.

---

## Health & Configuration (Public)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Returns plain-text `ok` when the backend is running. |
| `GET` | `/api/config` | Returns public Supabase URL and publishable key only. |

## Authentication & Role Checks

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/me` | Student/Admin | Returns verified `{ id, email, role }`. |
| `GET` | `/api/admin/ping` | Admin only | Returns `403` for non-admin accounts. |

## Student Profile

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/profile` | Returns the authenticated student's profile. |
| `PUT` | `/api/profile` | Validates and updates the student's profile (`email` stays read-only from Auth). |

## Resumes & Extraction

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/resumes/upload` *(alias: `POST /api/resumes`)* | Multipart PDF/DOCX upload (≤ 2 MB). Validates signature, MIME, and DOCX structure; extracts text & quality warnings; optionally archives to private `student-resumes` bucket. |
| `GET` | `/api/resumes` | Lists the student's saved resumes (with `extraction_status`, `linked_analyses_count`). |
| `GET` | `/api/resumes/{id}` | Returns metadata for one owned resume. |
| `GET` | `/api/resumes/{id}/text` | Returns extracted plain text for one owned resume. |
| `POST` | `/api/resumes/{id}/reprocess` | Re-downloads raw file from private Storage and re-runs text extraction. Returns `422` if no raw file is archived. |
| `DELETE` | `/api/resumes/{id}` | Returns `409 Conflict` if analyses are linked unless `?delete_analyses=true` is passed. |

## Job Descriptions

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/jobs` | Lists saved job descriptions. |
| `POST` | `/api/jobs` | Saves a job title and description (max 50,000 chars). |

## Deterministic ATS Scoring & Analyses

Scoring is strictly deterministic (`Keywords 50`, `Experience & Projects 25`, `Required Sections 15`, `Wording & Formatting 10`). Groq never calculates or overwrites the score.

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/score` | Scores `{ resume_text, job_description }` without saving. |
| `POST` | `/api/analyses` | Saves resume, job, and deterministic ATS analysis in one transaction. Supports optional `{ run_ai: true, ai_consent: true }` to attach Groq tailoring suggestions (fail-safe: score still saves if AI fails). |
| `GET` | `/api/analyses` | Lists past checks with latest score and best score. |
| `GET` | `/api/analyses/{id}` | Returns full analysis detail + previous check comparison. |
| `DELETE` | `/api/analyses/{id}` | Deletes analysis, linked resume, job description, and Storage object (if present). |

## Dashboard

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/dashboard/stats` | Latest, best, average score, and total check count. |
| `GET` | `/api/dashboard/progress` | Chronological score history (up to 20 checks). |
| `GET` | `/api/dashboard/fixes` | Missing sections, top missing keywords, and suggestions from the latest check. |

## AI Resume Coach (Groq / OpenAI-Compatible)

All AI endpoints require JWT authentication, enforce per-student hourly rate limits (`public.ai_usage`), treat resume/job text as untrusted XML-wrapped data, and never overwrite the original resume.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/ai/status` *(alias: `/api/ai/config-status`)* | Returns `{ configured, provider, model, base_url_configured, embeddings_configured, limit_per_hour, remaining_calls, tokens_used_last_hour }`. |
| `POST` | `/api/ai/test-connection` | Verifies active model against `GET /models` (Groq/HF) and executes a real minimal `/chat/completions` check. Returns `{ ok, provider, model, model_verified, latency_ms, tokens_used, message }` or a safe error. |
| `POST` | `/api/ai/improve-summary` | Requires `{ analysis_id, consent: true }`. Generates Before/After summary suggestions. |
| `POST` | `/api/ai/improve-project` *(alias: `/api/ai/rewrite-projects`)* | Generates project description improvements without inventing metrics. |
| `POST` | `/api/ai/fix-grammar` | Fixes grammar, spelling, repetition, and weak wording. |
| `POST` | `/api/ai/tailor-resume` | Tailors existing resume content to the target job without claiming missing skills. |
| `POST` | `/api/ai/analyze-missing-keywords` | Explains missing keywords, relevance, and whether related evidence exists. |
| `POST` | `/api/ai/improvement-roadmap` | Builds a prioritized 5-step improvement roadmap from the ATS report. |
| `GET` | `/api/ai/history` | Lists the student's AI improvement history (optional `?analysis_id=...`). |
| `POST` | `/api/ai/accept-suggestion` | Updates `{ id, status }` (`pending`, `accepted`, or `rejected`). Never overwrites original resume. |
| `DELETE` | `/api/ai/history/{id}` | Deletes one AI history item owned by the student. |

## Unknown API Routes

Any unknown `/api/*` route returns HTTP `404` JSON: `{ "error": "API route not found." }`.
