# ATS Resume Checker — Project Summary (What We Have Built So Far)

> **Source:** Generated from [PROGRESS.md](PROGRESS.md) and the live repository in `d:\ATS -Resume\ats-checker\`.
> **Security note:** No passwords, API keys, tokens, or `DATABASE_URL` values are included in this file.

- **GitHub Repository:** `https://github.com/tharsan1305/Resume-ATS-Score-.git` (branch `main`, latest pushed commit `f6b6d7f`)
- **Target Users:** College students applying for internships and entry-level jobs
- **Current Stage:** Complete **Student Side** built (Admin Dashboard & AWS EC2 deployment are separate future stages)

---

## 1. Tech Stack

| Layer | Technology |
|---|---|
| **Backend** | Rust (`stable-x86_64-pc-windows-gnu`), Axum `0.8` (`multipart`), Tokio, `tower-http` `0.6` (`fs`, `cors`), `reqwest` `0.12` (`rustls-tls`), `serde` / `serde_json`, `sqlx` `0.8`, `pdf-extract` `0.7`, `zip` `2`, `quick-xml` `0.37`, `dotenvy` |
| **Database & Auth** | Supabase Auth, Supabase PostgreSQL with Row Level Security (RLS), optional private Storage bucket (`student-resumes`) |
| **Frontend** | React + Vite (JavaScript), `react-router-dom`, `@supabase/supabase-js`, responsive CSS (indigo `#4F46E5`, teal `#0D9488`, amber `#F59E0B`) |
| **AI Integration** | OpenAI-compatible Chat Completions endpoint via `reqwest` (requires `AI_API_KEY` in `apps/backend/.env` for live calls) |
| **Deployment (Planned)** | AWS EC2 (Ubuntu) + Caddy HTTPS |

---

## 2. Step-by-Step Progress

| # | Feature / Step | Status | Summary |
|---|---|---|---|
| 1 | Login, signup, logout, forgot/reset password & separate pages | **Tested by me** *(login/pages)* / **Built** *(forgot/reset)* | Student auth with Supabase Auth (`Confirm email` OFF, signups ON). Split-screen Login/Signup UI, show-password toggles, grouped student details, and privacy notice. |
| 2 | Database connection, schema & profile | **Built** | Connected via IPv4 Session pooler. Idempotent `database/schema.sql` runs automatically on startup (`db::ensure_schema`). All 7 tables exist live with RLS enabled. `/profile` supports viewing & editing student details. |
| 3 | Deterministic ATS Score API & Accuracy Engine | **Built** | Upgraded explainable engine (`scoring_taxonomy.rs` + `scoring.rs`): 100-point breakdown (keywords `50`, experience & projects `25`, sections `15`, wording & formatting `10`), 13-category JD parser, required vs preferred weighting (`1.0` vs `0.45`), exact/normalized/synonym/contextual matching, evidence snippets, heading-only section detection, student-fair project scoring, and formatting checks. |
| 4 | PDF & DOCX Upload (max 2 MB) & Resume Manager | **Built** | `Upload Resume` vs `Paste Resume Text` mode switcher, drag-and-drop/browse/replace/remove, XHR progress bar, strict magic-byte/MIME/`word/document.xml` validation, EXE & `.doc` blocking, encrypted & scanned PDF detection (no OCR claimed), DOCX tables/bullets/headers/footers/Unicode extraction, quality review preview, and **My Uploaded Resumes** manager (Preview, Use for Check, Reprocess, safe Delete with linked-analysis confirmation). |
| 5 | Student Dashboard | **Built** | Welcome banner, latest score, best score, total checks, SVG score progress chart, Fixes to Do card, Past Checks list with View & Delete modal, Profile summary, skeleton loaders, and toast notifications. |
| 6 | AI Resume Coach & Prompt Library | **Built** *(no live AI key yet)* | `/coach` with resume health overview, consent disclosure, 6 specialized modules (`improve_summary`, `improve_project`, `fix_grammar`, `tailor_resume`, `analyze_missing_keywords`, `improvement_roadmap`), retry & token tracking, unsupported-metric warning detector, XML untrusted-data prompt-injection isolation, word-level Before/After diff editor, Accept/Reject/Regenerate/Copy, Accepted Draft builder, Roadmap checklist, AI History, hourly rate limit, and `/prompts` 4-prompt library. Returns honest `503 AI Not Configured` until `AI_API_KEY` is added. |
| 7 | Admin Dashboard | **Not started** | Stage 1 foundation exists (`user_roles`, `is_admin()`, `AdminUser` `403` guard, `GET /api/admin/ping`, placeholder `/admin`). |
| 8 | AWS EC2 + Caddy HTTPS Deployment | **Not started** | `HOST`, `ALLOWED_ORIGINS` CORS, and SPA fallback serving (`HTTP 200`, unknown `/api/*` → JSON `404`) are ready. |

