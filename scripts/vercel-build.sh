#!/usr/bin/env bash
# Build di Vercel: generate Prisma client → migrasi database (Production saja) → next build.
#
# Preview memakai database production (keputusan pemilik, 7 Des 2026), jadi migrasi HANYA
# dijalankan oleh deploy Production. Build Preview tidak pernah mengubah schema database,
# sehingga migrasi dari PR yang belum di-review tidak bisa menyentuh data production.
set -euo pipefail

pnpm prisma generate

MIGRATE_URL="${DIRECT_URL:-${POSTGRES_URL_NON_POOLING:-}}"

if [[ "${VERCEL_ENV:-}" == "production" ]]; then
  if [[ -z "$MIGRATE_URL" ]]; then
    echo "ERROR: DIRECT_URL / POSTGRES_URL_NON_POOLING belum diset untuk Production." >&2
    exit 1
  fi
  pnpm prisma migrate deploy
else
  echo "INFO: ${VERCEL_ENV:-local} build — migrasi dilewati (hanya Production yang menjalankan migrasi)."
fi

pnpm next build
