# ATS Resume Checker

[![CI](https://github.com/tharsan1305/Resume-ATS-Score-/actions/workflows/ci.yml/badge.svg)](https://github.com/tharsan1305/Resume-ATS-Score-/actions/workflows/ci.yml)

A student-friendly web app for college students applying to internships and entry-level jobs. It scores a resume against a job description with a deterministic ATS engine (keywords 50, experience and projects 25, sections 15, wording and formatting 10), then offers AI suggestions and a job tracker.

## Layout

```text
ats-checker/
  apps/
    backend/        Rust (Axum, Tokio, SQLx) API server
    frontend/       React + Vite single-page app
  database/         SQL schema files (applied at backend startup)
  docs/             Project documentation and setup guides
  infra/
    docker/         Dockerfile and docker-compose
    caddy/          HTTPS reverse proxy config for EC2
    scripts/        Local helper scripts
  .github/workflows CI (Rust and frontend checks)
  .editorconfig, .gitattributes, .gitignore, .dockerignore
```

## Run locally

Backend (serves the built frontend from `apps/frontend/dist`):

```powershell
cd apps/backend
cargo run
```

Frontend development server (proxies `/api` to the backend):

```powershell
cd apps/frontend
npm install
npm run dev
```

Production build of the frontend:

```powershell
cd apps/frontend
npm run build
```

Open `http://127.0.0.1:3000` for the backend-served app, or `http://localhost:5173` for the dev server.

## Configure

Secrets live only in `apps/backend/.env` (gitignored). Copy `apps/backend/.env.example` and fill it in. Never commit `.env` files or paste keys into docs or chat.

## Checks

```bash
bash infra/scripts/check-all.sh
```

## Status

See `docs/PROGRESS.md` for what is built and tested, and `docs/PROJECT_SUMMARY.md` for an overview.
