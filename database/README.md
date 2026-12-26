# Database schema

Supabase PostgreSQL. Every table has Row Level Security (RLS) enabled, and every query filters by the verified `user_id`.

The backend applies these files automatically at startup, idempotently (`CREATE ... IF NOT EXISTS`), in this order:

| Order | File | Purpose |
|---|---|---|
| 1 | `schema.sql` | Core: profiles, roles, resumes, job descriptions, analyses, AI usage and history |
| 2 | `rag_schema.sql` | Knowledge documents and embeddings (RAG, not yet used in answers) |
| 3 | `features_schema.sql` | Resume drafts, job applications, mock interviews, skill progress, roadmaps |
| 4 | `profile_schema.sql` | Student profile extensions: social links, skills, certifications, projects, experience |
| 5 | `job_tracker_schema.sql` | Application history, reminders, notes, analyses, events, documents |

Run order matters only for manual setup. Keep these files in sync with the matching `include_str!` calls in `apps/backend/src/`.
