#!/usr/bin/env bash
# Runs the same checks as CI, locally. Usage: bash infra/scripts/check-all.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

echo "==> Backend: cargo check + test"
(cd "$ROOT/apps/backend" && cargo check --locked && cargo test --locked)

echo "==> Frontend: npm ci + build"
(cd "$ROOT/apps/frontend" && npm ci && npm run build)

echo "All checks passed."
