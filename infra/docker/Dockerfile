# Multi-stage build: compiles the frontend and the Rust backend, then ships one small image.
# Layout inside the image matches the repo so the backend finds apps/frontend/dist.

FROM node:20-alpine AS frontend
WORKDIR /build/apps/frontend
COPY apps/frontend/package.json apps/frontend/package-lock.json ./
RUN npm ci
COPY apps/frontend/ ./
RUN npm run build

FROM rust:1-slim-bookworm AS backend
RUN apt-get update && apt-get install -y --no-install-recommends pkg-config ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /build/apps/backend
COPY apps/backend/ ./
RUN cargo build --release --locked

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app/apps/backend
COPY --from=backend /build/apps/backend/target/release/ats-checker-backend ./ats-checker-backend
COPY --from=frontend /build/apps/frontend/dist /app/apps/frontend/dist
ENV HOST=0.0.0.0 PORT=3000
EXPOSE 3000
USER nobody
CMD ["./ats-checker-backend"]