---

## 3. Frontend Pages & Routes

| Route | Purpose |
|---|---|
| `/` | Landing page (hero, example card, usage, 4 steps, features, team placeholders, footer) |
| `/login` | Student login (split-screen, show password) |
| `/signup` | Student signup (student details + account + privacy notice) |
| `/forgot-password` & `/reset-password` | Password reset flow |
| `/dashboard` | Welcome banner, stats, SVG progress chart, Fixes to Do, past checks, profile summary |
| `/profile` | View and edit student details (email read-only) |
| `/check` | Upload PDF/DOCX or paste text, extraction preview, job input, My Uploaded Resumes manager |
| `/result/:id` | Score ring, breakdown bars, matched/partial/missing skills, evidence table, section details, previous comparison, AI corrections, 4 copyable prompts |
| `/coach` | AI Resume Coach (6 modules, diff editor, roadmap, history) |
| `/prompts` | 4-prompt copy-to-clipboard library |
| `/privacy` | Data collection, storage, AI disclosure, deletion & security explanation |
| `/admin` | Stage 1 placeholder (admin-guarded) |
| `*` | 404 Not Found page |

---

## 4. Backend API Endpoints

- **Health & Config:** `GET /api/health`, `GET /api/config`, `GET /api/me`, `GET /api/admin/ping`
- **Profile:** `GET /api/profile`, `PUT /api/profile`
- **Resumes:** `POST /api/resumes`, `POST /api/resumes/upload`, `GET /api/resumes`, `GET /api/resumes/{id}`, `GET /api/resumes/{id}/text`, `POST /api/resumes/{id}/reprocess`, `DELETE /api/resumes/{id}` (`?delete_analyses=true` when linked analyses exist)
- **Jobs:** `GET /api/jobs`, `POST /api/jobs`
- **Scoring & Analyses:** `POST /api/score`, `POST /api/analyses`, `GET /api/analyses`, `GET /api/analyses/{id}`, `DELETE /api/analyses/{id}`
- **Dashboard:** `GET /api/dashboard/stats`, `GET /api/dashboard/progress`, `GET /api/dashboard/fixes`
- **AI Resume Coach:** `GET /api/ai/status`, `GET /api/ai/config-status`, `POST /api/ai/improve-summary`, `POST /api/ai/improve-project`, `POST /api/ai/rewrite-projects`, `POST /api/ai/fix-grammar`, `POST /api/ai/tailor-resume`, `POST /api/ai/analyze-missing-keywords`, `POST /api/ai/improvement-roadmap`, `GET /api/ai/history`, `POST /api/ai/accept-suggestion`, `DELETE /api/ai/history/{id}`

---

## 5. Database Tables (Supabase PostgreSQL — All with RLS)

1. `public.profiles` — student details (`user_id` unique)
2. `public.user_roles` — `student` / `admin` role (users cannot edit)
3. `public.resumes` — file name, `file_type`, `resume_text`, `storage_path`, `mime_type`, `file_size`, `extraction_status`, `created_at`, `updated_at`
4. `public.job_descriptions` — title & description
5. `public.analyses` — score (`0–100`), JSONB breakdown/details, keywords, missing sections, suggestions, corrections
6. `public.ai_usage` — per-student hourly rate-limit tracking & token counts (no resume text)
7. `public.ai_improvement_history` — AI suggestions with `pending` / `accepted` / `rejected` status

