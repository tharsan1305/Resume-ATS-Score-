# ATS Resume Checker

[![CI](https://github.com/tharsan1305/Resume-ATS-Score-/actions/workflows/ci.yml/badge.svg)](https://github.com/tharsan1305/Resume-ATS-Score-/actions/workflows/ci.yml)

A student-friendly career platform for college students applying to internships and entry-level jobs. Upload or paste your resume, paste a job description, and get a **deterministic, explainable ATS score** with matched and missing skills and clear fixes. Then use AI coaching, a job application tracker, interview practice, skill-gap analysis and a career roadmap to improve and track your applications.

> **Scores are estimates.** The app never guarantees that a resume will pass any real company's applicant tracking system.

---

## Table of contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [API overview](#api-overview)
- [Database](#database)
- [Security](#security)
- [Testing and CI](#testing-and-ci)
- [Project status](#project-status)
- [Documentation](#documentation)

---

## Features

### 1. Resume check (ATS score)
- **Two input methods:** upload a **PDF or DOCX** (max **2 MB**) or **paste plain text** (max 50,000 characters).
- **Upload validation:** checks file size, extension, MIME type and magic bytes. Rejects legacy `.doc`, executables disguised as resumes, zip bombs, encrypted PDFs and scanned image-only PDFs with a clear message.
- **Extraction review:** shows the extracted text, word/line/page counts and warnings before scoring, and lets the student edit it.
- **Deterministic score out of 100:**

  | Category | Points | What it measures |
  |---|---|---|
  | Keywords | 50 | Required skills (weight 1.0) and preferred skills (weight 0.45) matched against the job description |
  | Experience and projects | 25 | Relevant experience, projects and evidence |
  | Sections | 15 | Presence of standard sections (education, skills, projects, experience, contact) |
  | Wording and formatting | 10 | Action verbs, metrics, bullet structure, weak phrases, repeated sentences, garbled characters |

- **Explainable results page:** score ring, category breakdown bars, matched / partial / missing skills, evidence snippets from the resume, section analysis, and comparison with your previous checks.
- **Accuracy engine:** a curated tech and soft-skill taxonomy with verified synonyms (for example `node.js`, `.net`, `c++`, `c#`), boundary-safe matching (so `java` does not match `javascript`), a 13-category job description parser, and a 10-case benchmark fixture.
- **AI never changes the score.** The number always comes from the Rust scoring engine.

### 2. Resume manager
- Lists every uploaded resume with status, type, size and linked checks.
- Preview extracted text, reprocess archived files, reuse a saved resume for a new check, or delete it.
- Deleting a resume that has linked checks requires a second confirmation, because those checks are deleted too.
- Original files can be archived in a **private** Supabase Storage bucket (`student-resumes`) when the service key is configured. Archiving is optional.

### 3. Student dashboard
- Welcome banner, latest score, best score and total checks.
- SVG **score progress chart** over time.
- **Fixes to Do** list built from your most recent weak areas.
- Past checks with view and delete (with confirmation).
- Profile summary card.

### 4. AI Resume Coach (`/coach`)
Six AI modules, each with a consent step and a per-hour rate limit:

| Module | What it does |
|---|---|
| Improve summary | Rewrites the professional summary |
| Improve project | Rewrites one project with stronger action verbs and impact |
| Fix grammar | Corrects grammar and style |
| Tailor resume | Rewrites sections to better match a job description |
| Analyze missing keywords | Explains which keywords are missing and where they could fit |
| Improvement roadmap | Lists prioritized steps to improve the resume |

- **Before / After diff editor:** word-level highlighting, accept or reject each suggestion, and copy the result.
- **Unsupported-number detector:** flags any metric the AI adds that does not appear in the original resume, so invented achievements are visible.
- **Auto-run option on the check page:** after scoring, the same AI review can run automatically, if the student opts in.
- **History** of AI suggestions with pending, accepted or rejected status.

### 5. Prompt library (`/prompts`)
Four copy-to-clipboard prompts for using an external AI tool safely.

### 6. Resume builder (`/builder`)
- Create, edit and delete resume drafts with selectable templates.
- AI polish for individual sections.

### 7. Job application tracker (`/jobs`)
- Create, edit and delete applications with company, role, location, source, status, dates and salary.
- **Statuses** with a full **status history** timeline.
- **Views:** table, cards, and a **calendar** for deadlines and interviews.
- **Filters and sorting**, plus analytics (response rates and status breakdown).
- **Notes** (categorized), **reminders** and **events**.
- **Documents** attached to an application.
- **Import from a job link:** validates the URL, blocks private and local addresses (SSRF protection), checks `robots.txt`, extracts job details from JSON-LD and OpenGraph tags, and asks the student to review before saving. If a site blocks automated access, the app asks for manual entry instead.
- **Duplicate detection** before saving a new application.
- **Resume match:** scores a saved application against a chosen resume with the same deterministic engine.
- **AI prep** for each application (JD analysis and interview preparation actions).
- **CSV export** with formula-injection protection.

### 8. Mock interviews (`/interview`)
- AI generates interview questions for a role.
- AI evaluates each answer and gives feedback.
- Session history with delete.

### 9. Skill gap (`/skill-gap`)
- Aggregates the skills you target across checks and applications.
- Tracks progress per skill, with curated learning tips.

### 10. Career roadmap (`/roadmap`)
- Generates a milestone plan for a target role.
- Milestones can be updated and marked done, and whole roadmaps can be deleted.

### 11. Student profile (`/profile`)
- Personal details, academic information, career preferences and social links (GitHub, LinkedIn, portfolio, and so on).
- Skills, certifications, projects and experience.
- Profile completion score that guides the student to missing fields.

### 12. Analytics (`/analytics`)
- Overview across checks, applications, interviews and skill progress.

### 13. Account and pages
- Sign up, log in, log out, forgot password and reset password (Supabase Auth; email confirmation is off).
- Landing page, privacy page, 404 page.
- Responsive layout with a collapsible sidebar, mobile drawer, light and dark themes and keyboard-friendly tabs.
- **Admin area (`/admin`):** only a placeholder page with an admin-only API guard for now.

---

## Tech stack

### Backend (`apps/backend`)

| Area | Technology | Version |
|---|---|---|
| Language | Rust (edition 2021) | stable toolchain |
| Web framework | Axum (with multipart uploads) | 0.8 |
| Async runtime | Tokio | 1 |
| HTTP middleware | tower-http (static files, CORS) | 0.6 |
| Database access | SQLx (PostgreSQL, runtime Tokio, rustls TLS, UUID, JSON) | 0.8 |
| HTTP client | reqwest (JSON, rustls TLS) | 0.12 |
| Serialization | serde, serde_json | 1 |
| PDF text extraction | pdf-extract | 0.7 |
| DOCX text extraction | zip (deflate) + quick-xml | 2 / 0.37 |
| Identifiers | uuid | 1 |
| Configuration | dotenvy (loads `.env`) | 0.15 |

### Frontend (`apps/frontend`)

| Area | Technology | Version |
|---|---|---|
| UI library | React | 18.3 |
| Build tool and dev server | Vite (with React plugin) | 6 |
| Routing | react-router-dom | 6.28 |
| Auth client | @supabase/supabase-js | 2.49 |
| Styling | Hand-written CSS with theme tokens (light and dark) | — |
| Language | JavaScript (JSX) | — |

### Data, auth and storage
- **Supabase** (hosted PostgreSQL) for data.
- **Supabase Auth** for sign-up, login, password reset and JWT tokens.
- **Supabase Storage** (private bucket) for optional archiving of original resume files.
- **Row Level Security (RLS)** on every table.

### AI providers
- **Groq** (primary) through its OpenAI-compatible API.
- Any other **OpenAI-compatible** chat endpoint can be configured with environment variables (`AI_PROVIDER`, `AI_API_BASE_URL`, `AI_MODEL`). No model names or keys are hard-coded.
- Separate **embedding** configuration (`EMBEDDING_*`) is in place for future knowledge search (RAG).

### Tooling and delivery
- **GitHub Actions** CI: backend tests (`cargo test --locked`) and frontend build (`npm ci`, `npm run build`).
- **Planned:** AWS EC2 (Ubuntu) with Caddy for HTTPS. Not started yet.

---

## Architecture

```text
 Browser (React + Vite)
   │  Supabase JWT (login)              Bearer token on every /api call
   ▼                                              ▼
 Supabase Auth                    Rust API server (Axum, apps/backend)
                                    │  verifies JWT → user_id
                                    │  deterministic ATS engine (scoring.rs)
                                    │  resume parsing (parser.rs)
                                    │  AI calls through ai_provider.rs
                                    ▼
                    Supabase PostgreSQL (RLS on every table)
                    Supabase Storage (private bucket, optional)
                                    │
                    AI provider (Groq or OpenAI-compatible)
```

- The **Rust server also serves the built React app** from `apps/frontend/dist`, with a fallback to `index.html` for client-side routes. Unknown `/api/*` paths return JSON `404`.
- In development, Vite runs on port 5173 and proxies `/api` to the Rust server on port 3000.

**Key rules in the code**
- `user_id` comes only from the verified Supabase token, never from the request body.
- Every SQL query is parameterized and filtered by `user_id`.
- Resume and job text is wrapped in XML delimiters and treated as data in AI prompts.
- The score is never produced or changed by AI.

---

## Project structure

```text
ats-checker/
├── apps/
│   ├── backend/                Rust API server
│   │   ├── src/
│   │   │   ├── main.rs         Startup, config, serves frontend
│   │   │   ├── routes.rs       Core routes (resumes, score, analyses, dashboard, AI coach)
│   │   │   ├── auth.rs         Supabase JWT verification, admin guard
│   │   │   ├── parser.rs       PDF / DOCX extraction and validation
│   │   │   ├── scoring.rs      Deterministic ATS engine (50/25/15/10)
│   │   │   ├── scoring_taxonomy.rs  Skill taxonomy and synonyms
│   │   │   ├── ai.rs           AI coach modules and prompt safety
│   │   │   ├── ai_provider.rs  Chat and embedding provider configuration
│   │   │   ├── features.rs     Builder, interviews, skill gap, roadmap, analytics
│   │   │   ├── job_tracker.rs  Application tracker and AI prep
│   │   │   ├── job_importer.rs Job link import with SSRF and robots.txt checks
│   │   │   ├── profile.rs      Student profile and portfolio
│   │   │   ├── db.rs           Connection pool and idempotent schema setup
│   │   │   └── services/       Groq and embedding service clients
│   │   ├── Cargo.toml
│   │   └── .env.example
│   └── frontend/               React + Vite app
│       ├── src/
│       │   ├── pages/          One file per screen
│       │   ├── components/     Shared UI, sidebar, profile and job tracker widgets
│       │   ├── context/        Auth and toast providers
│       │   ├── lib/            API client and Supabase client
│       │   └── style.css       App styles and theme tokens
│       ├── package.json
│       ├── vite.config.js
│       └── .env.example
├── database/                   SQL schema files (see database/README.md)
├── docs/                       Setup guides, API notes, progress and project summary
├── .github/workflows/ci.yml    CI: backend tests and frontend build
├── .editorconfig
├── .gitattributes
├── .gitignore
└── .dockerignore
```

---

## Getting started

### Prerequisites
- **Rust** (stable) with Cargo. On Windows, the GNU toolchain (`stable-x86_64-pc-windows-gnu`) was used during development.
- **Node.js** 20 or newer, with npm.
- A **Supabase** project (database, auth and optional storage).
- Optional: a **Groq** API key for AI features.

### 1. Set up the database
Open the Supabase SQL editor or let the backend apply the schema on first start. See [database/README.md](database/README.md) for the file order.

### 2. Configure the backend
```powershell
cd apps/backend
copy .env.example .env
# Edit .env and fill in your Supabase and AI values (see Configuration below)
```

### 3. Run the backend
```powershell
cd apps/backend
cargo run
```
The server starts on `http://127.0.0.1:3000`. It applies the database schema on startup.

### 4. Run the frontend for development
```powershell
cd apps/frontend
copy .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173`. Requests to `/api` are proxied to the backend.

### 5. Build the frontend for production
```powershell
cd apps/frontend
npm run build
```
Then run the backend and open `http://127.0.0.1:3000`. The backend serves the built app from `apps/frontend/dist`.

---

## Configuration

Secrets live only in `apps/backend/.env` and `apps/frontend/.env`. Both files are gitignored. Never paste keys into code, docs, issues or chat.

### Backend (`apps/backend/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `HOST` | No (default `127.0.0.1`) | Address to bind. Use `0.0.0.0` only when deploying. |
| `PORT` | No (default `3000`) | Server port |
| `ALLOWED_ORIGINS` | No | Comma-separated CORS origins |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Public key used for auth |
| `SUPABASE_SERVICE_ROLE_KEY` | No | Enables archiving original files in private Storage. Keep it server-side only. |
| `SUPABASE_STORAGE_BUCKET` | No (default `student-resumes`) | Storage bucket name |
| `DATABASE_URL` | Yes | PostgreSQL connection string (use the Session pooler URI) |
| `AI_PROVIDER` | For AI | Provider name, for example `groq` |
| `AI_API_KEY` | For AI | Provider API key |
| `AI_API_BASE_URL` | For AI | OpenAI-compatible base URL |
| `AI_MODEL` | For AI | Model name |
| `AI_RATE_LIMIT_PER_HOUR` | No | Per-student AI calls per hour |
| `AI_TIMEOUT_SECS` | No | Provider request timeout |
| `EMBEDDING_*` | No | Embedding provider settings for future knowledge search |

### Frontend (`apps/frontend/.env`)

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL for the browser client |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public key for the browser client |

---

## API overview

All routes are under `/api`. Every route except health, config and the public status routes requires `Authorization: Bearer <Supabase JWT>`.

| Area | Main routes |
|---|---|
| Health and config | `GET /api/health`, `GET /api/config`, `GET /api/me` |
| Profile | `GET/PUT /api/profile`, `GET /api/profile/completion`, `/api/profile/{skills,certifications,projects,experience,social-links}` |
| Resumes | `POST /api/resumes/upload`, `GET /api/resumes`, `GET/DELETE /api/resumes/{id}`, `GET /api/resumes/{id}/text`, `POST /api/resumes/{id}/reprocess` |
| Checks | `POST /api/score`, `POST/GET /api/analyses`, `GET/DELETE /api/analyses/{id}` |
| Dashboard | `GET /api/dashboard/{stats,progress,fixes}` |
| AI coach | `GET /api/ai/status`, `POST /api/ai/{improve-summary,improve-project,fix-grammar,tailor-resume,analyze-missing-keywords,improvement-roadmap,test-connection}`, `GET /api/ai/history`, `POST /api/ai/accept-suggestion`, `DELETE /api/ai/history/{id}` |
| Applications | `GET/POST /api/applications`, `GET/PUT/DELETE /api/applications/{id}`, `POST /api/applications/import`, `GET /api/applications/export`, `GET /api/applications/analytics`, `POST /api/applications/{id}/{status,confirm,ai-prep,resume-match}`, notes, reminders, events and documents under `/api/applications/{id}/…` |
| Builder | `GET/POST /api/builder/drafts`, `PUT/DELETE /api/builder/drafts/{id}`, `POST /api/builder/ai-polish` |
| Interviews | `POST /api/interview/{generate,evaluate}`, `GET /api/interview/sessions`, `GET/DELETE /api/interview/sessions/{id}` |
| Skill gap | `GET /api/skills/gap`, `GET/PUT /api/skills/progress` |
| Roadmap | `POST /api/roadmap/generate`, `GET /api/roadmap`, `GET/DELETE /api/roadmap/{id}`, `PUT /api/roadmap/{id}/milestones` |
| Analytics | `GET /api/analytics/overview` |
| Admin | `GET /api/admin/ping`, `GET /api/admin/rag/status` (admin only) |

Full request and response details are in [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md).

---

## Database

PostgreSQL on Supabase. Schema files live in [database/](database/) and are applied idempotently at backend startup.

| Group | Tables |
|---|---|
| Core | `profiles`, `user_roles`, `resumes`, `job_descriptions`, `analyses`, `ai_usage`, `ai_improvement_history` |
| Builder, interviews, skills, roadmaps | `resume_drafts`, `mock_interviews`, `skill_progress`, `career_roadmaps` |
| Job tracker | `job_applications`, `job_application_history`, `job_application_reminders`, `job_application_notes`, `job_application_analyses`, `job_application_events`, `job_application_documents` |
| Student profile | `student_social_profiles`, `student_skills`, `student_certifications`, `student_projects`, `student_experience` |
| Knowledge search (RAG, planned) | `ats_embedding_config`, `ats_knowledge_documents`, `ats_knowledge_chunks`, `ats_rag_queries` |

Every table has RLS enabled. The backend enforces ownership in code too, by filtering every query on the verified `user_id`.

---

## Security

- **Authentication:** Supabase JWTs are verified on every protected request. `user_id` comes only from the token.
- **Authorization:** RLS on all tables, plus `user_id` filters in every query. Admin routes use a separate `AdminUser` guard that returns `403` for students.
- **Input safety:** parameterized SQL only; React renders all user and AI text as plain text (no `dangerouslySetInnerHTML`).
- **Uploads:** 2 MB limit, extension, MIME and magic-byte checks, zip-bomb cap, filename sanitization and storage paths scoped to the user.
- **Job import:** blocks private, loopback and link-local addresses (including DNS rebinding), checks `robots.txt`, and refuses sites with anti-bot or captcha pages.
- **CSV export:** neutralizes spreadsheet formula injection (cells starting with `=`, `+`, `-`, `@`, tab or carriage return are escaped).
- **AI safety:** resume and job text is delimited as untrusted data; a consent step is required; each student has a per-hour rate limit; invented numbers are flagged.
- **Privacy:** resume contents and passwords are never logged. The privacy page explains what is stored and how to delete it.

---

## Testing and CI

```powershell
cd apps/backend
cargo test          # unit and route tests (3 live-API tests are ignored by default)

cd apps/frontend
npm run build       # production build check
```

- Backend test suite: **74 passed, 0 failed, 3 ignored** on the last local run.
- Covers the scoring engine (benchmark fixtures), parsers (PDF, DOCX, encrypted and scanned files), prompt safety, URL validation, CSV escaping and route authorization.
- **CI** (`.github/workflows/ci.yml`) runs the backend tests and the frontend build on every push to `main` and on every pull request.

---

## Project status

| Stage | Status |
|---|---|
| Student auth and pages | Built (login and pages tested) |
| Database and profile | Built |
| ATS score engine | Built |
| PDF and DOCX upload and resume manager | Built |
| Dashboard | Built |
| AI Resume Coach and prompt library | Built (Groq configured; browser testing pending) |
| Resume builder, interviews, skill gap, roadmap, analytics | Built (browser testing pending) |
| Job application tracker and link import | Built (browser testing and live import pending) |
| Admin dashboard | Not started (placeholder only) |
| Knowledge search (RAG) | Tables and embedding setup exist; not used in AI answers yet |
| Chrome extension | Design document only |
| AWS EC2 and Caddy HTTPS deployment | Not started |

**Known limits**
- Scanned, image-only PDFs are not supported (no OCR). Paste the text instead.
- Scores are heuristic estimates, not guarantees.
- Live AI and job import depend on the provider and on each job site's access rules.

Full progress and the activity log are in [docs/PROGRESS.md](docs/PROGRESS.md).

---

## Documentation

| File | What it covers |
|---|---|
| [docs/PROGRESS.md](docs/PROGRESS.md) | Build status and activity log |
| [docs/PROJECT_SUMMARY.md](docs/PROJECT_SUMMARY.md) | Overview of what has been built |
| [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) | API reference |
| [docs/AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md) | AI provider design and prompt safety |
| [docs/GROQ_SETUP.md](docs/GROQ_SETUP.md) | Setting up Groq |
| [docs/HUGGINGFACE_SETUP.md](docs/HUGGINGFACE_SETUP.md) | Alternative AI provider setup |
| [docs/RAG_ARCHITECTURE.md](docs/RAG_ARCHITECTURE.md) | Planned knowledge search design |
| [docs/EMBEDDING_SETUP.md](docs/EMBEDDING_SETUP.md) | Embedding provider setup |
| [docs/CHROME_EXTENSION.md](docs/CHROME_EXTENSION.md) | Planned Chrome extension design |
| [docs/AGENTS_LOG.md](docs/AGENTS_LOG.md) | Multi-agent review log |
| [database/README.md](database/README.md) | Database schema and file order |
