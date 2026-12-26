# Testing Guide

Four suites. Each one is listed with what it proves and what it does not.

| Suite | Command | Proves | Does not prove |
|---|---|---|---|
| Backend unit tests | `cd apps/backend && cargo test` | Scoring, parsing, SSRF and URL checks, AI prompt safety, chunking, draft validation, dashboard recommendations (90 tests) | Live database queries, live AI or embedding calls |
| Frontend unit tests | `cd apps/frontend && npm test` | Section layout rules, keyword normalisation (8 tests) | Rendering of pages |
| Browser flows | `cd apps/frontend && npm run test:e2e` | Sign-in redirect, dashboard overview, check saved with company details, builder save with a custom section, coach question with sources (5 flows). Runs in Chrome against the Vite dev server; every `/api` call is mocked. | The real backend, the real database, or the real AI provider |
| Migration validation | `cd database/validate && npm install && npm run validate` | Applies `schema.sql`, `features_schema.sql` and `job_tracker_schema.sql` to a real PostgreSQL server twice (re-run safety), and checks that every public table has row-level security and the tables and columns the backend needs | `rag_schema.sql` needs the pgvector extension. The validator reports it as skipped when the server lacks pgvector. Supabase's `auth` schema is stubbed. |

## What is not covered yet
- Full end-to-end runs with the real Rust backend, a Supabase project and a real login.
- The pgvector RPC `match_ats_knowledge_chunks` and knowledge ingestion against a live database.
- Live AI or embedding providers. Their responses are not recorded or replayed in tests.

## CI
The workflow (`.github/workflows/ci.yml`) runs five jobs: backend tests, frontend unit tests and build, browser flows (Chromium, installed in CI), and migration validation. The first CI run on GitHub after these jobs were added has not been checked from this machine.

## Running the browser flows locally
The suite uses the Chrome installed on the machine (`PLAYWRIGHT_CHANNEL` overrides this). It runs one test at a time, because the first request compiles the dev server.
