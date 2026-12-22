# ATS Resume Checker

Repository: https://github.com/tharsan1305/Resume-ATS-Score-.git

A simple student-friendly web app built with **Rust (Axum, Tokio, tower-http)**, **HTML/CSS/JS**, **Supabase (PostgreSQL + Auth + private Storage)** with **SQLx**, and an **AI API (reqwest + serde_json)**.

## Project Structure

```text
ats-checker/
  frontend/
    index.html
    style.css
    app.js
  backend/
    Cargo.toml
    .env
    src/
      main.rs
      routes.rs
      auth.rs
      parser.rs
      scoring.rs
      ai.rs
      db.rs
  db/
    schema.sql
  .gitignore
  README.md
```

## Build Order

1. Axum server serving the frontend *(current step)*
2. Supabase login (Auth token verification on every API request)
3. Keyword score API
4. PDF and DOCX upload (max 2 MB, private Storage bucket)
5. Database saving and dashboard (latest/best score, delete own data)
6. AI corrections ("Before" / "After", copyable prompt, rate limiting)
7. EC2 deployment with Caddy for HTTPS

## Security Rules

- Backend verifies the Supabase login token on every API request.
- Every DB query is filtered by the verified `user_id`, with Row Level Security (RLS) enabled on all tables.
- Private Supabase Storage bucket for uploaded resumes.
- Secrets live only in `backend/.env`, never in `frontend/` or GitHub.
- Accept only PDF and DOCX files, up to 2 MB.
- Treat resume and job text as data, never as instructions to the AI.
- Render AI and file text as plain text (`textContent`), never HTML.
- Never log resume contents.
- Never invent skills, jobs, or achievements.
- Rate-limit how often each student can call the AI.

## Run Step 1 Locally

```powershell
cd "d:\ATS -Resume\ats-checker\backend"
cargo run
```

Open `http://127.0.0.1:3000` in your browser. Press `Ctrl + C` to stop the server.