---

## 6. Verification & Test Summary

- **Rust tests (`cargo test -- --nocapture`):** **43 passed, 0 failed, 0 warnings**
  - `db`: 3 profile validation tests
  - `ai`: 5 prompt-safety, JSON parsing, and unsupported-metric tests
  - `scoring`: 19 tests (including 18-case suite + 10-fixture benchmark: Baseline `P=1.000 R=0.500 F1=0.667` → Upgraded `P=1.000 R=1.000 F1=1.000`)
  - `parser`: 13 tests (valid PDF/DOCX, > 2 MB, empty, corrupted, EXE-as-PDF, `.doc`, ZIP-as-DOCX, scanned PDF, encrypted PDF, multi-page PDF, DOCX tables/bullets/headers/Unicode, quality warnings, traversal sanitization)
  - `routes`: 3 tests (`/api/health`, JSON `404`, unauthenticated `401` guards, deterministic DOCX-to-score check)
- **Backend build (`cargo build`):** Passed (0 warnings)
- **Frontend build (`npm run build`):** Passed (`98` modules, `2.21s`, 0 errors)
- **Live smoke test (`PORT=3099`):** Connected to Supabase PostgreSQL, schema verified, auth guards (`401`), `/api/unknown` (`404`), `/check` (`200`)
- **GitHub Push:** Secret scan passed (0 matches across 49 files); merged `origin/main` initial commit and pushed `main` (`f6b6d7f`).

---

## 7. Security Controls Implemented

- Bearer JWT verification on every protected API; `user_id` derived strictly from verified token
- Parameterized SQL queries filtered by `user_id` + RLS enabled on all 7 tables
- Secrets kept only in gitignored `apps/backend/.env` (never in frontend, logs, or GitHub)
- Never logs passwords, tokens, database URLs, or resume text
- Untrusted-data XML delimiters around resume & job text in AI prompts
- Strict PDF/DOCX validation, 2 MB limit, zip-bomb cap, filename sanitization, `{user_id}/{resume_id}/{safe_filename}` storage paths
- Safe plain-text rendering in React (no `dangerouslySetInnerHTML`)

---

## 8. Run Commands

```powershell
# Backend tests & server
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
cd "d:\ATS -Resume\ats-checker\backend"
cargo test -- --nocapture
cargo run

# Frontend build (served by Axum) or dev server
cd "d:\ATS -Resume\ats-checker\frontend"
npm run build
npm run dev
```

---

## 9. Remaining Setup & Next Steps

1. **Optional private Storage (`student-resumes`):** Uncomment and run the bucket + RLS SQL at the bottom of `database/schema.sql`, then set `SUPABASE_SERVICE_ROLE_KEY` in `apps/backend/.env` to archive original files and enable `/api/resumes/{id}/reprocess`.
2. **Optional AI API:** Set `AI_API_KEY` (and `AI_API_BASE_URL` / `AI_MODEL` if using Groq, OpenRouter, or Gemini) in `apps/backend/.env`.
3. **Landing Page Placeholders:** Replace `[Name 1..3]`, `[Role]`, `[Department]`, and `[College]` in `apps/frontend/src/pages/LandingPage.jsx`.
4. **Security Reminder:** Rotate the Supabase database password in **Project Settings → Database** before deploying to EC2 (since it was pasted in chat earlier) and update `apps/backend/.env`.
5. **User End-to-End Testing:** Confirm signup/login, profile edit, pasted check, PDF/DOCX upload, dashboard chart/fixes, comparison, delete modal, prompts, forgot password, and two-student isolation.
6. **Future Stages:** Admin Dashboard → AWS EC2 (Ubuntu) + Caddy HTTPS deployment.
