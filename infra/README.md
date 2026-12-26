# Infrastructure

| Path | What it is |
|---|---|
| `docker/Dockerfile` | Builds the frontend and backend into one image |
| `docker/docker-compose.yml` | Runs that image locally, reading secrets from `apps/backend/.env` |
| `caddy/Caddyfile` | HTTPS reverse proxy for the EC2 host (Caddy handles certificates) |
| `scripts/check-all.sh` | Runs the same checks as CI, on your machine |

CI lives in `.github/workflows/ci.yml` (Rust check and test, frontend build).

Secrets never go in this folder. Keep them in `apps/backend/.env` on each machine or server.
